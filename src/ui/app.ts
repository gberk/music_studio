import { loadConfig } from '../lib/config.js';
import { listLibrarySongs, getLibrarySong, type LibrarySong } from '../lib/library.js';
import {
  IPC_SOCKET_PATH,
  startPlayback,
  togglePause,
  stopPlayback,
  setSpeed,
  setPitch,
  setLoop,
  snapToLoop,
  clearLoop,
  cmdSeekRelative,
  cmdSeek,
  getPlaybackStatus,
  isMpvRunning,
} from '../lib/playback.js';
import { RiffRaftDb, type SongStats } from '../lib/db.js';
import { loadTranscription, loadTabFile } from '../lib/tab.js';
import { HeadrushCoreClient } from '../lib/headrush.js';
import {
  type AppState,
  initialState,
  selectedSong,
  moveSelection,
  clampSpeed,
  clampPitch,
  loopPress,
  setMessage,
  emptyStatus,
  effectiveBpm,
  SPEED_STEP,
  SEEK_STEP_S,
} from './state.js';
import { renderApp } from './render.js';
import { parseKeys, type Key } from './keys.js';

const POLL_MS = 500;

export async function runUi(): Promise<void> {
  const config = await loadConfig();
  if (!config || !config.vaultPath) {
    process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
    process.exit(1);
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stderr.write('rr ui requires an interactive terminal.\n');
    process.exit(1);
  }

  const root = config.vaultPath;
  const db = RiffRaftDb.forLibrary(root);

  const songs = await listLibrarySongs(db, root);
  const stats: Record<string, SongStats> = {};
  for (const song of songs) stats[song.title] = db.statsForSong(song.title);
  const state: AppState = initialState(songs, stats);

  // Lazily-created Headrush client, shared across actions in this session
  let headrush: HeadrushCoreClient | null = null;
  async function getHeadrush(): Promise<HeadrushCoreClient> {
    if (!headrush) headrush = await HeadrushCoreClient.create();
    return headrush;
  }

  // ── Terminal setup ──────────────────────────────────────────────────────────
  const out = process.stdout;
  out.write('\x1b[?1049h'); // alternate screen
  out.write('\x1b[?25l'); // hide cursor
  process.stdin.setRawMode(true);
  process.stdin.resume();

  let exited = false;
  const cleanup = () => {
    if (exited) return;
    exited = true;
    clearInterval(pollTimer);
    process.stdin.setRawMode(false);
    process.stdin.pause();
    out.write('\x1b[?25h'); // show cursor
    out.write('\x1b[?1049l'); // restore main screen
    headrush?.close();
    db.close();
  };

  const quit = async (stopAudio: boolean) => {
    endPracticeSession();
    if (stopAudio) {
      await stopPlayback().catch(() => {});
    }
    cleanup();
    process.exit(0);
  };

  process.on('exit', cleanup);
  process.on('SIGINT', () => void quit(true));
  process.on('SIGTERM', () => void quit(true));

  const render = () => {
    if (exited) return;
    const cols = out.columns ?? 80;
    const rows = out.rows ?? 24;
    out.write('\x1b[H' + renderApp(state, cols, rows) + '\x1b[J');
  };
  out.on('resize', render);

  // ── Practice session bookkeeping ────────────────────────────────────────────
  function endPracticeSession(): void {
    if (state.practice.sessionId == null) return;
    const song = selectedSong(state);
    db.endSession(state.practice.sessionId, { loopUsed: state.practice.loopUsed });
    state.practice.sessionId = null;
    if (song) {
      stats[song.title] = db.statsForSong(song.title);
      song.lastPracticed = new Date().toISOString().split('T')[0];
    }
  }

  /** Re-read one song from the DB + disk so new stems/tabs/transcriptions show up. */
  async function refreshSelectedSong(): Promise<LibrarySong | null> {
    const current = selectedSong(state);
    if (!current) return null;
    const fresh = await getLibrarySong(db, root, current.title);
    if (fresh) state.songs[state.selectedIndex] = fresh;
    return fresh ?? current;
  }

  // ── Actions ─────────────────────────────────────────────────────────────────
  async function startPractice(): Promise<void> {
    // Re-scan the song first: a transcription or tab added since the library
    // was loaded must be picked up without restarting the app.
    const song = await refreshSelectedSong();
    if (!song) return;
    if (song.audioReady === 'none') {
      setMessage(state, `"${song.title}" has no playable audio — process it first`, 'error');
      return;
    }
    state.busy = 'Starting playback…';
    render();
    try {
      await startPlayback(root, song.title, {
        speed: state.detail.speed,
        audioPath: song.backingPath ?? song.fullMixPath ?? undefined,
      });
      if (state.detail.pitch !== 0) {
        await setPitch(state.detail.pitch);
      }
      state.tabLines = song.tabPath ? await loadTabFile(song.tabPath) : null;
      state.tabScroll = 0;
      state.transcription = song.notesPath ? await loadTranscription(song.notesPath) : null;
      state.practice = {
        status: { ...emptyStatus(), active_song: song.title, speed: state.detail.speed, pitch: state.detail.pitch },
        loopPending: null,
        sessionId: db.startSession(song.title, { speed: state.detail.speed, pitch: state.detail.pitch }),
        loopUsed: false,
      };
      state.view = 'practice';
      setMessage(state, `Practicing "${song.title}" — z or space to pause`, 'ok');
    } catch (err) {
      setMessage(state, (err as Error).message.split('\n')[0], 'error');
    } finally {
      state.busy = null;
      render();
    }
  }

  async function refreshLibrary(): Promise<void> {
    state.busy = 'Scanning library…';
    render();
    const fresh = await listLibrarySongs(db, root);
    state.songs = fresh;
    for (const song of fresh) stats[song.title] = db.statsForSong(song.title);
    if (state.selectedIndex >= fresh.length) state.selectedIndex = Math.max(0, fresh.length - 1);
    state.busy = null;
    setMessage(state, `Library refreshed — ${fresh.length} songs`, 'ok');
    render();
  }

  async function loadPreferredRig(): Promise<void> {
    const song = selectedSong(state);
    if (!song) return;
    if (!song.preferredRig) {
      setMessage(state, 'No preferred rig set — press R to pick one from the device', 'error');
      return;
    }
    state.busy = `Loading rig "${song.preferredRig}" on Headrush…`;
    render();
    try {
      const client = await getHeadrush();
      const rigs = await client.listRigs();
      const rig = rigs.find((r) => r.name.toLowerCase() === song.preferredRig.toLowerCase());
      if (!rig) throw new Error(`Rig "${song.preferredRig}" not found on device`);
      await client.loadRig(rig.id);
      setMessage(state, `Rig "${rig.name}" loaded`, 'ok');
    } catch (err) {
      setMessage(state, (err as Error).message.split('\n')[0], 'error');
    } finally {
      state.busy = null;
      render();
    }
  }

  async function openRigPicker(): Promise<void> {
    state.busy = 'Fetching rigs from Headrush…';
    render();
    try {
      const client = await getHeadrush();
      const rigs = await client.listRigs();
      if (rigs.length === 0) {
        setMessage(state, 'No rigs found on the device', 'error');
      } else {
        const song = selectedSong(state);
        const preferredIdx = song
          ? rigs.findIndex((r) => r.name.toLowerCase() === song.preferredRig.toLowerCase())
          : -1;
        state.rigPicker = { rigs, index: Math.max(0, preferredIdx) };
      }
    } catch (err) {
      setMessage(state, (err as Error).message.split('\n')[0], 'error');
    } finally {
      state.busy = null;
      render();
    }
  }

  async function rigPickerAction(action: 'load' | 'prefer'): Promise<void> {
    const picker = state.rigPicker;
    const song = selectedSong(state);
    if (!picker || !song) return;
    const rig = picker.rigs[picker.index];
    if (!rig) return;

    if (action === 'prefer') {
      db.updateSong(song.id, { preferred_rig: rig.name });
      song.preferredRig = rig.name;
      setMessage(state, `"${rig.name}" set as preferred rig for ${song.title}`, 'ok');
      return;
    }

    state.busy = `Loading rig "${rig.name}"…`;
    render();
    try {
      const client = await getHeadrush();
      await client.loadRig(rig.id);
      setMessage(state, `Rig "${rig.name}" loaded`, 'ok');
      state.rigPicker = null;
    } catch (err) {
      setMessage(state, (err as Error).message.split('\n')[0], 'error');
    } finally {
      state.busy = null;
      render();
    }
  }

  /** Sync the Headrush master tempo to the song's effective practice BPM. */
  async function syncTempo(): Promise<void> {
    const song = selectedSong(state);
    if (!song || !song.bpm) {
      setMessage(state, 'Song BPM unknown — cannot sync tempo', 'error');
      return;
    }
    const speed = state.view === 'practice' ? state.practice.status.speed : state.detail.speed;
    const bpm = effectiveBpm(song.bpm, speed);
    if (!bpm) return;
    state.busy = `Syncing Headrush tempo to ${bpm} BPM…`;
    render();
    try {
      const client = await getHeadrush();
      const set = await client.setMasterTempo(bpm);
      setMessage(state, `Headrush master tempo → ${set} BPM`, 'ok');
    } catch (err) {
      setMessage(state, (err as Error).message.split('\n')[0], 'error');
    } finally {
      state.busy = null;
      render();
    }
  }

  async function adjustSpeedLive(delta: number): Promise<void> {
    const target = clampSpeed(state.practice.status.speed + delta);
    await setSpeed(target);
    state.practice.status.speed = target;
    setMessage(state, `Speed ${Math.round(target * 100)}%`);
  }

  async function adjustPitchLive(delta: number): Promise<void> {
    const target = clampPitch(state.practice.status.pitch + delta);
    await setPitch(target);
    state.practice.status.pitch = target;
    setMessage(state, `Pitch ${target > 0 ? '+' : ''}${target} st`);
  }

  async function handleLoopPress(): Promise<void> {
    const action = loopPress(
      state.practice.loopPending,
      state.practice.status.loop,
      state.practice.status.position,
    );
    switch (action.type) {
      case 'set-a':
        state.practice.loopPending = action.a;
        setMessage(state, `Loop A staged at ${action.a.toFixed(1)}s — press c again to set B`);
        break;
      case 'set-loop':
        await setLoop(action.a, action.b);
        state.practice.loopPending = null;
        state.practice.loopUsed = true;
        state.practice.status.loop = { a: action.a, b: action.b };
        setMessage(state, `Loop set: ${action.a.toFixed(1)}s → ${action.b.toFixed(1)}s`, 'ok');
        break;
      case 'snap':
        await snapToLoop();
        setMessage(state, 'Snapped to loop start');
        break;
      case 'reject':
        setMessage(state, action.reason, 'error');
        break;
    }
  }

  async function handleClearLoop(): Promise<void> {
    state.practice.loopPending = null;
    await clearLoop().catch(() => {});
    state.practice.status.loop = { a: null, b: null };
    setMessage(state, 'Loop cleared');
  }

  // ── Key dispatch ────────────────────────────────────────────────────────────
  async function handleKey(key: Key): Promise<void> {
    if (key.name === 'ctrl-c') return quit(true);
    const ch = key.name === 'char' ? key.char! : null;

    // Rig picker overlay captures input while open
    if (state.rigPicker) {
      const picker = state.rigPicker;
      if (key.name === 'up' || ch === 'z') picker.index = Math.max(0, picker.index - 1);
      else if (key.name === 'down' || ch === 'x') picker.index = Math.min(picker.rigs.length - 1, picker.index + 1);
      else if (key.name === 'enter' || ch === 'c') return rigPickerAction('load');
      else if (ch === 'p') return rigPickerAction('prefer');
      else if (key.name === 'escape' || ch === 'v' || ch === 'q') state.rigPicker = null;
      return;
    }

    if (ch === 'q') return quit(true);

    if (state.view === 'library') {
      if (key.name === 'up' || ch === 'z') moveSelection(state, -1);
      else if (key.name === 'down' || ch === 'x') moveSelection(state, 1);
      else if (key.name === 'enter' || ch === 'c') {
        const song = await refreshSelectedSong();
        if (song) {
          state.detail = { speed: clampSpeed(song.defaultSpeed || 1), pitch: clampPitch(song.defaultTranspose || 0) };
          state.view = 'detail';
        }
      } else if (ch === 'r') return refreshLibrary();
      return;
    }

    if (state.view === 'detail') {
      if (key.name === 'escape' || ch === 'v') state.view = 'library';
      else if (key.name === 'left' || ch === 'z') state.detail.speed = clampSpeed(state.detail.speed - SPEED_STEP);
      else if (key.name === 'right' || ch === 'x') state.detail.speed = clampSpeed(state.detail.speed + SPEED_STEP);
      else if (key.name === 'up') state.detail.pitch = clampPitch(state.detail.pitch + 1);
      else if (key.name === 'down') state.detail.pitch = clampPitch(state.detail.pitch - 1);
      else if (ch === '0') state.detail = { speed: 1.0, pitch: 0 };
      else if (ch === 'g') return loadPreferredRig();
      else if (ch === 'R') return openRigPicker();
      else if (ch === 'b') return syncTempo();
      else if (key.name === 'enter' || ch === 'c') return startPractice();
      return;
    }

    // Practice view
    if (key.name === 'escape' || ch === 'v') {
      endPracticeSession();
      state.view = 'detail';
      setMessage(state, 'Back to song detail — playback continues');
      return;
    }
    try {
      if (ch === 'z' || key.name === 'space') await togglePause();
      else if (ch === 'Z') {
        endPracticeSession();
        await stopPlayback().catch(() => {});
        state.view = 'detail';
        setMessage(state, 'Playback stopped', 'ok');
      } else if (ch === 'x') await cmdSeekRelative(-SEEK_STEP_S);
      else if (ch === 'X') await snapToLoop();
      else if (ch === 'c') await handleLoopPress();
      else if (ch === 'C') await handleClearLoop();
      else if (key.name === 'left') await cmdSeekRelative(-SEEK_STEP_S);
      else if (key.name === 'right') await cmdSeekRelative(SEEK_STEP_S);
      else if (key.name === 'up') await adjustSpeedLive(SPEED_STEP);
      else if (key.name === 'down') await adjustSpeedLive(-SPEED_STEP);
      else if (ch === '[') await adjustPitchLive(-1);
      else if (ch === ']') await adjustPitchLive(1);
      else if (ch === '0') { await setSpeed(1.0); state.practice.status.speed = 1.0; setMessage(state, 'Speed 100%'); }
      else if (ch === 'h') { await setSpeed(0.5); state.practice.status.speed = 0.5; setMessage(state, 'Half speed'); }
      else if (ch === 'r') await cmdSeek(0);
      else if (ch === 'b') await syncTempo();
      else if (ch === 'j') state.tabScroll += 3;
      else if (ch === 'k') state.tabScroll = Math.max(0, state.tabScroll - 3);
    } catch (err) {
      setMessage(state, (err as Error).message.split('\n')[0], 'error');
    }
  }

  process.stdin.on('data', (data: Buffer) => {
    for (const key of parseKeys(data)) {
      void handleKey(key).then(render).catch((err: Error) => {
        setMessage(state, err.message.split('\n')[0], 'error');
        render();
      });
    }
  });

  // ── Status polling ──────────────────────────────────────────────────────────
  const pollTimer = setInterval(() => {
    void (async () => {
      if (state.view !== 'practice') {
        render(); // keep message timeouts fresh
        return;
      }
      if (await isMpvRunning(IPC_SOCKET_PATH)) {
        const status = await getPlaybackStatus();
        state.practice.status = status;
      } else {
        state.practice.status = { ...state.practice.status, paused: true };
      }
      render();
    })();
  }, POLL_MS);

  render();
}

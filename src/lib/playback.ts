import net from 'net';
import os from 'os';
import { spawn } from 'child_process';
import { execSync } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import { decodeEntities } from './vault.js';

export const IPC_SOCKET_PATH = path.join(os.tmpdir(), 'riffraft-mpv.sock');
export const STATE_FILE_PATH = path.join(os.tmpdir(), 'riffraft-state.json');

export interface PlaybackStatus {
  active_song: string | null;
  position: number;
  duration: number;
  speed: number;
  pitch: number;
  loop: { a: number | null; b: number | null };
  paused: boolean;
}

export interface SessionSnapshot {
  active_song: string;
  playback_pos: number;
  speed_percent: number;
  transpose_semitones: number;
  loop_a: number | null;
  loop_b: number | null;
}

// ─── IPC helpers ─────────────────────────────────────────────────────────────

export function sendIpcCommand(
  socketPath: string,
  command: unknown[],
  timeoutMs = 5000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(socketPath);
    let buffer = '';
    let settled = false;

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.destroy();
      fn();
    };

    const timer = setTimeout(() => {
      settle(() => reject(new Error('mpv IPC timeout: no response within 5s')));
    }, timeoutMs);

    client.on('connect', () => {
      const msg = JSON.stringify({ command }) + '\n';
      client.write(msg);
    });

    client.on('data', (chunk) => {
      buffer += chunk.toString();
      // MPV writes one JSON object per line
      const lines = buffer.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as { error?: string; data?: unknown };
          settle(() => {
            if (parsed.error && parsed.error !== 'success') {
              reject(new Error(`mpv IPC error: ${parsed.error}`));
            } else {
              resolve(parsed.data ?? null);
            }
          });
          return;
        } catch {
          // keep buffering
        }
      }
    });

    client.on('end', () => {
      settle(() => reject(new Error('mpv IPC connection closed without response')));
    });

    client.on('close', () => {
      settle(() => reject(new Error('mpv IPC connection closed without response')));
    });

    client.on('error', (err: NodeJS.ErrnoException) => {
      settle(() => {
        if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
          reject(new Error('mpv is not running. Start playback with: rr playback play <songTitle>'));
        } else {
          reject(err);
        }
      });
    });
  });
}

export function isMpvRunning(socketPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const client = net.createConnection(socketPath);
    client.on('connect', () => { client.destroy(); resolve(true); });
    client.on('error', () => resolve(false));
  });
}

function checkMpvInstalled(): void {
  try {
    execSync('which mpv', { stdio: 'ignore' });
  } catch {
    throw new Error(
      'mpv is not installed.\n' +
      'Install it with:\n' +
      '  Ubuntu/Debian: sudo apt install mpv\n' +
      '  macOS:         brew install mpv',
    );
  }
}

// ─── Vault helpers ────────────────────────────────────────────────────────────

// Flat frontmatter schema per feat_frontmatter_simplification (PR #2)
export interface SongFrontmatter {
  title?: string;
  backing?: string;
  full_mix?: string;
  default_speed?: number;
  bpm?: number;
  preferred_rig?: string;
}

export function resolveSongAudioPath(frontmatter: SongFrontmatter): string | null {
  if (frontmatter.backing && frontmatter.backing.trim() !== '') return frontmatter.backing.trim();
  if (frontmatter.full_mix && frontmatter.full_mix.trim() !== '') return frontmatter.full_mix.trim();
  return null;
}

export async function readSongFrontmatter(
  vaultPath: string,
  songTitle: string,
): Promise<{ frontmatter: SongFrontmatter; filePath: string } | null> {
  const songsDir = path.join(vaultPath, 'Songs');
  let files: string[];
  try {
    files = await fs.readdir(songsDir);
  } catch {
    return null;
  }

  const target = songTitle.toLowerCase();

  for (const file of files) {
    if (!file.endsWith('.md')) continue;
    const filePath = path.join(songsDir, file);
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(raw);
    const fm = parsed.data as SongFrontmatter;

    // Match against the frontmatter title field first — handles special characters
    // like apostrophes that would be stripped or altered in the filename.
    // Compare entity-decoded too, since yt-dlp titles can carry &#x27; etc.
    if (fm.title && (fm.title.toLowerCase() === target || decodeEntities(fm.title).toLowerCase() === target)) {
      return { frontmatter: fm, filePath };
    }

    // Fallback: derive title from filename (underscores → spaces)
    const base = path.basename(file, '.md').replace(/_/g, ' ').toLowerCase();
    if (base === target) {
      return { frontmatter: fm, filePath };
    }
  }

  return null;
}

// ─── Session snapshot ─────────────────────────────────────────────────────────

export async function writeSessionSnapshot(
  vaultPath: string,
  snapshot: SessionSnapshot,
): Promise<void> {
  const date = new Date().toISOString().split('T')[0];
  const sessionPath = path.join(vaultPath, 'Sessions', `${date}.md`);

  if (!(await fs.pathExists(sessionPath))) {
    // Create minimal session file if absent
    await fs.ensureDir(path.dirname(sessionPath));
    await fs.writeFile(
      sessionPath,
      `---\ntype: session\ndate: ${date}\nstatus: active\nactive_song: ""\nplayback_pos: 0\nspeed_percent: 100\ntranspose_semitones: 0\nloop_a: null\nloop_b: null\nactive_rig: ""\n---\n\n# Practice Log - ${date}\n`,
    );
  }

  const raw = await fs.readFile(sessionPath, 'utf-8');
  const parsed = matter(raw);
  // Write flat keys; preserve active_rig and any other fields not managed here
  parsed.data.active_song = `[[${snapshot.active_song}]]`;
  parsed.data.playback_pos = snapshot.playback_pos;
  parsed.data.speed_percent = snapshot.speed_percent;
  parsed.data.transpose_semitones = snapshot.transpose_semitones;
  parsed.data.loop_a = snapshot.loop_a ?? null;
  parsed.data.loop_b = snapshot.loop_b ?? null;

  const updated = matter.stringify(parsed.content, parsed.data);
  await fs.writeFile(sessionPath, updated);
}

// ─── Programmatic playback API ────────────────────────────────────────────────
// Quiet functions that return values instead of printing. The cmd* wrappers
// below add CLI output on top of these; the TUI calls these directly.

export interface StartPlaybackResult {
  song: string;
  audio: string;
  speed: number;
}

export async function startPlayback(
  libraryRoot: string,
  songTitle: string,
  options: { speed?: number; audioPath?: string } = {},
): Promise<StartPlaybackResult> {
  checkMpvInstalled();

  let audioPath = options.audioPath ?? null;
  let defaultSpeed = 1.0;

  if (!audioPath) {
    // Resolve the song from the database (source of truth). Auto-imports
    // legacy vault notes on first run via listLibrarySongs.
    const { RiffRaftDb } = await import('./db.js');
    const { getLibrarySong, importVaultSongs } = await import('./library.js');
    const db = RiffRaftDb.forLibrary(libraryRoot);
    try {
      if (db.songCount() === 0) await importVaultSongs(db, libraryRoot);
      const song = await getLibrarySong(db, libraryRoot, songTitle);
      if (!song) {
        throw new Error(
          `Song "${songTitle}" not found in library.\n` +
          `Tip: Add it with: rr audio process "${songTitle}" --file <url-or-file>`,
        );
      }
      audioPath = song.backingPath ?? song.fullMixPath;
      defaultSpeed = song.defaultSpeed;
      if (!audioPath) {
        throw new Error(
          `No audio file found for "${songTitle}".\n` +
          `Tip: Process audio first with: rr audio process "${songTitle}" --file <url-or-file>`,
        );
      }
    } finally {
      db.close();
    }
  }

  // Resolve absolute path (treat relative paths as relative to the library root)
  const resolvedAudio = path.isAbsolute(audioPath)
    ? audioPath
    : path.join(libraryRoot, audioPath);

  if (!(await fs.pathExists(resolvedAudio))) {
    throw new Error(`Audio file not found at: ${resolvedAudio}`);
  }

  // Stop any running mpv instance
  if (await isMpvRunning(IPC_SOCKET_PATH)) {
    try {
      await sendIpcCommand(IPC_SOCKET_PATH, ['quit']);
    } catch {
      // ignore — process may have already exited
    }
    // Give it a moment to clean up the socket
    await new Promise((r) => setTimeout(r, 200));
  }

  const initialSpeed = options.speed ?? defaultSpeed;

  const mpvArgs = [
    '--no-video',
    '--keep-open=yes',
    `--input-ipc-server=${IPC_SOCKET_PATH}`,
    `--speed=${initialSpeed}`,
    '--af=rubberband',
    resolvedAudio,
  ];

  const child = spawn('mpv', mpvArgs, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  // Wait briefly for mpv to open the socket
  let ready = false;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 100));
    if (await isMpvRunning(IPC_SOCKET_PATH)) { ready = true; break; }
  }

  if (!ready) {
    throw new Error('mpv did not start in time.');
  }

  // Write state file so status can report the vault song title (not the audio filename)
  // and track pitch_ratio (rubberband pitch cannot be read back via IPC)
  await fs.writeFile(STATE_FILE_PATH, JSON.stringify({ active_song: songTitle, active_rig: null, pitch_ratio: 1.0 }));

  return { song: songTitle, audio: resolvedAudio, speed: initialSpeed };
}

export async function togglePause(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['cycle', 'pause']);
}

/** Set playback speed, clamped to 0.5–2.0. Returns the clamped value. */
export async function setSpeed(speed: number, socketPath: string = IPC_SOCKET_PATH): Promise<number> {
  const clamped = Math.max(0.5, Math.min(2.0, speed));
  await sendIpcCommand(socketPath, ['set_property', 'speed', clamped]);
  return clamped;
}

/** Transpose playback, clamped to ±12 semitones. Returns the clamped value. */
export async function setPitch(semitones: number, socketPath: string = IPC_SOCKET_PATH): Promise<number> {
  const clamped = Math.max(-12, Math.min(12, semitones));
  // rubberband pitch is controlled via af-command; ratio is 2^(semitones/12).
  const ratio = Math.pow(2, clamped / 12);
  await sendIpcCommand(socketPath, ['af-command', 'rubberband', 'set-scale', ratio]);
  // Persist ratio in state file so status can read it back
  // (rubberband does not expose a gettable pitch property via IPC)
  try {
    const stateRaw = await fs.readFile(STATE_FILE_PATH, 'utf-8');
    const state = JSON.parse(stateRaw) as { active_song?: string; active_rig?: unknown; pitch_ratio?: number };
    state.pitch_ratio = ratio;
    await fs.writeFile(STATE_FILE_PATH, JSON.stringify(state));
  } catch {
    // state file absent; not fatal
  }
  return clamped;
}

export async function setLoop(start: number, end: number, socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-a', start]);
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-b', end]);
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-count', 'inf']);
}

/** Seek to loop A and re-arm looping. Returns the loop points. */
export async function snapToLoop(
  socketPath: string = IPC_SOCKET_PATH,
): Promise<{ a: number; b: number | null }> {
  const loopA = await sendIpcCommand(socketPath, ['get_property', 'ab-loop-a']).catch(() => null);
  if (loopA === 'no' || typeof loopA !== 'number' || !isFinite(loopA)) {
    throw new Error('No loop set. Use: rr playback loop <start> <end>');
  }
  const loopB = await sendIpcCommand(socketPath, ['get_property', 'ab-loop-b']).catch(() => null);
  await sendIpcCommand(socketPath, ['seek', loopA, 'absolute']);
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-count', 'inf']);
  return { a: loopA, b: typeof loopB === 'number' ? loopB : null };
}

export async function clearLoop(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-a', 'no']);
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-b', 'no']);
}

export async function stopPlayback(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['quit']);
  await fs.remove(STATE_FILE_PATH).catch(() => {});
}

/** Read current playback status from mpv + the state file. Never throws: fields
 *  fall back to zeros/nulls when mpv is unreachable. Use isMpvRunning() to
 *  distinguish "stopped" from "playing at 0". */
export async function getPlaybackStatus(
  socketPath: string = IPC_SOCKET_PATH,
): Promise<PlaybackStatus> {
  // Read active song and pitch ratio from state file (written by startPlayback / setPitch).
  let activeSong: string | null = null;
  let pitchRatio = 1.0;
  try {
    const stateRaw = await fs.readFile(STATE_FILE_PATH, 'utf-8');
    const state = JSON.parse(stateRaw) as { active_song?: string; pitch_ratio?: number };
    activeSong = state.active_song ?? null;
    if (typeof state.pitch_ratio === 'number' && state.pitch_ratio > 0) {
      pitchRatio = state.pitch_ratio;
    }
  } catch {
    // state file missing = no active song tracked
  }

  // Fetch playback properties from mpv
  const [pos, duration, speed, loopA, loopB, paused] = await Promise.all([
    sendIpcCommand(socketPath, ['get_property', 'time-pos']).catch(() => 0),
    sendIpcCommand(socketPath, ['get_property', 'duration']).catch(() => 0),
    sendIpcCommand(socketPath, ['get_property', 'speed']).catch(() => 1),
    sendIpcCommand(socketPath, ['get_property', 'ab-loop-a']).catch(() => null),
    sendIpcCommand(socketPath, ['get_property', 'ab-loop-b']).catch(() => null),
    sendIpcCommand(socketPath, ['get_property', 'pause']).catch(() => false),
  ]);

  // Convert pitch ratio (2^(n/12)) to semitones
  const pitchSemitones = Math.round(Math.log2(pitchRatio) * 12);

  return {
    active_song: activeSong,
    position: typeof pos === 'number' ? pos : 0,
    duration: typeof duration === 'number' ? duration : 0,
    speed: typeof speed === 'number' ? speed : 1,
    pitch: pitchSemitones,
    loop: {
      a: typeof loopA === 'number' ? loopA : null,
      b: typeof loopB === 'number' ? loopB : null,
    },
    paused: paused === true,
  };
}

// ─── Playback commands (CLI wrappers) ─────────────────────────────────────────

export async function cmdPlay(
  vaultPath: string,
  songTitle: string,
  options: { speed?: number; json?: boolean },
): Promise<void> {
  const result = await startPlayback(vaultPath, songTitle, { speed: options.speed });

  if (options.json) {
    process.stdout.write(JSON.stringify(result) + '\n');
  } else {
    process.stderr.write(`Playing: ${result.song}\nFile:    ${result.audio}\nSpeed:   ${result.speed}\n`);
  }
}

export async function cmdPause(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await togglePause(socketPath);
}

// Seek to an absolute position (in seconds) within the current track.
// For relative seeking (jumping forward/backward), use cmdSeekRelative instead.
export async function cmdSeek(seconds: number, socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['seek', seconds, 'absolute']);
}

export async function cmdSeekRelative(seconds: number, socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['seek', seconds, 'relative']);
}

export async function cmdSpeed(speed: number, socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  const clamped = await setSpeed(speed, socketPath);
  if (clamped !== speed) {
    process.stderr.write(`Warning: speed clamped to ${clamped} (range: 0.5–2.0)\n`);
  }
}

export async function cmdPitch(semitones: number, socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  const clamped = await setPitch(semitones, socketPath);
  if (clamped !== semitones) {
    process.stderr.write(`Warning: pitch clamped to ${clamped} semitones (range: -12 to 12)\n`);
  }
}

export async function cmdLoop(
  start: number,
  end: number,
  socketPath: string = IPC_SOCKET_PATH,
): Promise<void> {
  await setLoop(start, end, socketPath);
  process.stderr.write(`Loop set: A=${start.toFixed(2)}s  B=${end.toFixed(2)}s\n`);
}

export async function cmdLoopSnap(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  const { a, b } = await snapToLoop(socketPath);
  const bStr = b != null ? `${b.toFixed(2)}s` : 'not set';
  process.stderr.write(`Snapped to loop: A=${a.toFixed(2)}s  B=${bStr}\n`);
}

export async function cmdLoopClear(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await clearLoop(socketPath);
  process.stderr.write('Loop cleared.\n');
}

export async function cmdStop(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await stopPlayback(socketPath);
}

export async function cmdStatus(
  socketPath: string = IPC_SOCKET_PATH,
  jsonMode = false,
  _libraryRoot?: string,
): Promise<void> {
  const status = await getPlaybackStatus(socketPath);

  if (jsonMode) {
    process.stdout.write(JSON.stringify(status) + '\n');
  } else {
    process.stderr.write(
      `Song:     ${status.active_song ?? '(unknown)'}\n` +
      `Position: ${status.position.toFixed(1)}s / ${status.duration.toFixed(1)}s\n` +
      `Speed:    ${(status.speed * 100).toFixed(0)}%\n` +
      `Pitch:    ${status.pitch} semitones\n` +
      `Loop:     A=${status.loop.a != null ? status.loop.a.toFixed(2) + 's' : 'not set'}  B=${status.loop.b != null ? status.loop.b.toFixed(2) + 's' : 'not set'}\n` +
      `Paused:   ${status.paused}\n`,
    );
  }
  // Session history now lives in the SQLite database (recorded by the practice
  // UI), so status no longer writes markdown session snapshots.
}

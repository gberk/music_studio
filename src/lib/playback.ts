import net from 'net';
import os from 'os';
import { spawn } from 'child_process';
import { execSync } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';

export const IPC_SOCKET_PATH = path.join(os.tmpdir(), 'riffraft-mpv.sock');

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
  loop_points: number[];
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
    if (fm.title && fm.title.toLowerCase() === target) {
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
      `---\ntype: session\ndate: ${date}\nstatus: active\nsnapshot:\n  active_song: ""\n  playback_pos: 0\n  speed_percent: 100\n  transpose_semitones: 0\n  loop_points: []\n  active_rig: ""\n---\n\n# Practice Log - ${date}\n`,
    );
  }

  const raw = await fs.readFile(sessionPath, 'utf-8');
  const parsed = matter(raw);
  // Merge into existing snapshot to preserve fields not managed here (e.g. active_rig)
  parsed.data.snapshot = {
    ...(parsed.data.snapshot ?? {}),
    active_song: `[[${snapshot.active_song}]]`,
    playback_pos: snapshot.playback_pos,
    speed_percent: snapshot.speed_percent,
    transpose_semitones: snapshot.transpose_semitones,
    loop_points: snapshot.loop_points,
  };

  const updated = matter.stringify(parsed.content, parsed.data);
  await fs.writeFile(sessionPath, updated);
}

// ─── Playback commands ────────────────────────────────────────────────────────

export async function cmdPlay(
  vaultPath: string,
  songTitle: string,
  options: { speed?: number; json?: boolean },
): Promise<void> {
  checkMpvInstalled();

  const result = await readSongFrontmatter(vaultPath, songTitle);
  if (!result) {
    throw new Error(
      `Song "${songTitle}" not found in vault.\n` +
      `Tip: Create it with: rr vault new-song "${songTitle}"`,
    );
  }

  const audioPath = resolveSongAudioPath(result.frontmatter);
  if (!audioPath) {
    throw new Error(
      `No audio file found for "${songTitle}".\n` +
      `Tip: Process audio first with: rr audio download "${songTitle}"`,
    );
  }

  // Resolve absolute path (treat relative paths as relative to vault)
  const resolvedAudio = path.isAbsolute(audioPath)
    ? audioPath
    : path.join(vaultPath, audioPath);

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

  const initialSpeed = options.speed ?? result.frontmatter.default_speed ?? 1.0;

  const mpvArgs = [
    '--no-video',
    `--input-ipc-server=${IPC_SOCKET_PATH}`,
    `--speed=${initialSpeed}`,
    '--af=scaletempo',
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

  if (options.json) {
    process.stdout.write(JSON.stringify({ song: songTitle, audio: resolvedAudio, speed: initialSpeed }) + '\n');
  } else {
    process.stderr.write(`Playing: ${songTitle}\nFile:    ${resolvedAudio}\nSpeed:   ${initialSpeed}\n`);
  }
}

export async function cmdPause(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['cycle', 'pause']);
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
  const clamped = Math.max(0.5, Math.min(2.0, speed));
  if (clamped !== speed) {
    process.stderr.write(`Warning: speed clamped to ${clamped} (range: 0.5–2.0)\n`);
  }
  await sendIpcCommand(socketPath, ['set_property', 'speed', clamped]);
}

export async function cmdPitch(semitones: number, socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  const clamped = Math.max(-12, Math.min(12, semitones));
  if (clamped !== semitones) {
    process.stderr.write(`Warning: pitch clamped to ${clamped} semitones (range: -12 to 12)\n`);
  }
  // MPV pitch property is a ratio: 2^(semitones/12). audio-pitch-correction must be off.
  await sendIpcCommand(socketPath, ['set_property', 'audio-pitch-correction', false]);
  await sendIpcCommand(socketPath, ['set_property', 'pitch', Math.pow(2, clamped / 12)]);
}

export async function cmdLoopA(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  const pos = await sendIpcCommand(socketPath, ['get_property', 'time-pos']);
  if (typeof pos !== 'number' || !Number.isFinite(pos)) {
    process.stderr.write('Cannot set loop A: no active playback position (is anything loaded?)\n');
    return;
  }
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-a', pos]);
  process.stderr.write(`Loop A set at ${pos.toFixed(2)}s\n`);
}

export async function cmdLoopB(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  const pos = await sendIpcCommand(socketPath, ['get_property', 'time-pos']);
  if (typeof pos !== 'number' || !Number.isFinite(pos)) {
    process.stderr.write('Cannot set loop B: no active playback position (is anything loaded?)\n');
    return;
  }
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-b', pos]);
  process.stderr.write(`Loop B set at ${pos.toFixed(2)}s\n`);
}

export async function cmdLoopClear(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-a', 'no']);
  await sendIpcCommand(socketPath, ['set_property', 'ab-loop-b', 'no']);
  process.stderr.write('Loop cleared.\n');
}

export async function cmdStop(socketPath: string = IPC_SOCKET_PATH): Promise<void> {
  await sendIpcCommand(socketPath, ['quit']);
}

export async function cmdStatus(
  socketPath: string = IPC_SOCKET_PATH,
  jsonMode = false,
  vaultPath?: string,
): Promise<void> {
  // Fetch all properties in parallel
  const [mediaTitle, pos, duration, speed, pitchRaw, loopA, loopB, paused] = await Promise.all([
    sendIpcCommand(socketPath, ['get_property', 'media-title']).catch(() => null),
    sendIpcCommand(socketPath, ['get_property', 'time-pos']).catch(() => 0),
    sendIpcCommand(socketPath, ['get_property', 'duration']).catch(() => 0),
    sendIpcCommand(socketPath, ['get_property', 'speed']).catch(() => 1),
    sendIpcCommand(socketPath, ['get_property', 'pitch']).catch(() => null),
    sendIpcCommand(socketPath, ['get_property', 'ab-loop-a']).catch(() => null),
    sendIpcCommand(socketPath, ['get_property', 'ab-loop-b']).catch(() => null),
    sendIpcCommand(socketPath, ['get_property', 'pause']).catch(() => false),
  ]);

  // Convert mpv's pitch ratio (2^(n/12)) back to semitones; default 0 if unavailable
  const pitchSemitones = typeof pitchRaw === 'number' && pitchRaw > 0
    ? Math.round(Math.log2(pitchRaw) * 12)
    : 0;

  const status: PlaybackStatus = {
    active_song: typeof mediaTitle === 'string' ? mediaTitle : null,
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

  // Persist snapshot to today's session note (spec: serialize on status call)
  if (vaultPath && status.active_song) {
    const loopPoints: number[] = typeof loopA === 'number' && typeof loopB === 'number'
      ? [loopA, loopB]
      : [];
    await writeSessionSnapshot(vaultPath, {
      active_song: status.active_song,
      playback_pos: status.position,
      speed_percent: Math.round(status.speed * 100),
      transpose_semitones: pitchSemitones,
      loop_points: loopPoints,
    }).catch(() => {
      // Non-fatal: don't fail status if snapshot write fails
    });
  }
}

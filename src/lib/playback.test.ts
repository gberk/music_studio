import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import net from 'net';
import os from 'os';
import path from 'path';
import fs from 'fs-extra';
import matter from 'gray-matter';

import {
  sendIpcCommand,
  resolveSongAudioPath,
  readSongFrontmatter,
  writeSessionSnapshot,
  cmdLoop,
  cmdLoopSnap,
  cmdPitch,
  STATE_FILE_PATH,
  type SongFrontmatter,
  type SessionSnapshot,
} from './playback.js';

// ─── IPC Socket Tests ─────────────────────────────────────────────────────────

describe('sendIpcCommand', () => {
  let server: net.Server;
  let socketPath: string;

  beforeEach(async () => {
    socketPath = path.join(os.tmpdir(), `riffraft-test-${process.pid}-${Date.now()}.sock`);
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      if (server?.listening) server.close(() => resolve());
      else resolve();
    });
    await fs.remove(socketPath).catch(() => {});
  });

  it('sends the correct JSON command and resolves with data', async () => {
    const received: string[] = [];

    server = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        received.push(chunk.toString());
        // Respond with a success payload
        socket.write(JSON.stringify({ error: 'success', data: 42 }) + '\n');
      });
    });

    await new Promise<void>((resolve) => server.listen(socketPath, resolve));

    const result = await sendIpcCommand(socketPath, ['get_property', 'time-pos']);

    expect(result).toBe(42);
    expect(received).toHaveLength(1);
    const sent = JSON.parse(received[0].trim());
    expect(sent).toEqual({ command: ['get_property', 'time-pos'] });
  });

  it('sends set_property command with correct payload', async () => {
    const received: string[] = [];

    server = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        received.push(chunk.toString());
        socket.write(JSON.stringify({ error: 'success', data: null }) + '\n');
      });
    });

    await new Promise<void>((resolve) => server.listen(socketPath, resolve));

    await sendIpcCommand(socketPath, ['set_property', 'speed', 0.8]);

    const sent = JSON.parse(received[0].trim());
    expect(sent).toEqual({ command: ['set_property', 'speed', 0.8] });
  });

  it('rejects when socket does not exist (mpv not running)', async () => {
    await expect(
      sendIpcCommand(path.join(os.tmpdir(), 'nonexistent-riffraft-test.sock'), [
        'get_property',
        'time-pos',
      ]),
    ).rejects.toThrow('mpv is not running. Start playback with: rr playback play <songTitle>');
  });

  it('rejects on mpv IPC error response', async () => {
    server = net.createServer((socket) => {
      socket.on('data', () => {
        socket.write(JSON.stringify({ error: 'property unavailable' }) + '\n');
      });
    });

    await new Promise<void>((resolve) => server.listen(socketPath, resolve));

    await expect(
      sendIpcCommand(socketPath, ['get_property', 'no-such-prop']),
    ).rejects.toThrow('mpv IPC error: property unavailable');
  });
});

// ─── Vault Path Resolution Tests ─────────────────────────────────────────────

describe('resolveSongAudioPath', () => {
  it('returns backing when set', () => {
    const fm: SongFrontmatter = { backing: '/audio/neon_backing.mp3', full_mix: '/audio/neon_full.mp3' };
    expect(resolveSongAudioPath(fm)).toBe('/audio/neon_backing.mp3');
  });

  it('falls back to full_mix when backing is empty', () => {
    const fm: SongFrontmatter = { backing: '', full_mix: '/audio/neon_full.mp3' };
    expect(resolveSongAudioPath(fm)).toBe('/audio/neon_full.mp3');
  });

  it('falls back to full_mix when backing is whitespace', () => {
    const fm: SongFrontmatter = { backing: '   ', full_mix: '/audio/neon_full.mp3' };
    expect(resolveSongAudioPath(fm)).toBe('/audio/neon_full.mp3');
  });

  it('returns null when both fields are empty', () => {
    const fm: SongFrontmatter = { backing: '', full_mix: '' };
    expect(resolveSongAudioPath(fm)).toBeNull();
  });

  it('returns null when both fields are absent', () => {
    const fm: SongFrontmatter = {};
    expect(resolveSongAudioPath(fm)).toBeNull();
  });
});

describe('readSongFrontmatter', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-vault-'));
    await fs.ensureDir(path.join(tmpDir, 'Songs'));
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('reads frontmatter from a matching song file', async () => {
    const content = matter.stringify('# Neon', {
      title: 'Neon',
      backing: 'Assets/Audio/neon_backing.mp3',
      full_mix: '',
    });
    await fs.writeFile(path.join(tmpDir, 'Songs', 'Neon.md'), content);

    const result = await readSongFrontmatter(tmpDir, 'Neon');
    expect(result).not.toBeNull();
    expect(result!.frontmatter.title).toBe('Neon');
    expect(result!.frontmatter.backing).toBe('Assets/Audio/neon_backing.mp3');
  });

  it('matches song title case-insensitively', async () => {
    const content = matter.stringify('# Neon', { title: 'Neon', backing: 'file.mp3' });
    await fs.writeFile(path.join(tmpDir, 'Songs', 'Neon.md'), content);

    const result = await readSongFrontmatter(tmpDir, 'neon');
    expect(result).not.toBeNull();
  });

  it("matches by frontmatter title when filename differs (handles apostrophes)", async () => {
    const content = matter.stringify("# Mary Jane's Last Dance", {
      title: "Mary Jane's Last Dance",
      backing: 'file.mp3',
    });
    // Filename uses underscores and drops apostrophe, as a real vault file would
    await fs.writeFile(path.join(tmpDir, 'Songs', 'Mary_Janes_Last_Dance.md'), content);

    const result = await readSongFrontmatter(tmpDir, "Mary Jane's Last Dance");
    expect(result).not.toBeNull();
    expect(result!.frontmatter.title).toBe("Mary Jane's Last Dance");
  });

  it('returns null when song does not exist', async () => {
    const result = await readSongFrontmatter(tmpDir, 'Nonexistent Song');
    expect(result).toBeNull();
  });
});

// ─── Session Snapshot Serialization Tests ─────────────────────────────────────

describe('writeSessionSnapshot', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-sessions-'));
    await fs.ensureDir(path.join(tmpDir, 'Sessions'));
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('creates a new session file and writes the snapshot', async () => {
    const snapshot: SessionSnapshot = {
      active_song: 'Neon',
      playback_pos: 145.5,
      speed_percent: 80,
      transpose_semitones: 1,
      loop_a: 30.0,
      loop_b: 45.0,
    };

    await writeSessionSnapshot(tmpDir, snapshot);

    const date = new Date().toISOString().split('T')[0];
    const filePath = path.join(tmpDir, 'Sessions', `${date}.md`);
    expect(await fs.pathExists(filePath)).toBe(true);

    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(raw);

    expect(parsed.data.active_song).toBe('[[Neon]]');
    expect(parsed.data.playback_pos).toBe(145.5);
    expect(parsed.data.speed_percent).toBe(80);
    expect(parsed.data.transpose_semitones).toBe(1);
    expect(parsed.data.loop_a).toBe(30.0);
    expect(parsed.data.loop_b).toBe(45.0);
  });

  it('updates an existing session file without clobbering other frontmatter', async () => {
    const date = new Date().toISOString().split('T')[0];
    const filePath = path.join(tmpDir, 'Sessions', `${date}.md`);

    const existing = matter.stringify('# Practice Log', {
      type: 'session',
      date,
      status: 'active',
      active_song: '',
      playback_pos: 0,
      speed_percent: 100,
      transpose_semitones: 0,
      loop_a: null,
      loop_b: null,
    });
    await fs.writeFile(filePath, existing);

    const snapshot: SessionSnapshot = {
      active_song: 'Comfortably Numb',
      playback_pos: 200.0,
      speed_percent: 90,
      transpose_semitones: -1,
      loop_a: null,
      loop_b: null,
    };

    await writeSessionSnapshot(tmpDir, snapshot);

    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(raw);

    // Snapshot updated (flat keys)
    expect(parsed.data.active_song).toBe('[[Comfortably Numb]]');
    expect(parsed.data.playback_pos).toBe(200.0);
    // Other frontmatter preserved
    expect(parsed.data.type).toBe('session');
    expect(parsed.data.status).toBe('active');
  });

  it('preserves existing flat fields not managed by writeSessionSnapshot (e.g. active_rig)', async () => {
    const date = new Date().toISOString().split('T')[0];
    const filePath = path.join(tmpDir, 'Sessions', `${date}.md`);

    const existing = matter.stringify('# Practice Log', {
      type: 'session',
      active_song: '',
      playback_pos: 0,
      speed_percent: 100,
      transpose_semitones: 0,
      loop_a: null,
      loop_b: null,
      active_rig: 'Fuzz',
    });
    await fs.writeFile(filePath, existing);

    await writeSessionSnapshot(tmpDir, {
      active_song: 'Neon',
      playback_pos: 10,
      speed_percent: 80,
      transpose_semitones: 0,
      loop_a: null,
      loop_b: null,
    });

    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(raw);
    // active_rig preserved (not touched by writeSessionSnapshot)
    expect(parsed.data.active_rig).toBe('Fuzz');
    expect(parsed.data.active_song).toBe('[[Neon]]');
  });

  it('stores null loop_a and loop_b when not set', async () => {
    const snapshot: SessionSnapshot = {
      active_song: 'Test',
      playback_pos: 0,
      speed_percent: 100,
      transpose_semitones: 0,
      loop_a: null,
      loop_b: null,
    };

    await writeSessionSnapshot(tmpDir, snapshot);

    const date = new Date().toISOString().split('T')[0];
    const raw = await fs.readFile(path.join(tmpDir, 'Sessions', `${date}.md`), 'utf-8');
    const parsed = matter(raw);
    expect(parsed.data.loop_a).toBeNull();
    expect(parsed.data.loop_b).toBeNull();
  });
});

// ─── cmdLoop Tests ─────────────────────────────────────────────────────────────

describe('cmdLoop', () => {
  let server: net.Server;
  let socketPath: string;
  let received: string[];

  beforeEach(async () => {
    socketPath = path.join(os.tmpdir(), `riffraft-test-${process.pid}-${Date.now()}.sock`);
    received = [];
    server = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        received.push(chunk.toString().trim());
        socket.write(JSON.stringify({ error: 'success', data: null }) + '\n');
      });
    });
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      if (server?.listening) server.close(() => resolve());
      else resolve();
    });
    await fs.remove(socketPath).catch(() => {});
  });

  it('sends ab-loop-a, ab-loop-b, and ab-loop-count=inf in order', async () => {
    await cmdLoop(30.0, 45.0, socketPath);

    expect(received).toHaveLength(3);
    expect(JSON.parse(received[0])).toEqual({ command: ['set_property', 'ab-loop-a', 30.0] });
    expect(JSON.parse(received[1])).toEqual({ command: ['set_property', 'ab-loop-b', 45.0] });
    expect(JSON.parse(received[2])).toEqual({ command: ['set_property', 'ab-loop-count', 'inf'] });
  });

  it('rejects when mpv is not running', async () => {
    const deadSocket = path.join(os.tmpdir(), `riffraft-test-dead-${process.pid}.sock`);
    await expect(cmdLoop(10, 20, deadSocket)).rejects.toThrow('mpv is not running');
  });
});

// ─── cmdLoopSnap Tests ─────────────────────────────────────────────────────────

describe('cmdLoopSnap', () => {
  let server: net.Server;
  let socketPath: string;
  let received: string[];

  beforeEach(async () => {
    socketPath = path.join(os.tmpdir(), `riffraft-test-${process.pid}-${Date.now()}.sock`);
    received = [];
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      if (server?.listening) server.close(() => resolve());
      else resolve();
    });
    await fs.remove(socketPath).catch(() => {});
  });

  it('seeks to loop-a, sets ab-loop-count=inf when loop is armed', async () => {
    // Server responds with loopA=30.0 for get_property ab-loop-a,
    // loopB=45.0 for get_property ab-loop-b, then success for seek and set_property
    const responses = [
      JSON.stringify({ error: 'success', data: 30.0 }),  // get ab-loop-a
      JSON.stringify({ error: 'success', data: 45.0 }),  // get ab-loop-b
      JSON.stringify({ error: 'success', data: null }),   // seek
      JSON.stringify({ error: 'success', data: null }),   // set ab-loop-count
    ];
    let idx = 0;

    server = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        received.push(chunk.toString().trim());
        socket.write(responses[idx++] + '\n');
      });
    });
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));

    await cmdLoopSnap(socketPath);

    expect(received).toHaveLength(4);
    expect(JSON.parse(received[0])).toEqual({ command: ['get_property', 'ab-loop-a'] });
    expect(JSON.parse(received[1])).toEqual({ command: ['get_property', 'ab-loop-b'] });
    expect(JSON.parse(received[2])).toEqual({ command: ['seek', 30.0, 'absolute'] });
    expect(JSON.parse(received[3])).toEqual({ command: ['set_property', 'ab-loop-count', 'inf'] });
  });

  it('throws when ab-loop-a is not set', async () => {
    server = net.createServer((socket) => {
      socket.on('data', () => {
        socket.write(JSON.stringify({ error: 'success', data: 'no' }) + '\n');
      });
    });
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));

    await expect(cmdLoopSnap(socketPath)).rejects.toThrow(
      'No loop set. Use: rr playback loop <start> <end>',
    );
  });
});

// ─── cmdPitch Tests ────────────────────────────────────────────────────────────

describe('cmdPitch', () => {
  let server: net.Server;
  let socketPath: string;
  let received: string[];

  beforeEach(async () => {
    socketPath = path.join(os.tmpdir(), `riffraft-test-${process.pid}-${Date.now()}.sock`);
    received = [];
    // Provide a minimal state file so cmdPitch can persist the ratio
    await fs.writeFile(STATE_FILE_PATH, JSON.stringify({ active_song: 'Test', active_rig: null, pitch_ratio: 1.0 }));
    server = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        received.push(chunk.toString().trim());
        socket.write(JSON.stringify({ error: 'success', data: null }) + '\n');
      });
    });
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      if (server?.listening) server.close(() => resolve());
      else resolve();
    });
    await fs.remove(socketPath).catch(() => {});
    await fs.remove(STATE_FILE_PATH).catch(() => {});
  });

  it('sends af-command rubberband set-scale with correct ratio', async () => {
    await cmdPitch(7, socketPath);

    expect(received).toHaveLength(1);
    const sent = JSON.parse(received[0]);
    expect(sent.command[0]).toBe('af-command');
    expect(sent.command[1]).toBe('rubberband');
    expect(sent.command[2]).toBe('set-scale');
    expect(sent.command[3]).toBeCloseTo(Math.pow(2, 7 / 12), 5);
  });

  it('persists pitch_ratio to state file', async () => {
    await cmdPitch(-5, socketPath);

    const stateRaw = await fs.readFile(STATE_FILE_PATH, 'utf-8');
    const state = JSON.parse(stateRaw) as { pitch_ratio: number };
    expect(state.pitch_ratio).toBeCloseTo(Math.pow(2, -5 / 12), 5);
  });

  it('sends a single IPC command (no audio-pitch-correction call)', async () => {
    await cmdPitch(0, socketPath);
    expect(received).toHaveLength(1);
  });
});

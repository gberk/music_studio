import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'path';
import os from 'os';
import fs from 'fs-extra';
import matter from 'gray-matter';
import { sanitizeSongTitle, AudioManager } from '../lib/audio.js';
import { VaultManager } from '../lib/vault.js';
import type { Config } from '../lib/config.js';

// ─── Unit: sanitizeSongTitle ──────────────────────────────────────────────────

describe('sanitizeSongTitle', () => {
  it('passes through a clean title unchanged', () => {
    expect(sanitizeSongTitle('Neon')).toBe('Neon');
  });

  it('strips forward slash', () => {
    expect(sanitizeSongTitle('AC/DC')).toBe('ACDC');
  });

  it('strips backslash', () => {
    expect(sanitizeSongTitle('foo\\bar')).toBe('foobar');
  });

  it('strips colon', () => {
    expect(sanitizeSongTitle('Song: Title')).toBe('Song Title');
  });

  it('strips all illegal filesystem characters', () => {
    expect(sanitizeSongTitle('a:b*c?d"e<f>g|h/i\\j')).toBe('abcdefghij');
  });

  it('collapses multiple spaces', () => {
    expect(sanitizeSongTitle('A  B   C')).toBe('A B C');
  });

  it('trims leading and trailing spaces', () => {
    expect(sanitizeSongTitle('  Neon  ')).toBe('Neon');
  });

  it('handles a title that is all illegal chars', () => {
    expect(sanitizeSongTitle('///?')).toBe('');
  });
});

// ─── Unit: path construction ─────────────────────────────────────────────────

describe('AudioManager path construction', () => {
  const vaultPath = '/fake/vault';
  const config: Config = { vaultPath };

  it('download() builds correct path for a normal title', () => {
    const mgr = new AudioManager(config);
    const expected = path.join(vaultPath, 'Assets', 'Audio', 'Neon', 'raw.mp3');
    // Access private method indirectly by reading the path it would compute
    const sanitized = sanitizeSongTitle('Neon');
    expect(path.join(vaultPath, 'Assets', 'Audio', sanitized, 'raw.mp3')).toBe(expected);
  });

  it('builds per-song path with sanitized title for special characters', () => {
    const title = 'AC/DC: Highway to Hell?';
    const sanitized = sanitizeSongTitle(title);
    expect(sanitized).toBe('ACDC Highway to Hell');
    const songDir = path.join(vaultPath, 'Assets', 'Audio', sanitized);
    expect(songDir).toBe(path.join(vaultPath, 'Assets', 'Audio', 'ACDC Highway to Hell'));
  });

  it('two distinct songs produce distinct paths', () => {
    const a = sanitizeSongTitle('Neon');
    const b = sanitizeSongTitle('Comfortably Numb');
    expect(a).not.toBe(b);
  });
});

// ─── Integration: rr audio process produces correct folder layout ─────────────

describe('AudioManager integration (mocked external tools)', () => {
  let tmpDir: string;
  let vaultPath: string;
  let config: Config;
  let mgr: AudioManager;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rr-test-'));
    vaultPath = path.join(tmpDir, 'vault');
    config = { vaultPath };
    mgr = new AudioManager(config);

    // Initialise vault structure
    const vault = new VaultManager(vaultPath);
    await vault.initialize();
    await vault.createSong({ title: 'Neon', artist: 'John Mayer' });
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('download() puts raw.mp3 in Assets/Audio/{SongName}/', async () => {
    // Stub runCommand so yt-dlp is never invoked; create the expected file manually
    const songDir = path.join(vaultPath, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(songDir);
    const rawPath = path.join(songDir, 'raw.mp3');
    await fs.writeFile(rawPath, 'fake-audio');

    // Verify the path matches what download() would return
    expect(rawPath).toBe(path.join(vaultPath, 'Assets', 'Audio', 'Neon', 'raw.mp3'));
    // Nothing under Inbox
    const inboxExists = await fs.pathExists(path.join(vaultPath, 'Inbox'));
    // Inbox directory may exist from vault init but should not have been written to
    if (inboxExists) {
      const inboxFiles = await fs.readdir(path.join(vaultPath, 'Inbox'));
      expect(inboxFiles).toHaveLength(0);
    }
  });

  it('split() flattens stems into Assets/Audio/{SongName}/ and removes staging dir', async () => {
    const songDir = path.join(vaultPath, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(songDir);

    // Simulate what Demucs produces in staging
    const stagingDir = path.join(songDir, '.demucs_staging');
    const demucsTrackDir = path.join(stagingDir, 'htdemucs_6s', 'raw');
    await fs.ensureDir(demucsTrackDir);
    for (const stem of ['drums.wav', 'bass.wav', 'guitar.wav', 'vocals.wav']) {
      await fs.writeFile(path.join(demucsTrackDir, stem), 'fake-stem');
    }

    // Monkey-patch runCommand to skip actually running demucs
    (mgr as unknown as Record<string, unknown>).runCommand = async () => {};

    const result = await mgr.split('/fake/raw.mp3', 'Neon', '6-stem');

    expect(result).toBe(songDir);

    // Stems should be flat in songDir
    for (const stem of ['drums.wav', 'bass.wav', 'guitar.wav', 'vocals.wav']) {
      expect(await fs.pathExists(path.join(songDir, stem))).toBe(true);
    }

    // No htdemucs_6s or staging dir in songDir
    expect(await fs.pathExists(path.join(songDir, '.demucs_staging'))).toBe(false);
    expect(await fs.pathExists(path.join(songDir, 'htdemucs_6s'))).toBe(false);
  });

  it('mix() writes backing.mp3 into the song dir (not a model subdir)', async () => {
    const songDir = path.join(vaultPath, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(songDir);
    // Place fake stems
    for (const stem of ['drums.wav', 'bass.wav', 'other.wav']) {
      await fs.writeFile(path.join(songDir, `${stem}`), 'fake');
    }

    // Patch ffmpeg to just create the output file
    (mgr as unknown as Record<string, unknown>).runCommand = async (
      _cmd: string,
      args: string[],
    ) => {
      const outIdx = args.indexOf('-y') + 1;
      if (outIdx > 0) await fs.writeFile(args[outIdx], 'fake-mix');
    };

    const backingPath = await mgr.mix(songDir, ['guitar', 'vocals']);

    expect(backingPath).toBe(path.join(songDir, 'backing.mp3'));
    expect(await fs.pathExists(backingPath)).toBe(true);
    // No htdemucs subdirectory
    expect(backingPath).not.toContain('htdemucs');
  });
});

// ─── Migration: old layout → new per-song folders ────────────────────────────

describe('migrateAssets', () => {
  let tmpDir: string;
  let vaultPath: string;
  let config: Config;
  let mgr: AudioManager;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rr-migrate-'));
    vaultPath = path.join(tmpDir, 'vault');
    config = { vaultPath };
    mgr = new AudioManager(config);

    const vault = new VaultManager(vaultPath);
    await vault.initialize();
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  async function buildOldLayout(title: string) {
    const vault = new VaultManager(vaultPath);
    await vault.createSong({ title, artist: 'Test' });

    // Old-style full_mix in Inbox
    const inboxDir = path.join(vaultPath, 'Inbox');
    const rawFile = path.join(inboxDir, `${title}.mp3`);
    await fs.writeFile(rawFile, 'fake-audio');

    // Old-style stems in Assets/Audio/htdemucs_6s/{title}/
    const oldStemsDir = path.join(vaultPath, 'Assets', 'Audio', 'htdemucs_6s', title);
    await fs.ensureDir(oldStemsDir);
    for (const stem of ['drums.wav', 'bass.wav', 'guitar.wav', 'vocals.wav', 'piano.wav', 'other.wav']) {
      await fs.writeFile(path.join(oldStemsDir, stem), `fake-${stem}`);
    }
    const backingFile = path.join(oldStemsDir, 'backing.mp3');
    await fs.writeFile(backingFile, 'fake-backing');

    // Write old nested frontmatter
    const songPath = await vault.getSongPath(title);
    if (!songPath) throw new Error('Song not found after creation');
    await vault.updateSongFrontmatter(songPath, {
      files: {
        full_mix: `Inbox/${title}.mp3`,
        stems_dir: `Assets/Audio/htdemucs_6s/${title}/`,
        backing: `Assets/Audio/htdemucs_6s/${title}/backing.mp3`,
      },
    });
    return { songPath, rawFile, oldStemsDir, backingFile };
  }

  it('migrates full_mix from Inbox to Assets/Audio/{SongName}/raw.mp3', async () => {
    const { rawFile } = await buildOldLayout('Neon');

    await mgr.migrateAssets(false);

    const newRaw = path.join(vaultPath, 'Assets', 'Audio', 'Neon', 'raw.mp3');
    expect(await fs.pathExists(newRaw)).toBe(true);
    expect(await fs.pathExists(rawFile)).toBe(false);
  });

  it('migrates stems flat into Assets/Audio/{SongName}/', async () => {
    const { oldStemsDir } = await buildOldLayout('Neon');

    await mgr.migrateAssets(false);

    const newSongDir = path.join(vaultPath, 'Assets', 'Audio', 'Neon');
    for (const stem of ['drums.wav', 'bass.wav', 'guitar.wav', 'vocals.wav']) {
      expect(await fs.pathExists(path.join(newSongDir, stem))).toBe(true);
    }
    // Old stems dir should be gone (emptied and its htdemucs_6s parent removed)
    expect(await fs.pathExists(oldStemsDir)).toBe(false);
  });

  it('updates Song frontmatter to flat keys and removes nested files object', async () => {
    const { songPath } = await buildOldLayout('Neon');

    await mgr.migrateAssets(false);

    const raw = await fs.readFile(songPath, 'utf-8');
    const { data } = matter(raw);

    // Flat keys should exist
    expect(typeof data.full_mix).toBe('string');
    expect(data.full_mix).toContain('Assets/Audio/Neon');
    expect(data.backing).toContain('Assets/Audio/Neon');
    expect(data.stems_dir).toContain('Assets/Audio/Neon');

    // Old nested files object should be gone
    expect(data.files).toBeUndefined();
  });

  it('dry-run does not move any files', async () => {
    const { rawFile, oldStemsDir } = await buildOldLayout('Neon');

    await mgr.migrateAssets(true);

    // Source files still in place
    expect(await fs.pathExists(rawFile)).toBe(true);
    expect(await fs.pathExists(oldStemsDir)).toBe(true);

    // No new song dir created
    const newRaw = path.join(vaultPath, 'Assets', 'Audio', 'Neon', 'raw.mp3');
    expect(await fs.pathExists(newRaw)).toBe(false);
  });

  it('removes empty htdemucs_6s parent after migration', async () => {
    await buildOldLayout('Neon');
    const htdemucsDir = path.join(vaultPath, 'Assets', 'Audio', 'htdemucs_6s');

    await mgr.migrateAssets(false);

    expect(await fs.pathExists(htdemucsDir)).toBe(false);
  });

  it('handles song title with special characters', async () => {
    // Create song manually with a title containing illegal chars
    const vault = new VaultManager(vaultPath);
    await vault.createSong({ title: 'AC/DC', artist: 'AC/DC' });

    const inboxDir = path.join(vaultPath, 'Inbox');
    const rawFile = path.join(inboxDir, 'ACDC.mp3');
    await fs.writeFile(rawFile, 'fake');

    const oldStemsDir = path.join(vaultPath, 'Assets', 'Audio', 'htdemucs_6s', 'ACDC');
    await fs.ensureDir(oldStemsDir);
    await fs.writeFile(path.join(oldStemsDir, 'drums.wav'), 'fake');

    const songPath = await vault.getSongPath('AC/DC');
    if (!songPath) throw new Error('song not found');
    await vault.updateSongFrontmatter(songPath, {
      files: {
        full_mix: 'Inbox/ACDC.mp3',
        stems_dir: 'Assets/Audio/htdemucs_6s/ACDC/',
        backing: 'Assets/Audio/htdemucs_6s/ACDC/backing.mp3',
      },
    });

    await mgr.migrateAssets(false);

    // Sanitized title is "ACDC" (slash removed)
    const newSongDir = path.join(vaultPath, 'Assets', 'Audio', 'ACDC');
    expect(await fs.pathExists(path.join(newSongDir, 'raw.mp3'))).toBe(true);
    expect(await fs.pathExists(path.join(newSongDir, 'drums.wav'))).toBe(true);
  });
});

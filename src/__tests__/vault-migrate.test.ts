import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import matter from 'gray-matter';
import {
  flattenSongFrontmatter,
  isAlreadyFlat,
  diffFrontmatter,
  VaultManager,
} from '../lib/vault.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const NESTED_FRONTMATTER = {
  type: 'song',
  id: 'abc-123',
  title: 'Neon',
  artist: 'John Mayer',
  meta: { bpm: 102, key: 'Eb Minor', tuning: 'Standard' },
  files: {
    full_mix: '/audio/neon.mp3',
    backing: '/audio/neon_backing.mp3',
    stems_dir: '/audio/neon_stems',
  },
  defaults: { preferred_rig: 'Fuzz', speed: 0.85, transpose: -1 },
  state: { last_practiced: '2026-02-20', mastery: 3 },
};

const NESTED_SONG_MD = `---
type: song
id: "abc-123"
title: "Neon"
artist: "John Mayer"
meta:
  bpm: 102
  key: "Eb Minor"
  tuning: "Standard"
files:
  full_mix: "/audio/neon.mp3"
  backing: "/audio/neon_backing.mp3"
  stems_dir: "/audio/neon_stems"
defaults:
  preferred_rig: "Fuzz"
  speed: 0.85
  transpose: -1
state:
  last_practiced: "2026-02-20"
  mastery: 3
---

# Neon
`;

const FLAT_SONG_MD = `---
type: song
id: "abc-123"
title: "Neon"
artist: "John Mayer"
bpm: 102
key: "Eb Minor"
tuning: "Standard"
full_mix: "/audio/neon.mp3"
backing: "/audio/neon_backing.mp3"
stems_dir: "/audio/neon_stems"
preferred_rig: "Fuzz"
default_speed: 0.85
default_transpose: -1
last_practiced: "2026-02-20"
mastery: 3
---

# Neon
`;

// ---------------------------------------------------------------------------
// Unit: flattenSongFrontmatter
// ---------------------------------------------------------------------------

describe('flattenSongFrontmatter', () => {
  it('lifts meta.bpm to top-level bpm', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.bpm).toBe(102);
  });

  it('lifts meta.key to top-level key', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.key).toBe('Eb Minor');
  });

  it('lifts meta.tuning to top-level tuning', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.tuning).toBe('Standard');
  });

  it('lifts files.full_mix to top-level full_mix', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.full_mix).toBe('/audio/neon.mp3');
  });

  it('lifts files.backing to top-level backing', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.backing).toBe('/audio/neon_backing.mp3');
  });

  it('lifts files.stems_dir to top-level stems_dir', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.stems_dir).toBe('/audio/neon_stems');
  });

  it('lifts defaults.preferred_rig to top-level preferred_rig', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.preferred_rig).toBe('Fuzz');
  });

  it('lifts defaults.speed to top-level default_speed', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.default_speed).toBe(0.85);
  });

  it('lifts defaults.transpose to top-level default_transpose', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.default_transpose).toBe(-1);
  });

  it('lifts state.last_practiced to top-level last_practiced', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.last_practiced).toBe('2026-02-20');
  });

  it('lifts state.mastery to top-level mastery', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.mastery).toBe(3);
  });

  it('preserves id, title, artist, type', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect(flat.id).toBe('abc-123');
    expect(flat.title).toBe('Neon');
    expect(flat.artist).toBe('John Mayer');
    expect(flat.type).toBe('song');
  });

  it('removes nested meta/files/defaults/state objects', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    expect((flat as Record<string, unknown>).meta).toBeUndefined();
    expect((flat as Record<string, unknown>).files).toBeUndefined();
    expect((flat as Record<string, unknown>).defaults).toBeUndefined();
    expect((flat as Record<string, unknown>).state).toBeUndefined();
  });

  it('preserves unknown extra top-level keys', () => {
    const withExtra = { ...NESTED_FRONTMATTER, custom_tag: 'jazz' };
    const flat = flattenSongFrontmatter(withExtra as Record<string, unknown>);
    expect((flat as Record<string, unknown>).custom_tag).toBe('jazz');
  });

  it('handles partially hand-edited notes (flat keys already present alongside nested)', () => {
    const partial = {
      ...NESTED_FRONTMATTER,
      bpm: 99, // flat key present — nested should win (meta.bpm)
    };
    const flat = flattenSongFrontmatter(partial as Record<string, unknown>);
    // meta.bpm takes precedence over top-level bpm when nested group exists
    expect(flat.bpm).toBe(102);
  });

  it('handles notes that have no nested groups at all', () => {
    const alreadyFlat = {
      type: 'song',
      id: 'xyz',
      title: 'Test',
      artist: 'Artist',
      bpm: 120,
      key: 'A Major',
      tuning: 'Standard',
      full_mix: '',
      backing: '',
      stems_dir: '',
      preferred_rig: '',
      default_speed: 1.0,
      default_transpose: 0,
      last_practiced: '2026-01-01',
      mastery: 1,
    };
    const flat = flattenSongFrontmatter(alreadyFlat as Record<string, unknown>);
    expect(flat.bpm).toBe(120);
    expect(flat.default_speed).toBe(1.0);
  });
});

// ---------------------------------------------------------------------------
// Unit: isAlreadyFlat
// ---------------------------------------------------------------------------

describe('isAlreadyFlat', () => {
  it('returns false for nested schema', () => {
    expect(isAlreadyFlat(NESTED_FRONTMATTER as Record<string, unknown>)).toBe(false);
  });

  it('returns true for flat schema', () => {
    const flat = {
      type: 'song', id: 'x', title: 'T', artist: 'A',
      bpm: 100, key: 'C', tuning: 'Standard',
      full_mix: '', backing: '', stems_dir: '',
      preferred_rig: '', default_speed: 1.0, default_transpose: 0,
      last_practiced: '2026-01-01', mastery: 1,
    };
    expect(isAlreadyFlat(flat)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Unit: diffFrontmatter
// ---------------------------------------------------------------------------

describe('diffFrontmatter', () => {
  it('shows removed nested keys and added flat keys', () => {
    const flat = flattenSongFrontmatter(NESTED_FRONTMATTER as Record<string, unknown>);
    const diff = diffFrontmatter(
      NESTED_FRONTMATTER as Record<string, unknown>,
      flat as unknown as Record<string, unknown>,
    );
    expect(diff).toContain('- meta:');
    expect(diff).toContain('+ bpm:');
  });

  it('returns empty string when data is identical', () => {
    const diff = diffFrontmatter({ a: 1 }, { a: 1 });
    expect(diff).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Integration: VaultManager.migrateSong (single file)
// ---------------------------------------------------------------------------

describe('VaultManager.migrateSong', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-test-'));
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('dry-run: produces diff, does NOT write file', async () => {
    const songPath = path.join(tmpDir, 'Neon.md');
    await fs.writeFile(songPath, NESTED_SONG_MD);
    const originalContent = await fs.readFile(songPath, 'utf-8');

    const vault = new VaultManager(tmpDir);
    const result = await vault.migrateSong(songPath, true);

    expect(result.skipped).toBe(false);
    expect(result.diff.length).toBeGreaterThan(0);
    // File must be unchanged
    expect(await fs.readFile(songPath, 'utf-8')).toBe(originalContent);
  });

  it('rewrite: converts nested → flat and writes file', async () => {
    const songPath = path.join(tmpDir, 'Neon.md');
    await fs.writeFile(songPath, NESTED_SONG_MD);

    const vault = new VaultManager(tmpDir);
    const result = await vault.migrateSong(songPath, false);

    expect(result.skipped).toBe(false);

    const newContent = await fs.readFile(songPath, 'utf-8');
    const { data } = matter(newContent);

    // All flat keys present
    expect(data.bpm).toBe(102);
    expect(data.key).toBe('Eb Minor');
    expect(data.tuning).toBe('Standard');
    expect(data.full_mix).toBe('/audio/neon.mp3');
    expect(data.backing).toBe('/audio/neon_backing.mp3');
    expect(data.stems_dir).toBe('/audio/neon_stems');
    expect(data.preferred_rig).toBe('Fuzz');
    expect(data.default_speed).toBe(0.85);
    expect(data.default_transpose).toBe(-1);
    expect(data.last_practiced).toBe('2026-02-20');
    expect(data.mastery).toBe(3);

    // Nested groups removed
    expect(data.meta).toBeUndefined();
    expect(data.files).toBeUndefined();
    expect(data.defaults).toBeUndefined();
    expect(data.state).toBeUndefined();
  });

  it('skips file that is already flat', async () => {
    const songPath = path.join(tmpDir, 'Flat.md');
    await fs.writeFile(songPath, FLAT_SONG_MD);

    const vault = new VaultManager(tmpDir);
    const result = await vault.migrateSong(songPath, false);

    expect(result.skipped).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Integration: VaultManager.migrateSongs (whole vault)
// ---------------------------------------------------------------------------

describe('VaultManager.migrateSongs', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-vault-'));
    await fs.ensureDir(path.join(tmpDir, 'Songs'));
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('rewrites all nested songs and creates backup copies', async () => {
    await fs.writeFile(path.join(tmpDir, 'Songs', 'Neon.md'), NESTED_SONG_MD);
    await fs.writeFile(path.join(tmpDir, 'Songs', 'Another.md'), NESTED_SONG_MD);

    const vault = new VaultManager(tmpDir);
    const failures = await vault.migrateSongs(false);

    expect(failures).toBe(0);

    // Both files rewritten
    for (const file of ['Neon.md', 'Another.md']) {
      const { data } = matter(
        await fs.readFile(path.join(tmpDir, 'Songs', file), 'utf-8'),
      );
      expect(data.bpm).toBe(102);
      expect(data.meta).toBeUndefined();
    }

    // Backup directory created
    const today = new Date().toISOString().split('T')[0];
    const backupDir = path.join(tmpDir, '.riffraft/backups', today);
    expect(await fs.pathExists(backupDir)).toBe(true);
    expect(await fs.pathExists(path.join(backupDir, 'Neon.md'))).toBe(true);
  });

  it('dry-run: no files changed, no backup created', async () => {
    const songPath = path.join(tmpDir, 'Songs', 'Neon.md');
    await fs.writeFile(songPath, NESTED_SONG_MD);
    const originalContent = await fs.readFile(songPath, 'utf-8');

    const vault = new VaultManager(tmpDir);
    await vault.migrateSongs(true);

    expect(await fs.readFile(songPath, 'utf-8')).toBe(originalContent);

    const today = new Date().toISOString().split('T')[0];
    const backupDir = path.join(tmpDir, '.riffraft/backups', today);
    expect(await fs.pathExists(backupDir)).toBe(false);
  });

  it('returns 0 when all songs succeed', async () => {
    await fs.writeFile(path.join(tmpDir, 'Songs', 'Song1.md'), NESTED_SONG_MD);

    const vault = new VaultManager(tmpDir);
    const failures = await vault.migrateSongs(false);
    expect(failures).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Regression: flat keys accessible after migration (simulates playback/audio)
// ---------------------------------------------------------------------------

describe('Post-migration flat key access (playback + audio regression)', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-regression-'));
    await fs.ensureDir(path.join(tmpDir, 'Songs'));
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('backing and full_mix paths accessible as top-level keys after migration', async () => {
    const songPath = path.join(tmpDir, 'Songs', 'Neon.md');
    await fs.writeFile(songPath, NESTED_SONG_MD);

    const vault = new VaultManager(tmpDir);
    await vault.migrateSong(songPath, false);

    const data = await vault.getSongFrontmatter(songPath);
    // These are the keys playback/audio modules would read
    expect(data.backing).toBe('/audio/neon_backing.mp3');
    expect(data.full_mix).toBe('/audio/neon.mp3');
    expect(data.stems_dir).toBe('/audio/neon_stems');
  });

  it('updateSongFrontmatter writes flat keys correctly', async () => {
    const songPath = path.join(tmpDir, 'Songs', 'Neon.md');
    // Start from an already-flat note
    await fs.writeFile(songPath, FLAT_SONG_MD);

    const vault = new VaultManager(tmpDir);
    await vault.updateSongFrontmatter(songPath, {
      backing: '/new/backing.mp3',
      bpm: 110,
    });

    const data = await vault.getSongFrontmatter(songPath);
    expect(data.backing).toBe('/new/backing.mp3');
    expect(data.bpm).toBe(110);
    // Other flat keys preserved
    expect(data.full_mix).toBe('/audio/neon.mp3');
  });
});

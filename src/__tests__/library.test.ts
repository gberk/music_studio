import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import os from 'os';
import path from 'path';
import fs from 'fs-extra';
import matter from 'gray-matter';
import { listLibrarySongs, loadLibrarySong, touchLastPracticed, classifyStemModel } from '../lib/library.js';

let vault: string;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-lib-'));
  await fs.ensureDir(path.join(vault, 'Songs'));
});

afterEach(async () => {
  await fs.remove(vault);
});

async function writeSong(fileName: string, data: Record<string, unknown>): Promise<string> {
  const p = path.join(vault, 'Songs', fileName);
  await fs.writeFile(p, matter.stringify('# song', data));
  return p;
}

describe('loadLibrarySong', () => {
  it('reads a flat-schema song with no audio as not practicable', async () => {
    const p = await writeSong('Neon.md', { type: 'song', title: 'Neon', artist: 'John Mayer' });
    const song = await loadLibrarySong(vault, p);
    expect(song).not.toBeNull();
    expect(song!.audioReady).toBe('none');
    expect(song!.stemModel).toBe('none');
  });

  it('resolves audio readiness from files on disk (backing preferred)', async () => {
    const audioDir = path.join(vault, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(audioDir);
    await fs.writeFile(path.join(audioDir, 'backing.mp3'), 'x');
    await fs.writeFile(path.join(audioDir, 'raw.mp3'), 'x');
    const p = await writeSong('Neon.md', {
      type: 'song',
      title: 'Neon',
      backing: 'Assets/Audio/Neon/backing.mp3',
      full_mix: 'Assets/Audio/Neon/raw.mp3',
    });
    const song = await loadLibrarySong(vault, p);
    expect(song!.audioReady).toBe('backing');
    expect(song!.backingPath).toBe(path.join(audioDir, 'backing.mp3'));
  });

  it('marks audio missing when frontmatter points at a nonexistent file', async () => {
    const p = await writeSong('Ghost.md', {
      type: 'song',
      title: 'Ghost',
      backing: 'Assets/Audio/Ghost/backing.mp3',
    });
    const song = await loadLibrarySong(vault, p);
    expect(song!.audioReady).toBe('none');
  });

  it('detects stems and transcription in the stems dir', async () => {
    const audioDir = path.join(vault, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(audioDir);
    for (const stem of ['drums', 'bass', 'vocals', 'other', 'guitar', 'piano']) {
      await fs.writeFile(path.join(audioDir, `${stem}.wav`), 'x');
    }
    await fs.writeFile(path.join(audioDir, 'notes.json'), '{"notes":[],"duration":1}');
    const p = await writeSong('Neon.md', {
      type: 'song',
      title: 'Neon',
      stems_dir: 'Assets/Audio/Neon/',
    });
    const song = await loadLibrarySong(vault, p);
    expect(song!.stemModel).toBe('6-stem');
    expect(song!.stems).toContain('guitar');
    expect(song!.notesPath).toBe(path.join(audioDir, 'notes.json'));
  });

  it('normalizes the nested legacy schema (meta/defaults/state)', async () => {
    const p = await writeSong('Old.md', {
      type: 'song',
      title: 'Old',
      artist: 'Legacy',
      meta: { bpm: 123, key: 'G Major', tuning: '' },
      defaults: { preferred_rig: 'Clean', speed: 0.9, transpose: -2 },
      state: { last_practiced: '2026-03-22T00:00:00.000Z', mastery: 3 },
    });
    const song = await loadLibrarySong(vault, p);
    expect(song!.bpm).toBe(123);
    expect(song!.key).toBe('G Major');
    expect(song!.preferredRig).toBe('Clean');
    expect(song!.defaultSpeed).toBe(0.9);
    expect(song!.defaultTranspose).toBe(-2);
    expect(song!.mastery).toBe(3);
    expect(song!.lastPracticed).toBe('2026-03-22');
  });
});

describe('listLibrarySongs', () => {
  it('lists songs sorted by title and skips non-song notes', async () => {
    await writeSong('B.md', { type: 'song', title: 'Bravo' });
    await writeSong('A.md', { type: 'song', title: 'Alpha' });
    await writeSong('X.md', { type: 'rig', title: 'Not a song' });
    const songs = await listLibrarySongs(vault);
    expect(songs.map((s) => s.title)).toEqual(['Alpha', 'Bravo']);
  });

  it('returns empty for a vault without a Songs dir', async () => {
    const empty = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-empty-'));
    expect(await listLibrarySongs(empty)).toEqual([]);
    await fs.remove(empty);
  });
});

describe('touchLastPracticed', () => {
  it('updates flat schema in place', async () => {
    const p = await writeSong('Neon.md', { type: 'song', title: 'Neon', last_practiced: '' });
    await touchLastPracticed(p, '2026-07-14');
    const { data } = matter(await fs.readFile(p, 'utf-8'));
    expect(data.last_practiced).toBe('2026-07-14');
  });

  it('updates nested legacy schema under state', async () => {
    const p = await writeSong('Old.md', {
      type: 'song',
      title: 'Old',
      state: { last_practiced: '2020-01-01', mastery: 2 },
    });
    await touchLastPracticed(p, '2026-07-14');
    const { data } = matter(await fs.readFile(p, 'utf-8'));
    expect((data.state as Record<string, unknown>).last_practiced).toBe('2026-07-14');
    expect((data.state as Record<string, unknown>).mastery).toBe(2);
  });
});

describe('classifyStemModel', () => {
  it('classifies by stem count', () => {
    expect(classifyStemModel([])).toBe('none');
    expect(classifyStemModel(['drums', 'bass', 'vocals', 'other'])).toBe('4-stem');
    expect(classifyStemModel(['drums', 'bass', 'vocals', 'other', 'guitar', 'piano'])).toBe('6-stem');
  });
});

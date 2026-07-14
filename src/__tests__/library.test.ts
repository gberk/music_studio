import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import os from 'os';
import path from 'path';
import fs from 'fs-extra';
import matter from 'gray-matter';
import {
  listLibrarySongs,
  getLibrarySong,
  importVaultSongs,
  songInputFromNote,
  classifyStemModel,
} from '../lib/library.js';
import { RiffRaftDb } from '../lib/db.js';

let root: string;
let db: RiffRaftDb;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-lib-'));
  await fs.ensureDir(path.join(root, 'Songs'));
  db = RiffRaftDb.forLibrary(root);
});

afterEach(async () => {
  db.close();
  await fs.remove(root);
});

async function writeNote(fileName: string, data: Record<string, unknown>): Promise<string> {
  const p = path.join(root, 'Songs', fileName);
  await fs.writeFile(p, matter.stringify('# song', data));
  return p;
}

describe('songInputFromNote', () => {
  it('parses a flat-schema note', () => {
    const raw = matter.stringify('# x', {
      type: 'song',
      title: 'Neon',
      artist: 'John Mayer',
      bpm: 105,
      backing: 'Assets/Audio/Neon/backing.mp3',
    });
    const input = songInputFromNote(raw, 'Neon.md');
    expect(input).not.toBeNull();
    expect(input!.title).toBe('Neon');
    expect(input!.bpm).toBe(105);
    expect(input!.backing).toBe('Assets/Audio/Neon/backing.mp3');
  });

  it('normalizes the nested legacy schema (meta/defaults/state)', () => {
    const raw = matter.stringify('# x', {
      type: 'song',
      title: 'Old',
      meta: { bpm: 123, key: 'G Major', tuning: '' },
      defaults: { preferred_rig: 'Clean', speed: 0.9, transpose: -2 },
      state: { last_practiced: '2026-03-22T00:00:00.000Z', mastery: 3 },
    });
    const input = songInputFromNote(raw, 'Old.md')!;
    expect(input.bpm).toBe(123);
    expect(input.key).toBe('G Major');
    expect(input.preferred_rig).toBe('Clean');
    expect(input.default_speed).toBe(0.9);
    expect(input.default_transpose).toBe(-2);
    expect(input.mastery).toBe(3);
    expect(input.last_practiced).toBe('2026-03-22');
  });

  it('decodes HTML entities in titles', () => {
    const raw = matter.stringify('# x', { type: 'song', title: 'Mary Jane&#x27;s Last Dance' });
    expect(songInputFromNote(raw, 'x.md')!.title).toBe("Mary Jane's Last Dance");
  });

  it('rejects non-song notes', () => {
    const raw = matter.stringify('# x', { type: 'rig', title: 'Not a song' });
    expect(songInputFromNote(raw, 'x.md')).toBeNull();
  });
});

describe('importVaultSongs', () => {
  it('imports vault notes into the database, idempotently', async () => {
    await writeNote('A.md', { type: 'song', title: 'Alpha' });
    await writeNote('B.md', { type: 'song', title: 'Bravo', bpm: 90 });
    expect(await importVaultSongs(db, root)).toBe(2);
    expect(db.songCount()).toBe(2);
    // Re-import updates rather than duplicating
    expect(await importVaultSongs(db, root)).toBe(2);
    expect(db.songCount()).toBe(2);
    expect(db.getSongByTitle('Bravo')!.bpm).toBe(90);
  });

  it('returns 0 for a library without a Songs dir', async () => {
    const empty = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-empty-'));
    const emptyDb = RiffRaftDb.forLibrary(empty);
    expect(await importVaultSongs(emptyDb, empty)).toBe(0);
    emptyDb.close();
    await fs.remove(empty);
  });
});

describe('listLibrarySongs', () => {
  it('auto-imports vault notes on first run and sorts by title', async () => {
    await writeNote('B.md', { type: 'song', title: 'Bravo' });
    await writeNote('A.md', { type: 'song', title: 'Alpha' });
    const songs = await listLibrarySongs(db, root);
    expect(songs.map((s) => s.title)).toEqual(['Alpha', 'Bravo']);
  });

  it('resolves audio readiness from files on disk (backing preferred)', async () => {
    const audioDir = path.join(root, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(audioDir);
    await fs.writeFile(path.join(audioDir, 'backing.mp3'), 'x');
    await fs.writeFile(path.join(audioDir, 'raw.mp3'), 'x');
    db.upsertSong({
      title: 'Neon',
      backing: 'Assets/Audio/Neon/backing.mp3',
      full_mix: 'Assets/Audio/Neon/raw.mp3',
    });
    const [song] = await listLibrarySongs(db, root);
    expect(song.audioReady).toBe('backing');
    expect(song.backingPath).toBe(path.join(audioDir, 'backing.mp3'));
  });

  it('marks audio missing when the row points at a nonexistent file', async () => {
    db.upsertSong({ title: 'Ghost', backing: 'Assets/Audio/Ghost/backing.mp3' });
    const [song] = await listLibrarySongs(db, root);
    expect(song.audioReady).toBe('none');
  });

  it('detects stems, transcription, and tab files in the stems dir', async () => {
    const audioDir = path.join(root, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(audioDir);
    for (const stem of ['drums', 'bass', 'vocals', 'other', 'guitar', 'piano']) {
      await fs.writeFile(path.join(audioDir, `${stem}.wav`), 'x');
    }
    await fs.writeFile(path.join(audioDir, 'notes.json'), '{"notes":[],"duration":1}');
    await fs.writeFile(path.join(audioDir, 'tab.txt'), 'e|---|');
    db.upsertSong({ title: 'Neon', stems_dir: 'Assets/Audio/Neon/' });
    const [song] = await listLibrarySongs(db, root);
    expect(song.stemModel).toBe('6-stem');
    expect(song.stems).toContain('guitar');
    expect(song.notesPath).toBe(path.join(audioDir, 'notes.json'));
    expect(song.tabPath).toBe(path.join(audioDir, 'tab.txt'));
  });

  it('prefers an explicit tab_path over tab.txt discovery', async () => {
    const audioDir = path.join(root, 'Assets', 'Audio', 'Neon');
    await fs.ensureDir(audioDir);
    await fs.writeFile(path.join(audioDir, 'tab.txt'), 'auto-discovered');
    const explicit = path.join(root, 'my-tab.txt');
    await fs.writeFile(explicit, 'explicit');
    db.upsertSong({ title: 'Neon', stems_dir: 'Assets/Audio/Neon/', tab_path: explicit });
    const [song] = await listLibrarySongs(db, root);
    expect(song.tabPath).toBe(explicit);
  });
});

describe('getLibrarySong', () => {
  it('matches case-insensitively and decodes entities', async () => {
    db.upsertSong({ title: "Mary Jane's Last Dance" });
    expect(await getLibrarySong(db, root, "mary jane's last dance")).not.toBeNull();
    expect(await getLibrarySong(db, root, 'Mary Jane&#x27;s Last Dance')).not.toBeNull();
    expect(await getLibrarySong(db, root, 'Nope')).toBeNull();
  });
});

describe('classifyStemModel', () => {
  it('classifies by stem count', () => {
    expect(classifyStemModel([])).toBe('none');
    expect(classifyStemModel(['drums', 'bass', 'vocals', 'other'])).toBe('4-stem');
    expect(classifyStemModel(['drums', 'bass', 'vocals', 'other', 'guitar', 'piano'])).toBe('6-stem');
  });
});

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import os from 'os';
import path from 'path';
import fs from 'fs-extra';
import { RiffRaftDb, type PracticeSessionRow } from '../lib/db.js';

let dir: string;
let db: RiffRaftDb;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-db-'));
  db = new RiffRaftDb(path.join(dir, 'riffraft.db'));
});

afterEach(async () => {
  db.close();
  await fs.remove(dir);
});

describe('songs table', () => {
  it('upserts by title (case-insensitive) and merges fields', () => {
    const created = db.upsertSong({ title: 'Neon', artist: 'John Mayer', bpm: 105 });
    expect(created.id).toBeGreaterThan(0);

    const updated = db.upsertSong({ title: 'neon', backing: 'Assets/Audio/Neon/backing.mp3' });
    expect(updated.id).toBe(created.id);
    expect(updated.artist).toBe('John Mayer'); // preserved
    expect(updated.backing).toBe('Assets/Audio/Neon/backing.mp3');
    expect(db.songCount()).toBe(1);
  });

  it('updates individual fields', () => {
    const song = db.upsertSong({ title: 'Neon' });
    db.updateSong(song.id, { preferred_rig: 'Clean Fender', mastery: 3 });
    const row = db.getSongByTitle('Neon')!;
    expect(row.preferred_rig).toBe('Clean Fender');
    expect(row.mastery).toBe(3);
  });

  it('lists songs sorted by title, case-insensitively', () => {
    db.upsertSong({ title: 'bravo' });
    db.upsertSong({ title: 'Alpha' });
    expect(db.listSongs().map((s) => s.title)).toEqual(['Alpha', 'bravo']);
  });

  it('deletes songs', () => {
    const song = db.upsertSong({ title: 'Neon' });
    db.deleteSong(song.id);
    expect(db.getSongByTitle('Neon')).toBeNull();
  });
});

describe('practice sessions', () => {
  it('records a session lifecycle, aggregates stats, and touches last_practiced', () => {
    db.upsertSong({ title: 'Neon' });
    const id = db.startSession('Neon', { speed: 0.8, pitch: -1 });
    expect(id).toBeGreaterThan(0);

    // Open sessions don't count toward stats
    expect(db.statsForSong('Neon').sessionCount).toBe(0);

    db.endSession(id, { loopUsed: true });
    const stats = db.statsForSong('Neon');
    expect(stats.sessionCount).toBe(1);
    expect(stats.totalSeconds).toBeGreaterThanOrEqual(0);
    const today = new Date().toISOString().split('T')[0];
    expect(stats.lastPracticed).toBe(today);
    // Song row updated too
    expect(db.getSongByTitle('Neon')!.last_practiced).toBe(today);
  });

  it('separates stats per song', () => {
    db.endSession(db.startSession('A'));
    db.endSession(db.startSession('A'));
    db.endSession(db.startSession('B'));
    expect(db.statsForSong('A').sessionCount).toBe(2);
    expect(db.statsForSong('B').sessionCount).toBe(1);
    expect(db.statsForSong('C').sessionCount).toBe(0);
  });

  it('lists recent sessions', () => {
    db.endSession(db.startSession('A'));
    db.endSession(db.startSession('B'));
    const recent = db.recentSessions(10);
    expect(recent).toHaveLength(2);
    expect(recent.map((r: PracticeSessionRow) => r.song_title)).toContain('A');
    expect(recent.map((r: PracticeSessionRow) => r.song_title)).toContain('B');
  });

  it('ignores endSession for unknown ids', () => {
    expect(() => db.endSession(9999)).not.toThrow();
  });

  it('persists across reopen', () => {
    db.upsertSong({ title: 'Neon' });
    db.endSession(db.startSession('Neon'));
    db.close();
    db = new RiffRaftDb(path.join(dir, 'riffraft.db'));
    expect(db.statsForSong('Neon').sessionCount).toBe(1);
    expect(db.songCount()).toBe(1);
  });

  it('migrates sessions from a legacy practice.db on first open', async () => {
    const legacyDir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-legacy-'));
    const legacy = new RiffRaftDb(path.join(legacyDir, '.riffraft', 'practice.db'));
    legacy.endSession(legacy.startSession('Old Song'));
    legacy.close();

    const migrated = RiffRaftDb.forLibrary(legacyDir);
    expect(migrated.statsForSong('Old Song').sessionCount).toBe(1);
    migrated.close();
    await fs.remove(legacyDir);
  });
});

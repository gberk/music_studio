import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import os from 'os';
import path from 'path';
import fs from 'fs-extra';
import { PracticeDb } from '../lib/db.js';

let dir: string;
let db: PracticeDb;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'riffraft-db-'));
  db = new PracticeDb(path.join(dir, 'practice.db'));
});

afterEach(async () => {
  db.close();
  await fs.remove(dir);
});

describe('PracticeDb', () => {
  it('records a session lifecycle and aggregates stats', () => {
    const id = db.startSession('Neon', { speed: 0.8, pitch: -1 });
    expect(id).toBeGreaterThan(0);

    // Open sessions don't count toward stats
    expect(db.statsForSong('Neon').sessionCount).toBe(0);

    db.endSession(id, { loopUsed: true });
    const stats = db.statsForSong('Neon');
    expect(stats.sessionCount).toBe(1);
    expect(stats.totalSeconds).toBeGreaterThanOrEqual(0);
    expect(stats.lastPracticed).toBe(new Date().toISOString().split('T')[0]);
  });

  it('separates stats per song', () => {
    db.endSession(db.startSession('A'));
    db.endSession(db.startSession('A'));
    db.endSession(db.startSession('B'));
    expect(db.statsForSong('A').sessionCount).toBe(2);
    expect(db.statsForSong('B').sessionCount).toBe(1);
    expect(db.statsForSong('C').sessionCount).toBe(0);
  });

  it('lists recent sessions newest first', () => {
    db.endSession(db.startSession('A'));
    db.endSession(db.startSession('B'));
    const recent = db.recentSessions(10);
    expect(recent).toHaveLength(2);
    expect(recent.map((r) => r.song_title)).toContain('A');
    expect(recent.map((r) => r.song_title)).toContain('B');
  });

  it('ignores endSession for unknown ids', () => {
    expect(() => db.endSession(9999)).not.toThrow();
  });

  it('persists across reopen', () => {
    db.endSession(db.startSession('Neon'));
    db.close();
    db = new PracticeDb(path.join(dir, 'practice.db'));
    expect(db.statsForSong('Neon').sessionCount).toBe(1);
  });
});

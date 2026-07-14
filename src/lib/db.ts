import path from 'path';
import fs from 'fs-extra';
import { DatabaseSync } from 'node:sqlite';

export interface SongStats {
  sessionCount: number;
  totalSeconds: number;
  lastPracticed: string | null;
}

export interface PracticeSessionRow {
  id: number;
  song_title: string;
  started_at: string;
  ended_at: string | null;
  duration_s: number | null;
  speed_start: number | null;
  pitch_start: number | null;
  loop_used: number;
}

/**
 * SQLite-backed practice log stored inside the vault at .riffraft/practice.db.
 * Uses the node:sqlite built-in (Node >= 22.5), so no native dependencies.
 */
export class PracticeDb {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    fs.ensureDirSync(path.dirname(dbPath));
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS practice_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        song_title TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        duration_s INTEGER,
        speed_start REAL,
        pitch_start INTEGER,
        loop_used INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_song ON practice_sessions(song_title);
    `);
  }

  static forVault(vaultPath: string): PracticeDb {
    return new PracticeDb(path.join(vaultPath, '.riffraft', 'practice.db'));
  }

  /** Record the start of a practice session; returns the session id. */
  startSession(songTitle: string, opts: { speed?: number; pitch?: number } = {}): number {
    const stmt = this.db.prepare(
      `INSERT INTO practice_sessions (song_title, started_at, speed_start, pitch_start)
       VALUES (?, ?, ?, ?)`,
    );
    const result = stmt.run(
      songTitle,
      new Date().toISOString(),
      opts.speed ?? null,
      opts.pitch ?? null,
    );
    return Number(result.lastInsertRowid);
  }

  /** Close out a session, computing duration from started_at. */
  endSession(sessionId: number, opts: { loopUsed?: boolean } = {}): void {
    const row = this.db
      .prepare(`SELECT started_at FROM practice_sessions WHERE id = ?`)
      .get(sessionId) as { started_at: string } | undefined;
    if (!row) return;
    const endedAt = new Date();
    const durationS = Math.max(
      0,
      Math.round((endedAt.getTime() - new Date(row.started_at).getTime()) / 1000),
    );
    this.db
      .prepare(
        `UPDATE practice_sessions SET ended_at = ?, duration_s = ?, loop_used = ? WHERE id = ?`,
      )
      .run(endedAt.toISOString(), durationS, opts.loopUsed ? 1 : 0, sessionId);
  }

  statsForSong(songTitle: string): SongStats {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(duration_s), 0) AS total, MAX(started_at) AS last
         FROM practice_sessions WHERE song_title = ? AND ended_at IS NOT NULL`,
      )
      .get(songTitle) as { n: number; total: number; last: string | null };
    return {
      sessionCount: row.n,
      totalSeconds: row.total,
      lastPracticed: row.last ? row.last.split('T')[0] : null,
    };
  }

  recentSessions(limit = 20): PracticeSessionRow[] {
    return this.db
      .prepare(
        `SELECT * FROM practice_sessions ORDER BY started_at DESC LIMIT ?`,
      )
      .all(limit) as unknown as PracticeSessionRow[];
  }

  close(): void {
    this.db.close();
  }
}

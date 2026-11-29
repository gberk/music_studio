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

export interface SongRow {
  id: number;
  title: string;
  artist: string;
  bpm: number;
  key: string;
  tuning: string;
  link: string;
  /** Paths relative to the library root (or absolute) */
  full_mix: string;
  backing: string;
  stems_dir: string;
  tab_path: string;
  preferred_rig: string;
  default_speed: number;
  default_transpose: number;
  mastery: number;
  last_practiced: string;
}

export type SongInput = Partial<Omit<SongRow, 'id'>> & { title: string };

/**
 * RiffRaft's SQLite database — the source of truth for songs and practice
 * sessions. Lives at <libraryRoot>/.riffraft/riffraft.db. Audio files stay on
 * disk under the library root; rows reference them by relative path.
 *
 * Uses the node:sqlite built-in (Node >= 22.5), so no native dependencies.
 */
export class RiffRaftDb {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    fs.ensureDirSync(path.dirname(dbPath));
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS songs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL UNIQUE COLLATE NOCASE,
        artist TEXT NOT NULL DEFAULT '',
        bpm REAL NOT NULL DEFAULT 0,
        key TEXT NOT NULL DEFAULT '',
        tuning TEXT NOT NULL DEFAULT '',
        link TEXT NOT NULL DEFAULT '',
        full_mix TEXT NOT NULL DEFAULT '',
        backing TEXT NOT NULL DEFAULT '',
        stems_dir TEXT NOT NULL DEFAULT '',
        tab_path TEXT NOT NULL DEFAULT '',
        preferred_rig TEXT NOT NULL DEFAULT '',
        default_speed REAL NOT NULL DEFAULT 1.0,
        default_transpose INTEGER NOT NULL DEFAULT 0,
        mastery INTEGER NOT NULL DEFAULT 1,
        last_practiced TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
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

  /**
   * Open the library database at <root>/.riffraft/riffraft.db.
   * Migrates sessions from the older practice.db file if present.
   */
  static forLibrary(rootPath: string): RiffRaftDb {
    const dir = path.join(rootPath, '.riffraft');
    const dbPath = path.join(dir, 'riffraft.db');
    const legacyPath = path.join(dir, 'practice.db');
    if (!fs.pathExistsSync(dbPath) && fs.pathExistsSync(legacyPath)) {
      fs.copySync(legacyPath, dbPath);
    }
    return new RiffRaftDb(dbPath);
  }

  // ── Songs ────────────────────────────────────────────────────────────────

  /** Insert or update a song by title (case-insensitive). Returns the row. */
  upsertSong(input: SongInput): SongRow {
    const existing = this.getSongByTitle(input.title);
    const now = new Date().toISOString();
    if (existing) {
      const merged = { ...existing, ...stripUndefined(input) };
      this.db
        .prepare(
          `UPDATE songs SET title=?, artist=?, bpm=?, key=?, tuning=?, link=?, full_mix=?,
           backing=?, stems_dir=?, tab_path=?, preferred_rig=?, default_speed=?,
           default_transpose=?, mastery=?, last_practiced=?, updated_at=? WHERE id=?`,
        )
        .run(
          merged.title, merged.artist, merged.bpm, merged.key, merged.tuning, merged.link,
          merged.full_mix, merged.backing, merged.stems_dir, merged.tab_path,
          merged.preferred_rig, merged.default_speed, merged.default_transpose,
          merged.mastery, merged.last_practiced, now, existing.id,
        );
      return this.getSongByTitle(input.title)!;
    }
    this.db
      .prepare(
        `INSERT INTO songs (title, artist, bpm, key, tuning, link, full_mix, backing,
         stems_dir, tab_path, preferred_rig, default_speed, default_transpose, mastery,
         last_practiced, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.title, input.artist ?? '', input.bpm ?? 0, input.key ?? '', input.tuning ?? '',
        input.link ?? '', input.full_mix ?? '', input.backing ?? '', input.stems_dir ?? '',
        input.tab_path ?? '', input.preferred_rig ?? '', input.default_speed ?? 1.0,
        input.default_transpose ?? 0, input.mastery ?? 1, input.last_practiced ?? '', now, now,
      );
    return this.getSongByTitle(input.title)!;
  }

  getSongByTitle(title: string): SongRow | null {
    const row = this.db
      .prepare(`SELECT * FROM songs WHERE title = ? COLLATE NOCASE`)
      .get(title) as SongRow | undefined;
    return row ?? null;
  }

  listSongs(): SongRow[] {
    return this.db
      .prepare(`SELECT * FROM songs ORDER BY title COLLATE NOCASE`)
      .all() as unknown as SongRow[];
  }

  /** Update specific fields of a song by id. */
  updateSong(id: number, fields: Partial<Omit<SongRow, 'id' | 'title'>>): void {
    const entries = Object.entries(stripUndefined(fields));
    if (entries.length === 0) return;
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    const values = entries.map(([, v]) => v as string | number);
    this.db
      .prepare(`UPDATE songs SET ${sets}, updated_at = ? WHERE id = ?`)
      .run(...values, new Date().toISOString(), id);
  }

  deleteSong(id: number): void {
    this.db.prepare(`DELETE FROM songs WHERE id = ?`).run(id);
  }

  songCount(): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS n FROM songs`).get() as { n: number };
    return row.n;
  }

  // ── Practice sessions ────────────────────────────────────────────────────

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

  /** Close out a session, computing duration and touching the song's last_practiced. */
  endSession(sessionId: number, opts: { loopUsed?: boolean } = {}): void {
    const row = this.db
      .prepare(`SELECT started_at, song_title FROM practice_sessions WHERE id = ?`)
      .get(sessionId) as { started_at: string; song_title: string } | undefined;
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

    const song = this.getSongByTitle(row.song_title);
    if (song) {
      this.updateSong(song.id, { last_practiced: endedAt.toISOString().split('T')[0] });
    }
  }

  statsForSong(songTitle: string): SongStats {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(duration_s), 0) AS total, MAX(started_at) AS last
         FROM practice_sessions WHERE song_title = ? COLLATE NOCASE AND ended_at IS NOT NULL`,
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

/** Back-compat alias — earlier code called this PracticeDb. */
export const PracticeDb = RiffRaftDb;

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import { flattenSongFrontmatter, decodeEntities } from './vault.js';
import type { RiffRaftDb, SongRow, SongInput } from './db.js';

export type AudioReadiness = 'backing' | 'full_mix' | 'none';
export type StemModel = 'none' | '4-stem' | '6-stem';

/** A song row joined with on-disk readiness checks, ready for the UI. */
export interface LibrarySong {
  id: number;
  title: string;
  artist: string;
  bpm: number;
  key: string;
  tuning: string;
  mastery: number;
  /** ISO date string or '' */
  lastPracticed: string;
  preferredRig: string;
  defaultSpeed: number;
  defaultTranspose: number;
  /** Absolute audio paths, only set when the file exists on disk */
  backingPath: string | null;
  fullMixPath: string | null;
  stemsDir: string | null;
  /** Stem names found on disk (drums, bass, vocals, other, guitar, piano) */
  stems: string[];
  stemModel: StemModel;
  audioReady: AudioReadiness;
  /** Absolute path to transcription notes JSON, when present */
  notesPath: string | null;
  /** Absolute path to a real (human) tab file, when present */
  tabPath: string | null;
}

const STEM_NAMES = ['drums', 'bass', 'vocals', 'other', 'guitar', 'piano'];
const STEM_EXTENSIONS = ['.wav', '.mp3', '.flac'];

function resolveLibraryPath(rootPath: string, p: string | undefined): string | null {
  if (!p || typeof p !== 'string' || p.trim() === '') return null;
  return path.isAbsolute(p) ? p : path.join(rootPath, p);
}

async function existingPath(p: string | null): Promise<string | null> {
  if (!p) return null;
  return (await fs.pathExists(p)) ? p : null;
}

/** Scan a stems directory for known stem files. */
export async function scanStems(stemsDir: string | null): Promise<string[]> {
  if (!stemsDir || !(await fs.pathExists(stemsDir))) return [];
  const files = await fs.readdir(stemsDir);
  const found: string[] = [];
  for (const name of STEM_NAMES) {
    if (STEM_EXTENSIONS.some((ext) => files.includes(`${name}${ext}`))) {
      found.push(name);
    }
  }
  return found;
}

export function classifyStemModel(stems: string[]): StemModel {
  if (stems.length >= 6) return '6-stem';
  if (stems.length >= 4) return '4-stem';
  return 'none';
}

/** Join a song row with on-disk readiness checks. */
export async function toLibrarySong(rootPath: string, row: SongRow): Promise<LibrarySong> {
  const backingPath = await existingPath(resolveLibraryPath(rootPath, row.backing));
  const fullMixPath = await existingPath(resolveLibraryPath(rootPath, row.full_mix));
  const stemsDir = await existingPath(resolveLibraryPath(rootPath, row.stems_dir));
  const stems = await scanStems(stemsDir);

  // Transcription output lives alongside the audio assets
  const audioDir = stemsDir ?? (backingPath ? path.dirname(backingPath) : fullMixPath ? path.dirname(fullMixPath) : null);
  const notesPath = audioDir ? await existingPath(path.join(audioDir, 'notes.json')) : null;

  // Real (human) tab: explicit tab_path wins, else tab.txt / tab.md next to the audio
  let tabPath = await existingPath(resolveLibraryPath(rootPath, row.tab_path));
  if (!tabPath && audioDir) {
    for (const name of ['tab.txt', 'tab.md']) {
      tabPath = await existingPath(path.join(audioDir, name));
      if (tabPath) break;
    }
  }

  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    bpm: row.bpm,
    key: row.key,
    tuning: row.tuning,
    mastery: row.mastery,
    lastPracticed: row.last_practiced ? row.last_practiced.split('T')[0] : '',
    preferredRig: row.preferred_rig,
    defaultSpeed: row.default_speed || 1.0,
    defaultTranspose: row.default_transpose || 0,
    backingPath,
    fullMixPath,
    stemsDir,
    stems,
    stemModel: classifyStemModel(stems),
    audioReady: backingPath ? 'backing' : fullMixPath ? 'full_mix' : 'none',
    notesPath,
    tabPath,
  };
}

/**
 * List all songs from the database, joined with on-disk readiness.
 * Auto-imports legacy vault song notes on first run (empty songs table).
 */
export async function listLibrarySongs(db: RiffRaftDb, rootPath: string): Promise<LibrarySong[]> {
  if (db.songCount() === 0) {
    await importVaultSongs(db, rootPath);
  }
  const rows = db.listSongs();
  const songs: LibrarySong[] = [];
  for (const row of rows) {
    songs.push(await toLibrarySong(rootPath, row));
  }
  return songs;
}

export async function getLibrarySong(
  db: RiffRaftDb,
  rootPath: string,
  title: string,
): Promise<LibrarySong | null> {
  const row = db.getSongByTitle(title) ?? db.getSongByTitle(decodeEntities(title));
  return row ? toLibrarySong(rootPath, row) : null;
}

// ─── Legacy vault import ──────────────────────────────────────────────────────

/** Parse a legacy Obsidian song note into a SongInput. */
export function songInputFromNote(raw: string, fileName: string): SongInput | null {
  const parsed = matter(raw);
  const data = parsed.data as Record<string, unknown>;
  if (data.type && data.type !== 'song') return null;

  const fm = flattenSongFrontmatter(data);
  const title = decodeEntities(fm.title || fileName.replace(/\.md$/, '').replace(/_/g, ' '));
  const lastPracticedRaw = fm.last_practiced as unknown;
  const lastPracticed =
    lastPracticedRaw instanceof Date
      ? lastPracticedRaw.toISOString().split('T')[0]
      : typeof lastPracticedRaw === 'string'
        ? lastPracticedRaw.split('T')[0]
        : '';

  return {
    title,
    artist: decodeEntities(fm.artist || ''),
    bpm: typeof fm.bpm === 'number' ? fm.bpm : 0,
    key: fm.key || '',
    tuning: fm.tuning || '',
    link: typeof fm.link === 'string' ? (fm.link as string) : '',
    full_mix: fm.full_mix || '',
    backing: fm.backing || '',
    stems_dir: fm.stems_dir || '',
    tab_path: typeof fm.tab === 'string' ? (fm.tab as string) : '',
    preferred_rig: fm.preferred_rig || '',
    default_speed: typeof fm.default_speed === 'number' ? fm.default_speed : 1.0,
    default_transpose: typeof fm.default_transpose === 'number' ? fm.default_transpose : 0,
    mastery: typeof fm.mastery === 'number' ? fm.mastery : 1,
    last_practiced: lastPracticed,
  };
}

/**
 * One-time migration: import songs from <root>/Songs/*.md into the database.
 * Existing rows (by title) are updated, so re-running is safe.
 * Returns the number of songs imported.
 */
export async function importVaultSongs(db: RiffRaftDb, rootPath: string): Promise<number> {
  const songsDir = path.join(rootPath, 'Songs');
  let files: string[];
  try {
    files = await fs.readdir(songsDir);
  } catch {
    return 0;
  }

  let imported = 0;
  for (const file of files) {
    if (!file.endsWith('.md')) continue;
    let raw: string;
    try {
      raw = await fs.readFile(path.join(songsDir, file), 'utf-8');
    } catch {
      continue;
    }
    const input = songInputFromNote(raw, file);
    if (!input) continue;
    db.upsertSong(input);
    imported++;
  }
  return imported;
}

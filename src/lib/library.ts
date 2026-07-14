import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import { flattenSongFrontmatter, decodeEntities } from './vault.js';

export type AudioReadiness = 'backing' | 'full_mix' | 'none';
export type StemModel = 'none' | '4-stem' | '6-stem';

export interface LibrarySong {
  /** Absolute path to the song note */
  path: string;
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
}

const STEM_NAMES = ['drums', 'bass', 'vocals', 'other', 'guitar', 'piano'];
const STEM_EXTENSIONS = ['.wav', '.mp3', '.flac'];

function resolveVaultPath(vaultPath: string, p: string | undefined): string | null {
  if (!p || typeof p !== 'string' || p.trim() === '') return null;
  return path.isAbsolute(p) ? p : path.join(vaultPath, p);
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

/** Load a single song note into a LibrarySong, checking disk for readiness. */
export async function loadLibrarySong(vaultPath: string, filePath: string): Promise<LibrarySong | null> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf-8');
  } catch {
    return null;
  }
  const parsed = matter(raw);
  const data = parsed.data as Record<string, unknown>;
  if (data.type && data.type !== 'song') return null;

  // Normalize nested (meta/defaults/state) or flat schema to flat
  const fm = flattenSongFrontmatter(data);
  const title = decodeEntities(fm.title || path.basename(filePath, '.md').replace(/_/g, ' '));

  const backingPath = await existingPath(resolveVaultPath(vaultPath, fm.backing));
  const fullMixPath = await existingPath(resolveVaultPath(vaultPath, fm.full_mix));
  const stemsDir = await existingPath(resolveVaultPath(vaultPath, fm.stems_dir));
  const stems = await scanStems(stemsDir);

  // Transcription output lives alongside the audio assets
  const audioDir = stemsDir ?? (backingPath ? path.dirname(backingPath) : fullMixPath ? path.dirname(fullMixPath) : null);
  const notesPath = audioDir ? await existingPath(path.join(audioDir, 'notes.json')) : null;

  const lastPracticedRaw = fm.last_practiced as unknown;
  const lastPracticed =
    lastPracticedRaw instanceof Date
      ? lastPracticedRaw.toISOString().split('T')[0]
      : typeof lastPracticedRaw === 'string'
        ? lastPracticedRaw.split('T')[0]
        : '';

  return {
    path: filePath,
    title,
    artist: fm.artist || '',
    bpm: typeof fm.bpm === 'number' ? fm.bpm : 0,
    key: fm.key || '',
    tuning: fm.tuning || '',
    mastery: typeof fm.mastery === 'number' ? fm.mastery : 1,
    lastPracticed,
    preferredRig: fm.preferred_rig || '',
    defaultSpeed: typeof fm.default_speed === 'number' ? fm.default_speed : 1.0,
    defaultTranspose: typeof fm.default_transpose === 'number' ? fm.default_transpose : 0,
    backingPath,
    fullMixPath,
    stemsDir,
    stems,
    stemModel: classifyStemModel(stems),
    audioReady: backingPath ? 'backing' : fullMixPath ? 'full_mix' : 'none',
    notesPath,
  };
}

/** List all songs in the vault, sorted by title. */
export async function listLibrarySongs(vaultPath: string): Promise<LibrarySong[]> {
  const songsDir = path.join(vaultPath, 'Songs');
  let files: string[];
  try {
    files = await fs.readdir(songsDir);
  } catch {
    return [];
  }

  const songs: LibrarySong[] = [];
  for (const file of files) {
    if (!file.endsWith('.md')) continue;
    const song = await loadLibrarySong(vaultPath, path.join(songsDir, file));
    if (song) songs.push(song);
  }
  songs.sort((a, b) => a.title.localeCompare(b.title));
  return songs;
}

/** Update a song note's last_practiced and mastery fields (flat schema aware). */
export async function touchLastPracticed(songPath: string, date: string): Promise<void> {
  const raw = await fs.readFile(songPath, 'utf-8');
  const parsed = matter(raw);
  const data = parsed.data as Record<string, unknown>;
  if (data.state && typeof data.state === 'object') {
    (data.state as Record<string, unknown>).last_practiced = date;
  } else {
    data.last_practiced = date;
  }
  await fs.writeFile(songPath, matter.stringify(parsed.content, data));
}

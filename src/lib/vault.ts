import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import Handlebars from 'handlebars';

export interface FlatSongFrontmatter {
  type: 'song';
  id: string;
  title: string;
  artist: string;
  bpm: number;
  key: string;
  tuning: string;
  full_mix: string;
  backing: string;
  stems_dir: string;
  preferred_rig: string;
  default_speed: number;
  default_transpose: number;
  last_practiced: string;
  mastery: number;
  [key: string]: unknown;
}

/** Decode HTML entities that yt-dlp-derived titles sometimes carry (&#x27;, &amp;, …). */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export interface MigrateResult {
  filePath: string;
  diff: string;
  skipped: boolean;
}

/** Convert a nested song frontmatter object to the flat schema. */
export function flattenSongFrontmatter(data: Record<string, unknown>): FlatSongFrontmatter {
  const meta = (data.meta ?? {}) as Record<string, unknown>;
  const files = (data.files ?? {}) as Record<string, unknown>;
  const defaults = (data.defaults ?? {}) as Record<string, unknown>;
  const state = (data.state ?? {}) as Record<string, unknown>;

  // Collect unknown top-level keys (preserve them)
  const knownNested = new Set(['meta', 'files', 'defaults', 'state']);
  const knownFlat = new Set([
    'type', 'id', 'title', 'artist', 'bpm', 'key', 'tuning',
    'full_mix', 'backing', 'stems_dir', 'preferred_rig',
    'default_speed', 'default_transpose', 'last_practiced', 'mastery',
  ]);
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (!knownNested.has(k) && !knownFlat.has(k)) {
      extra[k] = v;
    }
  }

  const flat: FlatSongFrontmatter = {
    type: (data.type as 'song') ?? 'song',
    id: (data.id as string) ?? '',
    title: (data.title as string) ?? '',
    artist: (data.artist as string) ?? '',
    bpm: (meta.bpm ?? data.bpm) as number ?? 0,
    key: (meta.key ?? data.key) as string ?? '',
    tuning: (meta.tuning ?? data.tuning) as string ?? '',
    full_mix: (files.full_mix ?? data.full_mix) as string ?? '',
    backing: (files.backing ?? data.backing) as string ?? '',
    stems_dir: (files.stems_dir ?? data.stems_dir) as string ?? '',
    preferred_rig: (defaults.preferred_rig ?? data.preferred_rig) as string ?? '',
    default_speed: (defaults.speed ?? data.default_speed) as number ?? 1.0,
    default_transpose: (defaults.transpose ?? data.default_transpose) as number ?? 0,
    last_practiced: (state.last_practiced ?? data.last_practiced) as string ?? '',
    mastery: (state.mastery ?? data.mastery) as number ?? 1,
    ...extra,
  };

  return flat;
}

/** Return true if the frontmatter is already in the flat schema (no nested objects). */
export function isAlreadyFlat(data: Record<string, unknown>): boolean {
  return !data.meta && !data.files && !data.defaults && !data.state;
}

/** Produce a human-readable diff string between old and new frontmatter. */
export function diffFrontmatter(
  oldData: Record<string, unknown>,
  newData: Record<string, unknown>,
): string {
  const lines: string[] = [];

  const display = (v: unknown) =>
    typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v);

  const allKeys = new Set([...Object.keys(oldData), ...Object.keys(newData)]);
  for (const key of allKeys) {
    const oldVal = JSON.stringify(oldData[key]);
    const newVal = JSON.stringify(newData[key]);
    if (oldVal !== newVal) {
      if (!(key in oldData)) {
        lines.push(`+ ${key}: ${display(newData[key])}`);
      } else if (!(key in newData)) {
        lines.push(`- ${key}: ${display(oldData[key])}`);
      } else {
        lines.push(`- ${key}: ${display(oldData[key])}`);
        lines.push(`+ ${key}: ${display(newData[key])}`);
      }
    }
  }

  return lines.join('\n');
}

export class VaultManager {
  private vaultPath: string;

  constructor(vaultPath: string) {
    this.vaultPath = vaultPath;
  }

  async initialize() {
    const dirs = [
      '.riffraft/templates',
      '.riffraft/backups',
      'Inbox',
      'Notes',
      'Songs',
      'Sessions',
      'Rigs',
      'Assets/Audio',
      'Assets/Visuals',
      'Assets/Recordings',
    ];

    for (const dir of dirs) {
      await fs.ensureDir(path.join(this.vaultPath, dir));
    }

    await this.ensureTemplates();
  }

  private async ensureTemplates() {
    const templateDir = path.join(this.vaultPath, '.riffraft/templates');

    const songTemplate = `---
type: song
id: "{{uuid}}"
title: "{{title}}"
artist: "{{artist}}"
bpm: {{bpm}}
key: "{{key}}"
tuning: "{{tuning}}"
full_mix: ""
backing: ""
stems_dir: ""
preferred_rig: ""
default_speed: 1.0
default_transpose: 0
last_practiced: {{date}}
mastery: 1
---

# {{title}}
`;

    const sessionTemplate = `---
type: session
date: {{date}}
status: active
snapshot:
  active_song: ""
  playback_pos: 0
  speed_percent: 100
  transpose_semitones: 0
  loop_points: []
  active_rig: ""
---

# Practice Log - {{date}}
`;

    const songTemplatePath = path.join(templateDir, 'song.md');
    if (!(await fs.pathExists(songTemplatePath))) {
      await fs.writeFile(songTemplatePath, songTemplate);
    }

    const sessionTemplatePath = path.join(templateDir, 'session.md');
    if (!(await fs.pathExists(sessionTemplatePath))) {
      await fs.writeFile(sessionTemplatePath, sessionTemplate);
    }
  }

  async createSong(data: Record<string, unknown>) {
    const templatePath = path.join(this.vaultPath, '.riffraft/templates/song.md');
    const templateContent = await fs.readFile(templatePath, 'utf-8');
    const template = Handlebars.compile(templateContent);
    const content = template({
      ...data,
      date: new Date().toISOString().split('T')[0],
      uuid: crypto.randomUUID(),
    });

    const fileName = `${(data.title as string).replace(/[^a-z0-9]/gi, '_')}.md`;
    const filePath = path.join(this.vaultPath, 'Songs', fileName);
    await fs.writeFile(filePath, content);
    return filePath;
  }

  async listSongs(): Promise<{ path: string; data: Record<string, unknown> }[]> {
    const songsDir = path.join(this.vaultPath, 'Songs');
    const files = await fs.readdir(songsDir);
    const songs = [];

    for (const file of files) {
      if (file.endsWith('.md')) {
        const filePath = path.join(songsDir, file);
        const data = await this.getSongFrontmatter(filePath);
        songs.push({ path: filePath, data });
      }
    }
    return songs;
  }

  async getSongPath(title: string): Promise<string | null> {
    const fileName = `${title.replace(/[^a-z0-9]/gi, '_')}.md`;
    const filePath = path.join(this.vaultPath, 'Songs', fileName);
    if (await fs.pathExists(filePath)) {
      return filePath;
    }
    return null;
  }

  async getSongFrontmatter(filePath: string): Promise<Record<string, unknown>> {
    const content = await fs.readFile(filePath, 'utf-8');
    const { data } = matter(content);
    return data;
  }

  async updateSongFrontmatter(filePath: string, updates: Record<string, unknown>) {
    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(content);
    const newData: Record<string, unknown> = { ...parsed.data, ...updates };

    // Deep-merge nested meta object
    if (updates.meta && typeof updates.meta === 'object') {
      newData.meta = {
        ...(typeof parsed.data.meta === 'object' ? parsed.data.meta : {}),
        ...updates.meta,
      };
    }

    // If flat audio keys are being written, remove the old nested files object
    const flatAudioKeys = ['full_mix', 'backing', 'stems_dir'];
    if (flatAudioKeys.some((k) => k in updates)) {
      delete newData.files;
    }

    const newFileContent = matter.stringify(parsed.content, newData);
    await fs.writeFile(filePath, newFileContent);
  }

  /**
   * Migrate a single song note from the nested schema to the flat schema.
   * Returns a MigrateResult describing what changed (or would change).
   */
  async migrateSong(filePath: string, dryRun: boolean): Promise<MigrateResult> {
    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(content);
    const oldData = parsed.data as Record<string, unknown>;

    if (isAlreadyFlat(oldData)) {
      return { filePath, diff: '', skipped: true };
    }

    const newData = flattenSongFrontmatter(oldData);
    const diff = diffFrontmatter(oldData, newData as unknown as Record<string, unknown>);

    if (!dryRun) {
      const newContent = matter.stringify(parsed.content, newData);
      await fs.writeFile(filePath, newContent);
    }

    return { filePath, diff, skipped: false };
  }

  /**
   * Migrate all song notes in the vault.
   * In dry-run mode, prints diffs without writing.
   * Backs up originals to .riffraft/backups/YYYY-MM-DD/ before rewriting.
   *
   * stdout: list of rewritten file paths (one per line)
   * stderr: errors and warnings
   * Returns: number of files that failed
   */
  async migrateSongs(dryRun: boolean): Promise<number> {
    const songsDir = path.join(this.vaultPath, 'Songs');
    let files: string[];
    try {
      files = await fs.readdir(songsDir);
    } catch {
      process.stderr.write(`error: Songs directory not found at ${songsDir}\n`);
      return 1;
    }

    const songFiles = files.filter((f) => f.endsWith('.md'));

    const today = new Date().toISOString().split('T')[0];
    const backupDir = path.join(this.vaultPath, '.riffraft/backups', today);

    if (!dryRun && songFiles.length > 0) {
      await fs.ensureDir(backupDir);
    }

    let failures = 0;

    for (const file of songFiles) {
      const filePath = path.join(songsDir, file);

      try {
        // Back up before writing
        if (!dryRun) {
          await fs.copy(filePath, path.join(backupDir, file));
        }

        const result = await this.migrateSong(filePath, dryRun);

        if (result.skipped) {
          process.stderr.write(`skip: ${filePath} (already flat)\n`);
          continue;
        }

        if (dryRun) {
          process.stdout.write(`would rewrite: ${filePath}\n`);
          process.stdout.write(`${result.diff}\n\n`);
        } else {
          process.stdout.write(`${filePath}\n`);
        }
      } catch (err) {
        process.stderr.write(`error: ${filePath}: ${(err as Error).message}\n`);
        failures++;
      }
    }

    return failures;
  }

  async createSession() {
    const date = new Date().toISOString().split('T')[0];
    const templatePath = path.join(this.vaultPath, '.riffraft/templates/session.md');
    const templateContent = await fs.readFile(templatePath, 'utf-8');
    const template = Handlebars.compile(templateContent);
    const content = template({ date });

    const filePath = path.join(this.vaultPath, 'Sessions', `${date}.md`);
    if (await fs.pathExists(filePath)) {
      return filePath;
    }
    await fs.writeFile(filePath, content);
    return filePath;
  }
}

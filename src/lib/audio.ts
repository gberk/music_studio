import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs-extra';
import matter from 'gray-matter';
import { Config } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AnalysisResult {
  bpm: number;
  key: string;
}

/**
 * Returns a filesystem-safe version of a song title.
 * Strips characters illegal on common filesystems, collapses whitespace.
 */
export function sanitizeSongTitle(title: string): string {
  return title
    .replace(/[/\\:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export class AudioManager {
  private vaultPath: string;
  private demucsPath: string;
  private ffmpegPath: string;
  private pythonPath: string;
  private transcribePythonPath: string;

  constructor(config: Config) {
    this.vaultPath = config.vaultPath;
    this.demucsPath = config.demucsPath || 'demucs';
    this.ffmpegPath = config.ffmpegPath || 'ffmpeg';
    this.pythonPath = config.pythonPath || 'python3';
    this.transcribePythonPath = config.transcribePythonPath || this.pythonPath;
  }

  /**
   * Download audio from URL into Assets/Audio/{SongName}/raw.mp3.
   * Returns absolute path to raw.mp3.
   */
  async download(url: string, songName: string): Promise<string> {
    const sanitized = sanitizeSongTitle(songName);
    const songDir = path.join(this.vaultPath, 'Assets', 'Audio', sanitized);
    await fs.ensureDir(songDir);

    const outputPath = path.join(songDir, 'raw.mp3');
    process.stderr.write(`Downloading ${url} → ${outputPath}...\n`);

    await this.runCommand('yt-dlp', [
      '--extract-audio',
      '--audio-format', 'mp3',
      '--audio-quality', '0',
      '--no-playlist',
      '-o', outputPath,
      url,
    ]);

    if (!(await fs.pathExists(outputPath))) {
      throw new Error(`yt-dlp finished but raw.mp3 not found at ${outputPath}`);
    }

    return outputPath;
  }

  /**
   * Split audio file into stems under Assets/Audio/{SongName}/.
   * Demucs is run with a staging dir to avoid its model/trackname subdirectory
   * appearing in the user-visible path; stems are flattened into the song folder.
   * Returns absolute path to the song folder containing stems.
   */
  async split(
    filePath: string,
    songName: string,
    model: '4-stem' | '6-stem' = '4-stem',
    force: boolean = false,
  ): Promise<string> {
    const sanitized = sanitizeSongTitle(songName);
    const songDir = path.join(this.vaultPath, 'Assets', 'Audio', sanitized);
    await fs.ensureDir(songDir);

    const modelName = model === '4-stem' ? 'htdemucs' : 'htdemucs_6s';
    const stagingDir = path.join(songDir, '.demucs_staging');
    await fs.ensureDir(stagingDir);

    process.stderr.write(`Splitting ${filePath} with ${modelName} → ${songDir}...\n`);

    try {
      await this.runCommand(this.demucsPath, [
        '-n', modelName,
        '-o', stagingDir,
        filePath,
      ]);

      // Demucs creates: stagingDir/{modelName}/{trackName}/*.wav
      const modelDir = path.join(stagingDir, modelName);
      const trackDirs = await fs.readdir(modelDir);

      if (trackDirs.length === 0) {
        throw new Error(`Demucs finished but no track directory found in ${modelDir}`);
      }

      // Pick the most-recently modified track dir (output of this run)
      const trackDirStats = await Promise.all(
        trackDirs.map(async (d) => ({
          name: d,
          mtime: (await fs.stat(path.join(modelDir, d))).mtime.getTime(),
        })),
      );
      trackDirStats.sort((a, b) => b.mtime - a.mtime);
      const trackStemsDir = path.join(modelDir, trackDirStats[0].name);

      const stemFiles = await fs.readdir(trackStemsDir);
      for (const stemFile of stemFiles) {
        const dest = path.join(songDir, stemFile);
        if (!force && (await fs.pathExists(dest))) {
          process.stderr.write(`Skipping ${stemFile} (already exists; use --force to overwrite)\n`);
          continue;
        }
        await fs.move(path.join(trackStemsDir, stemFile), dest, { overwrite: force });
      }
    } finally {
      await fs.remove(stagingDir);
    }

    process.stderr.write(`Stems ready in ${songDir}\n`);
    return songDir;
  }

  /**
   * Mix stems in stemsDir into backing.mp3 (at stemsDir/backing.mp3).
   * With the new layout stemsDir is Assets/Audio/{SongName}/, so
   * backing.mp3 lands at Assets/Audio/{SongName}/backing.mp3.
   */
  async mix(stemsDir: string, mutes: string[] = []): Promise<string> {
    const outputPath = path.join(stemsDir, 'backing.mp3');
    const stemNames = ['drums', 'bass', 'vocals', 'other', 'guitar', 'piano'];
    const extensions = ['.mp3', '.wav', '.flac'];

    const activeStems: string[] = [];
    for (const name of stemNames) {
      if (mutes.includes(name)) continue;
      for (const ext of extensions) {
        const stemPath = path.join(stemsDir, `${name}${ext}`);
        if (await fs.pathExists(stemPath)) {
          activeStems.push(stemPath);
          break;
        }
      }
    }

    if (activeStems.length === 0) {
      const files = await fs.readdir(stemsDir);
      process.stderr.write(
        `No stems found in ${stemsDir}. Available files: ${files.join(', ')}\n`,
      );
      throw new Error('No stems found to mix');
    }

    process.stderr.write(
      `Mixing ${activeStems.length} stems → ${outputPath} (muting: ${mutes.join(', ') || 'none'})\n`,
    );

    const args: string[] = [];
    for (const stem of activeStems) {
      args.push('-i', stem);
    }
    args.push(
      '-filter_complex',
      `amix=inputs=${activeStems.length}:duration=first:dropout_transition=2`,
      '-y',
      outputPath,
    );

    await this.runCommand(this.ffmpegPath, args);
    process.stderr.write('Mix complete.\n');
    return outputPath;
  }

  async analyze(filePath: string): Promise<AnalysisResult> {
    const scriptPath = path.resolve(__dirname, '..', '..', 'scripts', 'analyze.py');

    process.stderr.write('Analyzing...\n');

    return new Promise<AnalysisResult>((resolve) => {
      let stdout = '';
      let stderr = '';

      const proc = spawn(this.pythonPath, [scriptPath, filePath], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      proc.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });

      proc.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      proc.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') {
          process.stderr.write(
            `Warning: Python binary '${this.pythonPath}' not found. Install librosa with: pip install librosa numpy\n`,
          );
        } else {
          process.stderr.write(`Warning: Failed to spawn Python: ${err.message}\n`);
        }
        resolve({ bpm: 0, key: 'Unknown' });
      });

      proc.on('close', (code: number | null) => {
        if (code !== 0) {
          if (stderr.trim()) {
            process.stderr.write(`Warning: analyze.py stderr: ${stderr.trim()}\n`);
          }
          process.stderr.write(
            `Warning: Python analysis failed (exit code ${code}). Returning defaults.\n`,
          );
          resolve({ bpm: 0, key: 'Unknown' });
          return;
        }

        try {
          const result = JSON.parse(stdout.trim()) as AnalysisResult;
          resolve(result);
        } catch {
          process.stderr.write(`Warning: Could not parse Python output: ${stdout.trim()}\n`);
          resolve({ bpm: 0, key: 'Unknown' });
        }
      });
    });
  }

  /**
   * Transcribe a monophonic audio file (typically a stem) into note events
   * using librosa pYIN. Writes JSON to outPath and returns the parsed result.
   */
  async transcribe(
    audioPath: string,
    outPath: string,
  ): Promise<{ engine?: string; notes: { start: number; end: number; midi: number }[]; duration: number }> {
    const scriptPath = path.resolve(__dirname, '..', '..', 'scripts', 'transcribe.py');

    const result = await new Promise<string>((resolve, reject) => {
      let stdout = '';
      let stderr = '';

      const proc = spawn(this.transcribePythonPath, [scriptPath, audioPath], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      proc.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
      proc.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });

      proc.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') {
          reject(new Error(
            `Python binary '${this.transcribePythonPath}' not found. Install librosa with: pip install librosa numpy`,
          ));
        } else {
          reject(new Error(`Failed to spawn Python: ${err.message}`));
        }
      });

      proc.on('close', (code: number | null) => {
        if (code !== 0) {
          reject(new Error(
            `transcribe.py failed (exit code ${code})${stderr.trim() ? `: ${stderr.trim().split('\n').pop()}` : ''}`,
          ));
          return;
        }
        resolve(stdout.trim());
      });
    });

    const parsed = JSON.parse(result) as {
      engine?: string;
      notes: { start: number; end: number; midi: number }[];
      duration: number;
    };
    await fs.writeFile(outPath, JSON.stringify(parsed));
    return parsed;
  }

  /**
   * Migrate files from the old layout (Inbox/ + Assets/Audio/htdemucs_X/) into
   * the new per-song folder structure (Assets/Audio/{SongName}/).
   * Updates Song frontmatter to flat keys.
   */
  async migrateAssets(dryRun: boolean = false): Promise<void> {
    const songsDir = path.join(this.vaultPath, 'Songs');
    const audioBaseDir = path.join(this.vaultPath, 'Assets', 'Audio');

    const songFiles = (await fs.readdir(songsDir).catch(() => [] as string[])).filter((f) =>
      f.endsWith('.md'),
    );

    if (songFiles.length === 0) {
      process.stderr.write('No song notes found — nothing to migrate.\n');
      return;
    }

    const oldDirsToClean = new Set<string>();

    for (const file of songFiles) {
      const songPath = path.join(songsDir, file);
      const raw = await fs.readFile(songPath, 'utf-8');
      const parsed = matter(raw);
      const data = parsed.data as Record<string, unknown>;

      const title = (typeof data.title === 'string' ? data.title : file.replace(/\.md$/, ''));
      const sanitized = sanitizeSongTitle(title);
      const songDir = path.join(audioBaseDir, sanitized);

      // Resolve old paths (may be nested under data.files or flat)
      const filesObj = (data.files as Record<string, string> | undefined) ?? {};
      const oldFullMix: string | undefined =
        typeof data.full_mix === 'string' ? data.full_mix : filesObj.full_mix;
      const oldStemsDir: string | undefined =
        typeof data.stems_dir === 'string' ? data.stems_dir : filesObj.stems_dir;

      const updates: Record<string, string> = {};

      // -- Migrate full_mix from Inbox/ --
      if (oldFullMix && oldFullMix.includes('Inbox')) {
        const src = path.isAbsolute(oldFullMix)
          ? oldFullMix
          : path.join(this.vaultPath, oldFullMix);
        const dest = path.join(songDir, 'raw.mp3');
        if (await fs.pathExists(src)) {
          await this.moveFile(src, dest, dryRun);
          updates.full_mix = path.join('Assets', 'Audio', sanitized, 'raw.mp3');
        } else {
          process.stderr.write(`Warning: full_mix source not found: ${src}\n`);
        }
      }

      // -- Migrate stems from Assets/Audio/htdemucs_*/{trackName}/ --
      if (oldStemsDir && /htdemucs/.test(oldStemsDir)) {
        const src = path.isAbsolute(oldStemsDir)
          ? oldStemsDir
          : path.join(this.vaultPath, oldStemsDir);
        if (await fs.pathExists(src)) {
          const stemFiles = await fs.readdir(src);
          for (const stemFile of stemFiles) {
            await this.moveFile(path.join(src, stemFile), path.join(songDir, stemFile), dryRun);
            if (stemFile === 'backing.mp3') {
              updates.backing = path.join('Assets', 'Audio', sanitized, 'backing.mp3');
            }
          }
          // Remove the now-empty track directory itself (e.g. htdemucs_6s/Neon/)
          if (!dryRun) {
            const remaining = await fs.readdir(src);
            if (remaining.length === 0) {
              await fs.rmdir(src);
            }
          }
          // Mark the htdemucs_* parent dir (e.g. htdemucs_6s/) for cleanup
          oldDirsToClean.add(path.dirname(src));
          updates.stems_dir = path.join('Assets', 'Audio', sanitized) + path.sep;
        } else {
          process.stderr.write(`Warning: stems_dir source not found: ${src}\n`);
        }
      }

      // -- Write flat frontmatter if there are updates --
      if (Object.keys(updates).length > 0) {
        const newData = { ...data };
        // Remove old nested files object; write flat keys
        delete newData.files;
        Object.assign(newData, updates);

        if (dryRun) {
          process.stderr.write(
            `[dry-run] Would update frontmatter for "${title}": ${JSON.stringify(updates)}\n`,
          );
        } else {
          const newContent = matter.stringify(parsed.content, newData);
          await fs.writeFile(songPath, newContent);
          process.stderr.write(`Updated frontmatter for "${title}"\n`);
        }
      }
    }

    // -- Remove empty old demucs directories --
    for (const oldDir of oldDirsToClean) {
      if (!(await fs.pathExists(oldDir))) continue;
      const remaining = await fs.readdir(oldDir);
      if (remaining.length === 0) {
        if (dryRun) {
          process.stderr.write(`[dry-run] Would remove empty dir: ${oldDir}\n`);
        } else {
          await fs.rmdir(oldDir);
          process.stderr.write(`Removed empty dir: ${oldDir}\n`);
        }
      } else {
        process.stderr.write(
          `Warning: ${oldDir} still has ${remaining.length} item(s) — not removed\n`,
        );
      }
    }

    process.stderr.write(dryRun ? 'Dry-run complete.\n' : 'Migration complete.\n');
  }

  private async moveFile(src: string, dest: string, dryRun: boolean): Promise<void> {
    if (dryRun) {
      process.stderr.write(`[dry-run] Would move ${src} → ${dest}\n`);
      return;
    }
    if (await fs.pathExists(dest)) {
      process.stderr.write(`Skipping (already exists): ${dest}\n`);
      return;
    }
    await fs.ensureDir(path.dirname(dest));
    await fs.move(src, dest);
    process.stderr.write(`Moved ${src} → ${dest}\n`);
  }

  private runCommand(cmd: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      process.stderr.write(`Running: ${cmd} ${args.join(' ')}\n`);
      const proc = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] });
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`${cmd} exited with code ${code}`));
      });
    });
  }
}

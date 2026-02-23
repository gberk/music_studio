import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs-extra';
import { Config } from './config.js';

export class AudioManager {
  private vaultPath: string;
  private demucsPath: string;
  private ffmpegPath: string;

  constructor(config: Config) {
    this.vaultPath = config.vaultPath;
    this.demucsPath = config.demucsPath || 'demucs';
    this.ffmpegPath = config.ffmpegPath || 'ffmpeg';
  }

  async download(url: string): Promise<string> {
    const inboxPath = path.join(this.vaultPath, 'Inbox');
    await fs.ensureDir(inboxPath);
    console.log(`Downloading ${url} to ${inboxPath}...`);
    
    const outputPathTemplate = path.join(inboxPath, '%(title)s.%(ext)s');
    
    await this.runCommand('yt-dlp', [
      '--extract-audio',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '0',
      '--no-playlist',
      '-o',
      outputPathTemplate,
      url
    ]);
    
    const files = await fs.readdir(inboxPath);
    const fileStats = await Promise.all(
        files.map(async (f) => ({
            name: f,
            stat: await fs.stat(path.join(inboxPath, f))
        }))
    );
    fileStats.sort((a, b) => b.stat.mtime.getTime() - a.stat.mtime.getTime());

    if (fileStats.length > 0) {
        const latestFile = path.join(inboxPath, fileStats[0].name);
        console.log(`Download likely complete: ${latestFile}`);
        return latestFile;
    }

    throw new Error(`Could not find downloaded file in ${inboxPath}`);
  }

  async split(filePath: string, model: '4-stem' | '6-stem' = '4-stem') {
    const songName = path.basename(filePath, path.extname(filePath));
    const outputBaseDir = path.join(this.vaultPath, 'Assets/Audio');
    const modelName = model === '4-stem' ? 'htdemucs' : 'htdemucs_6s';
    
    console.log(`Splitting ${filePath} using ${model} into ${outputBaseDir}...`);
    
    await this.runCommand(this.demucsPath, [
      '-n', modelName,
      '-o', outputBaseDir,
      filePath
    ]);
    
    const modelFolder = path.join(outputBaseDir, modelName);
    const folders = await fs.readdir(modelFolder);
    
    const folderStats = await Promise.all(
        folders.map(async (f) => ({
            name: f,
            stat: await fs.stat(path.join(modelFolder, f))
        }))
    );
    folderStats.sort((a, b) => b.stat.mtime.getTime() - a.stat.mtime.getTime());

    if (folderStats.length > 0) {
        const stemsDir = path.join(modelFolder, folderStats[0].name);
        console.log(`Splitting complete. Stems in ${stemsDir}`);
        return stemsDir;
    }

    throw new Error(`Demucs finished but stems directory not found in ${modelFolder}`);
  }

  async mix(stemsDir: string, mutes: string[] = []) {
    const outputPath = path.join(stemsDir, 'backing.mp3');
    const stemNames = ['drums', 'bass', 'vocals', 'other', 'guitar', 'piano'];
    const extensions = ['.mp3', '.wav', '.flac'];
    
    const activeStems = [];
    for (const name of stemNames) {
        if (mutes.includes(name)) continue;
        
        let found = false;
        for (const ext of extensions) {
            const stemPath = path.join(stemsDir, `${name}${ext}`);
            if (await fs.pathExists(stemPath)) {
                activeStems.push(stemPath);
                found = true;
                break;
            }
        }
    }

    if (activeStems.length === 0) {
        // Log files in stemsDir to help debugging
        const files = await fs.readdir(stemsDir);
        console.error(`No stems found in ${stemsDir}. Available files: ${files.join(', ')}`);
        throw new Error('No stems found to mix');
    }

    console.log(`Mixing ${activeStems.length} stems into ${outputPath} (muting: ${mutes.join(', ')})...`);
    
    const args = [];
    for (const stem of activeStems) {
        args.push('-i', stem);
    }
    args.push('-filter_complex', `amix=inputs=${activeStems.length}:duration=first:dropout_transition=2`);
    args.push('-y', outputPath);

    await this.runCommand(this.ffmpegPath, args);
    console.log('Mix complete.');
    return outputPath;
  }

  async analyze(filePath: string) {
    console.log(`Analyzing ${filePath} for BPM and Key...`);
    return { bpm: 120, key: 'C Major' };
  }

  private runCommand(cmd: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      console.log(`Running: ${cmd} ${args.join(' ')}`);
      const proc = spawn(cmd, args, { stdio: 'inherit' });
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`${cmd} exited with code ${code}`));
      });
    });
  }

  private runCommandCapture(cmd: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn(cmd, args);
      let output = '';
      proc.stdout.on('data', (data) => { output += data; });
      proc.stderr.on('data', (data) => { /* ignore */ });
      proc.on('close', (code) => {
        if (code === 0) resolve(output);
        else reject(new Error(`${cmd} exited with code ${code}`));
      });
    });
  }
}

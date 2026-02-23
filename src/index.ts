#!/usr/bin/env node
import { Command } from 'commander';
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import { VaultManager } from './lib/vault.js';
import { AudioManager } from './lib/audio.js';
import { loadConfig, saveConfig } from './lib/config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const program = new Command();

program
  .name('rr')
  .description('RiffRaft: Headless, CLI-first music practice tool')
  .version('1.0.0');

// Vault Group
const vault = program.command('vault').description('Obsidian Vault Manager (notes, sessions, frontmatter)');

vault
  .command('init <path>')
  .description('Initialize a new or existing Obsidian Vault for RiffRaft')
  .action(async (vaultPath) => {
    const absolutePath = path.resolve(vaultPath);
    console.log(`Initializing vault at ${absolutePath}...`);
    const manager = new VaultManager(absolutePath);
    await manager.initialize();
    
    const config = (await loadConfig()) || { vaultPath: '' };
    config.vaultPath = absolutePath;
    await saveConfig(config);
    console.log('Vault initialized and saved to global config.');
  });

vault
  .command('new-song <title>')
  .option('-a, --artist <artist>', 'Artist name', 'Unknown')
  .description('Create a new song note')
  .action(async (title, options) => {
    const config = await loadConfig();
    if (!config || !config.vaultPath) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const manager = new VaultManager(config.vaultPath);
    const filePath = await manager.createSong({ title, artist: options.artist });
    console.log(`Created new song at ${filePath}`);
  });

vault
  .command('migrate')
  .description('Migrate all Song notes from nested to flat frontmatter schema')
  .option('--dry-run', 'Print diffs without writing any files')
  .action(async (options) => {
    const config = await loadConfig();
    if (!config || !config.vaultPath) {
      process.stderr.write('error: No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const manager = new VaultManager(config.vaultPath);
    const failures = await manager.migrateSongs(options.dryRun ?? false);
    process.exit(failures > 0 ? 1 : 0);
  });

vault
  .command('session')
  .description('Create or open today\'s practice session')
  .action(async () => {
    const config = await loadConfig();
    if (!config || !config.vaultPath) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const manager = new VaultManager(config.vaultPath);
    const filePath = await manager.createSession();
    console.log(`Session ready at ${filePath}`);
  });

// Config Group
const configCmd = program.command('config').description('Configure RiffRaft settings');

configCmd
  .command('set <key> <value>')
  .description('Set a configuration value (e.g., demucsPath, ffmpegPath)')
  .action(async (key, value) => {
    const config = (await loadConfig()) || { vaultPath: '' };
    (config as any)[key] = value;
    await saveConfig(config);
    console.log(`Configured ${key} = ${value}`);
  });

configCmd
  .command('show')
  .description('Show current configuration')
  .action(async () => {
    const config = await loadConfig();
    console.log(JSON.stringify(config, null, 2));
  });

// Audio Group
const audio = program.command('audio').description('Audio File Manager (ingest, split, mix, analyze)');

audio
  .command('download <url>')
  .description('Download audio via yt-dlp to the Inbox/')
  .action(async (url) => {
    const config = await loadConfig();
    if (!config) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const manager = new AudioManager(config);
    await manager.download(url);
  });

audio
  .command('split <file>')
  .option('-m, --model <model>', 'Demucs model: "4-stem" or "6-stem"', '4-stem')
  .description('Split audio file into stems using Demucs')
  .action(async (file, options) => {
    const config = await loadConfig();
    if (!config) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const manager = new AudioManager(config);
    await manager.split(file, options.model);
  });

audio
  .command('mix <stemsDir>')
  .option('-m, --mute <stems>', 'Comma-separated stems to mute (e.g. "guitar,vocals")')
  .description('Sum stems into backing.mp3 using FFmpeg')
  .action(async (stemsDir, options) => {
    const config = await loadConfig();
    if (!config) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const mutes = options.mute ? options.mute.split(',') : [];
    const manager = new AudioManager(config);
    await manager.mix(stemsDir, mutes);
  });

audio
  .command('process <songTitle>')
  .option('-f, --file <path>', 'Input audio file or URL')
  .option('-m, --model <model>', 'Demucs model: "4-stem" or "6-stem"', '6-stem')
  .option('--mute <stems>', 'Stems to mute for backing track (default: "guitar,vocals")', 'guitar,vocals')
  .description('Complete workflow: Download, Split, Analyze, and Mix a backing track')
  .action(async (songTitle, options) => {
    const config = await loadConfig();
    if (!config) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const vault = new VaultManager(config.vaultPath);
    const audio = new AudioManager(config);

    const songPath = await vault.getSongPath(songTitle);
    if (!songPath) {
      console.error(`Song "${songTitle}" not found in vault.`);
      process.exit(1);
    }

    let inputFile = options.file;
    if (!inputFile) {
      console.error('Please provide an input file or URL with --file.');
      process.exit(1);
    }

    // 1. Download if URL
    if (inputFile.startsWith('http')) {
      inputFile = await audio.download(inputFile);
    }

    // 2. Split
    const stemsDir = await audio.split(inputFile, options.model as any);
    
    // 3. Analyze
    const analysis = await audio.analyze(inputFile);

    // 4. Mix
    const mutes = options.mute.split(',');
    const backingPath = await audio.mix(stemsDir, mutes);

    // 5. Update Vault
    await vault.updateSongFrontmatter(songPath, {
      bpm: analysis.bpm,
      key: analysis.key,
      full_mix: inputFile,
      backing: backingPath,
      stems_dir: stemsDir,
    });

    console.log(`Processing complete for "${songTitle}". Backing track ready.`);
  });

audio
  .command('sync')
  .description('Scan the vault for songs with a "link" but no backing track, and process them')
  .action(async () => {
    const config = await loadConfig();
    if (!config) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const vault = new VaultManager(config.vaultPath);
    const audio = new AudioManager(config);

    const songs = await vault.listSongs();
    console.log(`Found ${songs.length} songs. Checking for sync needs...`);

    for (const song of songs) {
        const { data, path: songPath } = song;
        const link = data.link as string | undefined;
        const backingPath_ = data.backing as string | undefined;
        const hasBacking = backingPath_ && await fs.pathExists(backingPath_);

        if (link && !hasBacking) {
            console.log(`Syncing "${data.title}" from ${link}...`);
            try {
                const inputFile = await audio.download(link);
                const stemsDir = await audio.split(inputFile, '6-stem');
                const analysis = await audio.analyze(inputFile);
                const backingPath = await audio.mix(stemsDir, ['guitar', 'vocals']);

                await vault.updateSongFrontmatter(songPath, {
                  bpm: analysis.bpm,
                  key: analysis.key,
                  full_mix: inputFile,
                  backing: backingPath,
                  stems_dir: stemsDir,
                });
                console.log(`✅ Finished syncing "${data.title}"`);
            } catch (err) {
                console.error(`❌ Failed to sync "${data.title}":`, err);
            }
        }
    }
  });

// Playback Group
program
  .command('playback')
  .description('Playback Manager (MPV control, A-B loop, speed)')
  .action(() => {
    console.log('Playback manager not yet implemented');
  });

// Guitar Tech Group
program
  .command('guitar')
  .description('Guitar Tech (Headrush Core API integration)')
  .action(() => {
    console.log('Guitar tech not yet implemented');
  });

// Music Teacher Group
program
  .command('teacher')
  .description('Music Teacher (routines, theory, insights)')
  .action(() => {
    console.log('Music teacher not yet implemented');
  });

program.parse();

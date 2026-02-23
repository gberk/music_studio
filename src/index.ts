#!/usr/bin/env node
import { Command } from 'commander';
import fs from 'fs-extra';
import path from 'path';
import { VaultManager } from './lib/vault.js';
import { AudioManager } from './lib/audio.js';
import { loadConfig, saveConfig } from './lib/config.js';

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
  .description('Set a configuration value (e.g., demucsPath, ffmpegPath, pythonPath)')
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
  .command('analyze <filePath>')
  .description('Detect BPM and musical key of an audio file using librosa')
  .option('--json', 'Output result as JSON to stdout')
  .action(async (filePath: string, options: { json?: boolean }) => {
    const absolutePath = path.resolve(filePath);

    if (!(await fs.pathExists(absolutePath))) {
      process.stderr.write(`Error: File not found: ${absolutePath}\n`);
      process.exit(1);
    }

    const config = await loadConfig();
    const manager = new AudioManager({ vaultPath: config?.vaultPath ?? '', ...config });

    const result = await manager.analyze(absolutePath);

    if (options.json) {
      process.stdout.write(JSON.stringify(result) + '\n');
    } else {
      process.stdout.write(`BPM: ${result.bpm}, Key: ${result.key}\n`);
    }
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
    const vaultMgr = new VaultManager(config.vaultPath);
    const audioMgr = new AudioManager(config);

    const songPath = await vaultMgr.getSongPath(songTitle);
    if (!songPath) {
      console.error(`Song "${songTitle}" not found in vault.`);
      process.exit(1);
    }

    let inputFile = options.file;
    if (!inputFile) {
      console.error('Please provide an input file or URL with --file.');
      process.exit(1);
    }

    if (inputFile.startsWith('http')) {
      inputFile = await audioMgr.download(inputFile);
    }

    const stemsDir = await audioMgr.split(inputFile, options.model as any);
    const analysis = await audioMgr.analyze(inputFile);
    const mutes = options.mute.split(',');
    const backingPath = await audioMgr.mix(stemsDir, mutes);

    await vaultMgr.updateSongFrontmatter(songPath, {
      meta: { bpm: analysis.bpm, key: analysis.key },
      files: { full_mix: inputFile, backing: backingPath, stems_dir: stemsDir },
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
    const vaultMgr = new VaultManager(config.vaultPath);
    const audioMgr = new AudioManager(config);

    const songs = await vaultMgr.listSongs();
    console.log(`Found ${songs.length} songs. Checking for sync needs...`);

    for (const song of songs) {
        const { data, path: songPath } = song;
        const link = data.link || data.meta?.link;
        const hasBacking = data.files?.backing && await fs.pathExists(data.files.backing);

        if (link && !hasBacking) {
            console.log(`Syncing "${data.title}" from ${link}...`);
            try {
                const inputFile = await audioMgr.download(link);
                const stemsDir = await audioMgr.split(inputFile, '6-stem');
                const analysis = await audioMgr.analyze(inputFile);
                const backingPath = await audioMgr.mix(stemsDir, ['guitar', 'vocals']);

                await vaultMgr.updateSongFrontmatter(songPath, {
                  meta: { bpm: analysis.bpm, key: analysis.key },
                  files: { full_mix: inputFile, backing: backingPath, stems_dir: stemsDir },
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

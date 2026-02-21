#!/usr/bin/env node
import { Command } from 'commander';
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
    
    await saveConfig({ vaultPath: absolutePath });
    console.log('Vault initialized and saved to global config.');
  });

vault
  .command('new-song <title>')
  .option('-a, --artist <artist>', 'Artist name', 'Unknown')
  .description('Create a new song note')
  .action(async (title, options) => {
    const config = await loadConfig();
    if (!config) {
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
    if (!config) {
      console.error('No configuration found. Run "rr vault init <path>" first.');
      process.exit(1);
    }
    const manager = new VaultManager(config.vaultPath);
    const filePath = await manager.createSession();
    console.log(`Session ready at ${filePath}`);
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
    const manager = new AudioManager(config.vaultPath);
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
    const manager = new AudioManager(config.vaultPath);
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
    const manager = new AudioManager(config.vaultPath);
    await manager.mix(stemsDir, mutes);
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

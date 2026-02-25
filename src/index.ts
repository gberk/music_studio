#!/usr/bin/env node
import { Command } from 'commander';
import path from 'path';
import { fileURLToPath } from 'url';
import { VaultManager } from './lib/vault.js';
import { AudioManager } from './lib/audio.js';
import { loadConfig, saveConfig } from './lib/config.js';
import {
  IPC_SOCKET_PATH,
  cmdPlay,
  cmdPause,
  cmdSeek,
  cmdSeekRelative,
  cmdSpeed,
  cmdPitch,
  cmdLoop,
  cmdLoopStatus,
  cmdLoopClear,
  cmdStop,
  cmdStatus,
} from './lib/playback.js';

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
const playback = program.command('playback').description('Playback controls (MPV IPC: play, pause, seek, speed, pitch, loop)');

playback
  .command('play <songTitle>')
  .description('Load and start playback of a song from the vault')
  .option('--speed <speed>', 'Playback speed 0.5–2.0', parseFloat)
  .option('--json', 'Output JSON on stdout')
  .action(async (songTitle: string, options: { speed?: number; json?: boolean }) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    await cmdPlay(config.vaultPath, songTitle, { speed: options.speed, json: options.json }).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

playback
  .command('pause')
  .description('Toggle pause/resume')
  .action(async () => {
    await cmdPause().catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

playback
  .command('seek <seconds>')
  .description('Seek to position: relative (+10, -5) or absolute (145.5)')
  .action(async (secondsStr: string) => {
    const isRelative = secondsStr.startsWith('+') || secondsStr.startsWith('-');
    const seconds = parseFloat(secondsStr);
    if (isNaN(seconds)) {
      process.stderr.write('Error: <seconds> must be a number.\n');
      process.exit(2);
    }
    const fn = isRelative ? cmdSeekRelative : cmdSeek;
    await fn(seconds).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

playback
  .command('speed <speed>')
  .description('Set playback speed (0.5–2.0, time-stretch without pitch change)')
  .action(async (speedStr: string) => {
    const speed = parseFloat(speedStr);
    if (isNaN(speed)) {
      process.stderr.write('Error: <speed> must be a number between 0.5 and 2.0.\n');
      process.exit(2);
    }
    await cmdSpeed(speed).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

playback
  .command('pitch <semitones>')
  .description('Transpose playback in semitones (-12 to 12)')
  .action(async (semitonesStr: string) => {
    const semitones = parseInt(semitonesStr, 10);
    if (isNaN(semitones)) {
      process.stderr.write('Error: <semitones> must be an integer between -12 and 12.\n');
      process.exit(2);
    }
    await cmdPitch(semitones).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

playback
  .command('loop [start] [end]')
  .description('A-B loop: "loop <start> <end>" sets points; "loop" prints current points; "loop clear" disables')
  .action(async (start: string | undefined, end: string | undefined) => {
    if (start === 'clear') {
      await cmdLoopClear().catch((err: Error) => { process.stderr.write(`Error: ${err.message}\n`); process.exit(1); });
    } else if (start !== undefined && end !== undefined) {
      const a = parseFloat(start);
      const b = parseFloat(end);
      if (isNaN(a) || isNaN(b)) {
        process.stderr.write('Error: <start> and <end> must be numbers (seconds).\n');
        process.exit(2);
      }
      await cmdLoop(a, b).catch((err: Error) => { process.stderr.write(`Error: ${err.message}\n`); process.exit(1); });
    } else if (start === undefined) {
      await cmdLoopStatus().catch((err: Error) => { process.stderr.write(`Error: ${err.message}\n`); process.exit(1); });
    } else {
      process.stderr.write('Error: usage: loop <start> <end> | loop | loop clear\n');
      process.exit(2);
    }
  });

playback
  .command('stop')
  .description('Stop playback and quit mpv')
  .action(async () => {
    await cmdStop().catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

playback
  .command('status')
  .description('Show current playback status (track, position, speed, loop points)')
  .option('--json', 'Output JSON on stdout')
  .action(async (options: { json?: boolean }) => {
    const config = await loadConfig();
    await cmdStatus(IPC_SOCKET_PATH, options.json ?? false, config?.vaultPath).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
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

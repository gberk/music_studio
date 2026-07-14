#!/usr/bin/env node
import { Command } from 'commander';
import fs from 'fs-extra';
import path from 'path';
import { VaultManager } from './lib/vault.js';
import { AudioManager } from './lib/audio.js';
import { getRemoteTitle, processAudioBatch } from './lib/audio-batch.js';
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
  cmdLoopSnap,
  cmdLoopClear,
  cmdStop,
  cmdStatus,
} from './lib/playback.js';
import {
  cmdRigList,
  cmdRigLoad,
  cmdRigBackup,
  cmdRigPush,
  cmdRigDelete,
  cmdRigRename,
  cmdRigUpdate,
  cmdRigFootswitchShow,
  cmdRigFootswitchAssign,
  cmdRigFootswitchAssignAuto,
  cmdRigFootswitchClear,
  cmdRigFootswitchScene,
} from './lib/rig.js';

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
    process.stderr.write(`Initializing vault at ${absolutePath}...\n`);
    const manager = new VaultManager(absolutePath);
    await manager.initialize();

    const config = (await loadConfig()) || { vaultPath: '' };
    config.vaultPath = absolutePath;
    await saveConfig(config);
    process.stdout.write(absolutePath + '\n');
  });

vault
  .command('new-song <title>')
  .option('-a, --artist <artist>', 'Artist name', 'Unknown')
  .description('Create a new song note')
  .action(async (title, options) => {
    const config = await loadConfig();
    if (!config || !config.vaultPath) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const manager = new VaultManager(config.vaultPath);
    const filePath = await manager.createSong({ title, artist: options.artist });
    process.stdout.write(filePath + '\n');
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
  .description("Create or open today's practice session")
  .action(async () => {
    const config = await loadConfig();
    if (!config || !config.vaultPath) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const manager = new VaultManager(config.vaultPath);
    const filePath = await manager.createSession();
    process.stdout.write(filePath + '\n');
  });

// Config Group
const configCmd = program.command('config').description('Configure RiffRaft settings');

configCmd
  .command('set <key> <value>')
  .description('Set a configuration value (e.g., demucsPath, ffmpegPath, pythonPath)')
  .action(async (key, value) => {
    const config = (await loadConfig()) || { vaultPath: '' };
    (config as unknown as Record<string, unknown>)[key] = value;
    await saveConfig(config);
    process.stderr.write(`Configured ${key} = ${value}\n`);
  });

configCmd
  .command('show')
  .description('Show current configuration')
  .action(async () => {
    const config = await loadConfig();
    process.stdout.write(JSON.stringify(config, null, 2) + '\n');
  });

// Audio Group
const audio = program.command('audio').description('Audio File Manager (ingest, split, mix, analyze)');

audio
  .command('download <songTitle> <url>')
  .description('Download audio via yt-dlp to Assets/Audio/{SongName}/raw.mp3')
  .action(async (songTitle, url) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const manager = new AudioManager(config);
    const outPath = await manager.download(url, songTitle);
    process.stdout.write(outPath + '\n');
  });

audio
  .command('split <songTitle> <file>')
  .option('-m, --model <model>', 'Demucs model: "4-stem" or "6-stem"', '4-stem')
  .option('--force', 'Overwrite existing stem files', false)
  .description('Split audio file into stems using Demucs (output: Assets/Audio/{SongName}/)')
  .action(async (songTitle, file, options) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const manager = new AudioManager(config);
    const stemsDir = await manager.split(file, songTitle, options.model as '4-stem' | '6-stem', options.force);
    process.stdout.write(stemsDir + '\n');
  });

audio
  .command('mix <stemsDir>')
  .option('-m, --mute <stems>', 'Comma-separated stems to mute (e.g. "guitar,vocals")')
  .description('Sum stems into backing.mp3 using FFmpeg')
  .action(async (stemsDir, options) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const mutes = options.mute ? options.mute.split(',') : [];
    const manager = new AudioManager(config);
    const outPath = await manager.mix(stemsDir, mutes);
    process.stdout.write(outPath + '\n');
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
  .command('transcribe <songTitle>')
  .option('-s, --stem <stem>', 'Stem to transcribe (guitar, vocals, bass, other, piano)', 'guitar')
  .option('--file <path>', 'Transcribe an explicit audio file instead of a stem')
  .description('Transcribe a stem into note events (notes.json) for tab display in the UI')
  .action(async (songTitle: string, options: { stem: string; file?: string }) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }

    const { listLibrarySongs } = await import('./lib/library.js');
    const songs = await listLibrarySongs(config.vaultPath);
    const song = songs.find((s) => s.title.toLowerCase() === songTitle.toLowerCase());
    if (!song) {
      process.stderr.write(`Song "${songTitle}" not found in vault.\n`);
      process.exit(1);
    }

    let inputPath = options.file ? path.resolve(options.file) : null;
    if (!inputPath) {
      if (!song.stemsDir || !song.stems.includes(options.stem)) {
        process.stderr.write(
          `No "${options.stem}" stem found for "${song.title}". ` +
          `Available stems: ${song.stems.join(', ') || 'none'}.\n` +
          `Tip: split stems first with: rr audio process "${song.title}" --file <url>\n`,
        );
        process.exit(1);
      }
      for (const ext of ['.wav', '.mp3', '.flac']) {
        const candidate = path.join(song.stemsDir, `${options.stem}${ext}`);
        if (await fs.pathExists(candidate)) { inputPath = candidate; break; }
      }
    }
    if (!inputPath) {
      process.stderr.write('Could not resolve input audio file.\n');
      process.exit(1);
    }

    const outDir = song.stemsDir ?? path.dirname(inputPath);
    const outPath = path.join(outDir, 'notes.json');

    process.stderr.write(`Transcribing ${inputPath} (this can take a minute)...\n`);
    const manager = new AudioManager(config);
    const result = await manager.transcribe(inputPath, outPath).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
    process.stderr.write(`Transcribed ${result.notes.length} notes → ${outPath}\n`);
    process.stdout.write(outPath + '\n');
  });

audio
  .command('process [songTitle]')
  .option('-f, --file <path>', 'Input audio file or URL')
  .option('-m, --model <model>', 'Demucs model: "4-stem" or "6-stem"', '6-stem')
  .option('--mute <stems>', 'Stems to mute for backing track (default: "guitar,vocals")', 'guitar,vocals')
  .option('--force', 'Overwrite existing stems', false)
  .description('Complete workflow: Download, Split, Analyze, and Mix a backing track')
  .action(async (songTitle: string | undefined, options) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const vaultMgr = new VaultManager(config.vaultPath);
    const audioMgr = new AudioManager(config);

    let inputFile = options.file as string | undefined;
    if (!inputFile) {
      process.stderr.write('Please provide an input file or URL with --file.\n');
      process.exit(1);
    }

    const deriveSongTitle = !songTitle;
    if (deriveSongTitle) {
      if (!inputFile.startsWith('http')) {
        process.stderr.write('Song title is required unless --file is a URL.\n');
        process.exit(1);
      }
      try {
        songTitle = await getRemoteTitle(inputFile);
      } catch (err) {
        process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
        process.exit(1);
      }
    }
    if (!songTitle) {
      process.stderr.write('Could not resolve song title.\n');
      process.exit(1);
    }
    const resolvedSongTitle = songTitle;

    let songPath = await vaultMgr.getSongPath(resolvedSongTitle);
    if (!songPath) {
      songPath = await vaultMgr.createSong({ title: resolvedSongTitle, artist: 'Unknown' });
    }
    if (inputFile.startsWith('http')) {
      await vaultMgr.updateSongFrontmatter(songPath, { link: inputFile });
    }

    if (inputFile.startsWith('http')) {
      inputFile = await audioMgr.download(inputFile, resolvedSongTitle);
    }

    // 2. Split — stems land in Assets/Audio/{SongName}/
    const stemsDir = await audioMgr.split(
      inputFile,
      resolvedSongTitle,
      options.model as '4-stem' | '6-stem',
      options.force,
    );

    // 3. Analyze
    const analysis = await audioMgr.analyze(inputFile);

    // 4. Mix — backing.mp3 written to Assets/Audio/{SongName}/backing.mp3
    const mutes = (options.mute as string).split(',');
    const backingPath = await audioMgr.mix(stemsDir, mutes);

    // 5. Update Vault — flat audio keys per feat_frontmatter_simplification
    const vaultRel = (absPath: string) => path.relative(config.vaultPath, absPath);
    await vaultMgr.updateSongFrontmatter(songPath, {
      meta: { bpm: analysis.bpm, key: analysis.key },
      full_mix: vaultRel(inputFile),
      backing: vaultRel(backingPath),
      stems_dir: vaultRel(stemsDir) + path.sep,
    });

    process.stderr.write(`Processing complete for "${resolvedSongTitle}". Backing track ready.\n`);
    process.stdout.write(JSON.stringify({ title: resolvedSongTitle, stemsDir, backingPath }, null, 2) + '\n');
  });

audio
  .command('batch <items...>')
  .option('-m, --model <model>', 'Demucs model: "4-stem" or "6-stem"', '6-stem')
  .option('--mute <stems>', 'Stems to mute for backing track (default: "guitar,vocals")', 'guitar,vocals')
  .option('--force', 'Overwrite existing stems', false)
  .description('Process multiple URLs sequentially, creating or updating Song notes')
  .action(async (items: string[], options) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }

    const summary = await processAudioBatch(items, {
      model: options.model as '4-stem' | '6-stem',
      mute: options.mute as string,
      force: options.force,
    });

    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
    if (summary.failed > 0) {
      process.exit(1);
    }
  });

audio
  .command('sync')
  .description('Scan the vault for songs with a "link" but no backing track, and process them')
  .action(async () => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const vaultMgr = new VaultManager(config.vaultPath);
    const audioMgr = new AudioManager(config);

    const songs = await vaultMgr.listSongs();
    process.stderr.write(`Found ${songs.length} songs. Checking for sync needs...\n`);

    for (const song of songs) {
      const { data, path: songPath } = song;
      const link = (data.link ?? (data.meta as Record<string, unknown>)?.link) as string | undefined;
      const backingRel = (data.backing ?? (data.files as Record<string, unknown>)?.backing) as string | undefined;
      const backingAbs = backingRel
        ? path.resolve(config.vaultPath, backingRel)
        : undefined;
      const hasBacking = backingAbs ? await fs.pathExists(backingAbs) : false;

      if (link && !hasBacking) {
        process.stderr.write(`Syncing "${data.title}" from ${link}...\n`);
        try {
          const inputFile = await audioMgr.download(link, data.title as string);
          const stemsDir = await audioMgr.split(inputFile, data.title as string, '6-stem');
          const analysis = await audioMgr.analyze(inputFile);
          const backingPath = await audioMgr.mix(stemsDir, ['guitar', 'vocals']);

          const vaultRel = (absPath: string) => path.relative(config.vaultPath, absPath);
          await vaultMgr.updateSongFrontmatter(songPath, {
            meta: { bpm: analysis.bpm, key: analysis.key },
            full_mix: vaultRel(inputFile),
            backing: vaultRel(backingPath),
            stems_dir: vaultRel(stemsDir) + path.sep,
          });
          process.stderr.write(`Finished syncing "${data.title}"\n`);
        } catch (err) {
          process.stderr.write(`Failed to sync "${data.title}": ${err}\n`);
        }
      }
    }
  });

audio
  .command('migrate-assets')
  .option('--dry-run', 'Print what would happen without moving any files', false)
  .description(
    'Migrate audio files from old layout (Inbox/ + htdemucs_*/) to per-song folders (Assets/Audio/{SongName}/)',
  )
  .action(async (options) => {
    const config = await loadConfig();
    if (!config) {
      process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
      process.exit(1);
    }
    const manager = new AudioManager(config);
    await manager.migrateAssets(options.dryRun);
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
      await cmdLoopSnap().catch((err: Error) => { process.stderr.write(`Error: ${err.message}\n`); process.exit(1); });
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

// Rig Group (Headrush Core)
const rig = program.command('rig').description('Rig Manager (Headrush Core — list, load, backup, push, delete, rename)');

rig
  .command('list')
  .description('List all rigs stored on the device')
  .action(async () => {
    await cmdRigList().catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

rig
  .command('load <name|index>')
  .description('Switch the active rig on the device (by name or 1-based index)')
  .action(async (nameOrIndex: string) => {
    await cmdRigLoad(nameOrIndex).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

rig
  .command('backup [name]')
  .description('Export rigs to the vault (Rigs/<name>.md + Rigs/<name>.json). Without [name], backs up all rigs.')
  .action(async (name?: string) => {
    await cmdRigBackup(name).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

rig
  .command('push <file>')
  .description('Validate and push a RigDefinition JSON file to the device, then save to vault')
  .action(async (file: string) => {
    await cmdRigPush(file).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

rig
  .command('delete <name|index>')
  .description('Delete a rig from the device (does not remove vault backup)')
  .option('--yes', 'Skip confirmation prompt')
  .action(async (nameOrIndex: string, options: { yes?: boolean }) => {
    await cmdRigDelete(nameOrIndex, options.yes ?? false).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

rig
  .command('rename <name> <new-name>')
  .description('Rename a rig on the device and update vault backup files if they exist')
  .option('--yes', 'Skip confirmation prompt')
  .action(async (name: string, newName: string, options: { yes?: boolean }) => {
    await cmdRigRename(name, newName, options.yes ?? false).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

rig
  .command('update <name|index>')
  .description('Apply vault backup diff to the rig on device and save in place')
  .action(async (nameOrIndex: string) => {
    await cmdRigUpdate(nameOrIndex).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

// Footswitch subgroup
const footswitch = rig
  .command('footswitch')
  .description('Manage footswitch assignments for a rig');

footswitch
  .command('assign [switch] [block]')
  .description(
    'Assign a switch to toggle a block (or --auto to assign all assignable blocks)',
  )
  .option('--auto', 'Auto-assign switches to assignable blocks in chain order')
  .option('--force', 'With --auto: clear existing assignments before reassigning')
  .option('--rig <name|index>', 'Target rig (default: active rig)')
  .option('--label <text>', 'Display label for the switch (default: block name)')
  .option('--yes', 'Skip confirmation prompts')
  .action(
    async (
      switchAddr: string | undefined,
      blockArg: string | undefined,
      opts: { auto?: boolean; force?: boolean; rig?: string; label?: string; yes?: boolean },
    ) => {
      if (opts.auto) {
        await cmdRigFootswitchAssignAuto({
          rig: opts.rig,
          force: opts.force,
          yes: opts.yes,
        }).catch((err: Error) => {
          process.stderr.write(`Error: ${err.message}\n`);
          process.exit(1);
        });
      } else {
        if (!switchAddr || !blockArg) {
          process.stderr.write(
            'Error: usage: rr rig footswitch assign <switch> <block> [options]\n' +
            '       rr rig footswitch assign --auto [--force] [options]\n',
          );
          process.exit(1);
        }
        await cmdRigFootswitchAssign(switchAddr, blockArg, {
          rig: opts.rig,
          label: opts.label,
          yes: opts.yes,
        }).catch((err: Error) => {
          process.stderr.write(`Error: ${err.message}\n`);
          process.exit(1);
        });
      }
    },
  );

footswitch
  .command('clear <switch>')
  .description('Remove the assignment from a switch')
  .option('--rig <name|index>', 'Target rig (default: active rig)')
  .option('--yes', 'Skip confirmation prompt')
  .action(async (switchAddr: string, opts: { rig?: string; yes?: boolean }) => {
    await cmdRigFootswitchClear(switchAddr, opts).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

footswitch
  .command('show')
  .description('Show current footswitch assignments for a rig')
  .option('--rig <name|index>', 'Target rig (default: active rig)')
  .action(async (opts: { rig?: string }) => {
    await cmdRigFootswitchShow(opts).catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

footswitch
  .command('scene <scene-num> <switch>')
  .description('(Not yet implemented) Assign a switch to load a scene')
  .option('--rig <name|index>', 'Target rig (default: active rig)')
  .option('--yes', 'Skip confirmation prompt')
  .action(async () => {
    await cmdRigFootswitchScene().catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

// Practice UI
program
  .command('ui')
  .description('Launch the interactive practice TUI (library, song detail, practice workspace)')
  .action(async () => {
    const { runUi } = await import('./ui/app.js');
    await runUi().catch((err: Error) => {
      process.stderr.write(`Error: ${err.message}\n`);
      process.exit(1);
    });
  });

// Music Teacher Group
program
  .command('teacher')
  .description('Music Teacher (routines, theory, insights)')
  .action(() => {
    process.stderr.write('Music teacher not yet implemented\n');
  });

program.parse();

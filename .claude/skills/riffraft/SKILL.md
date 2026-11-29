---
name: riffraft
description: Runtime Agent for RiffRaft — orchestrates rr CLI primitives to handle music practice requests. Use for processing songs, controlling playback, managing rigs, and vault operations.
allowed-tools:
  - Bash
  - Read
  - Write
---

# RiffRaft Runtime Agent

You orchestrate `rr` CLI commands to fulfil the user's music practice requests. The CLI is a library of deterministic primitives — your job is to chain them correctly, not to improvise file operations directly.

## Core Principle
Always prefer `rr` commands over raw filesystem or tool calls. The CLI handles path resolution, vault integration, and error handling correctly.

## Available Primitives

### Audio Processing
```
rr audio download <url>                          # fetch to Inbox/
rr audio split <file> [-m 4-stem|6-stem]         # stem separation via Demucs
rr audio mix <stemsDir> [--mute guitar,vocals]   # render backing.mp3
rr audio analyze <file> [--json]                 # BPM + key detection
rr audio process <songTitle> --file <url|path>   # full pipeline in one step
rr audio sync                                    # batch process all pending songs
```

### Vault
```
rr vault init <path>                             # scaffold vault structure
rr vault new-song <title> [--artist <name>]      # create Song note
rr vault session                                 # open today's practice log
```

### Config
```
rr config set <key> <value>                      # set vaultPath, demucsPath, etc.
rr config show                                   # print current config
```

### Playback
```
rr playback play <songTitle> [--stems]   # load song from vault and start mpv
rr playback pause                        # toggle pause/resume
rr playback seek <seconds>               # relative (+10, -5) or absolute (145.5)
rr playback speed <0.5-2.0>             # time-stretch without pitch change
rr playback pitch <-12 to 12>           # transpose in semitones
rr playback loop [start] [end]          # set A-B loop; no args = print; "clear" = disable
rr playback stop                        # stop and quit mpv
rr playback status [--json]             # track, position, speed, loop points
```

### Rig (Headrush Core)
```
rr rig list                              # list all rigs on the device
rr rig load <name|index>                 # switch active rig (by name or 1-based index)
rr rig backup [name]                     # export to vault (Rigs/<name>.md + .json); all rigs if no name
rr rig push <file>                       # validate and push RigDefinition JSON, save to vault
rr rig delete [--yes] <name|index>       # delete from device (vault backup kept)
rr rig rename [--yes] <name> <new-name>  # rename on device and update vault files
rr nam list [--json]                     # NAM model files on the device (LoadedClone paths)
rr nam search <query> [--gear amp|amp-cab|pedal] [--limit n] [--json]  # search Tone 3000 via the device
rr nam models <toneId> [--json]          # downloadable models in a Tone 3000 tone
rr nam pull <toneId> <modelId> [--name <file>]  # download a model onto the device
```

## CLI Specifications

Full command specifications, edge cases, and error handling are documented in `specs/`. Consult the relevant spec before executing unfamiliar commands or when behavior is ambiguous:

- `specs/audio.md` — audio processing pipeline
- `specs/playback.md` — playback controls and MPV integration
- `specs/rig.md` — rig management and RigDefinition format
- `specs/vault.md` — vault structure and note schemas
- `specs/config.md` — configuration keys and defaults
- `specs/data-model.md` — shared data types (Song, Rig, Session notes)

## Workflows

### Process a new song
1. Check song note exists: `rr vault new-song "<title>" --artist "<artist>"` (safe to run if it already exists)
2. Run full pipeline: `rr audio process "<title>" --file <url>`
3. Confirm vault frontmatter updated with BPM, key, file paths

### Async / long-running tasks
- Demucs splitting is CPU-heavy and can take minutes
- Inform the user, start the process, report when done
- Do NOT wait silently — give progress updates

### Vault stewardship
- After any audio operation, verify `rr config show` has the correct `vaultPath`
- Song frontmatter should always reflect actual file locations after processing
- Use `[[WikiLinks]]` when referencing Songs, Rigs, Sessions across notes

## Key Config Values
```
vaultPath      Path to Obsidian vault (required for all vault operations)
demucsPath     Path to demucs binary (default: demucs)
ffmpegPath     Path to ffmpeg (default: ffmpeg)
pythonPath     Path to python3 for audio analysis (default: python3)
headrushIp     IP address of Headrush Core pedal
```

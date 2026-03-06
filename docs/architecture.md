# Architecture

## Overview

RiffRaft is a headless, CLI-first music practice tool. It is built around a three-layer model that separates machine-readable primitives from human-facing orchestration.

## Three-Layer Model

### Layer 1: CLI Primitives (`rr`)

The `rr` binary exposes a set of atomic, composable commands for vault management, audio processing, and playback control. Each command does one thing, produces machine-readable output on stdout, and emits human-readable status on stderr. Commands are designed to be called by scripts or agents, not by humans typing interactively.

### Layer 2: Runtime Agent

The Claude-powered riffraft agent orchestrates CLI primitives to handle music practice requests expressed in natural language. It reads vault state, calls `rr` commands in sequence, and interprets results. The CLI layer has no knowledge of the agent layer.

### Layer 3: Interfaces

External interfaces include the Obsidian vault (Markdown files with YAML frontmatter), external binaries (yt-dlp, demucs, ffmpeg, mpv), and the config and state files on disk.

## The "Improvise and Harden" Loop

Development follows an improvise-and-harden loop:

1. **Improvise** — implement a feature end-to-end in the CLI; get it working
2. **Harden** — add tests, update docs to reflect the actual behavior
3. **Absorb** — update `docs/` to match the new behavior before closing the change order

Every approved change order includes an absorption step. The `docs/` directory is the authoritative behavioral reference.

## Interface Contract

Every `rr` subcommand follows these rules:

- **No interactive prompts.** Commands never block waiting for user input.
- **stdout for data.** Machine-readable output (file paths, JSON, one-per-line lists) goes to stdout.
- **stderr for humans.** Progress messages, warnings, and confirmations go to stderr.
- **Exit codes.** Exit 0 on success, exit 1 on error, exit 2 on usage error (bad arguments).
- **`--json` flag.** Where applicable, `--json` switches stdout to a JSON object instead of human-readable text.
- **Idempotency.** Commands that create files check for existence first and return the existing path rather than failing or creating duplicates.
- **`--dry-run` flag.** Destructive or mutating commands that support `--dry-run` print what they would do without writing any files.

## Key Dependencies

| Dependency | Purpose |
|---|---|
| Commander.js | CLI framework: parses commands, options, and arguments |
| gray-matter | Parses and serializes YAML frontmatter in Markdown files |
| fs-extra | File system helpers with promise API and recursive operations |
| Handlebars | Template engine for song and session note scaffolding |
| yt-dlp | Downloads audio from URLs (YouTube, SoundCloud, etc.) |
| demucs | Splits audio into stems (drums, bass, vocals, other, guitar, piano) |
| ffmpeg | Mixes stems into a single backing track |
| mpv | Plays audio with A-B loop, speed, and pitch control via IPC |

yt-dlp, demucs, ffmpeg, and mpv are external binaries that must be installed separately. Their paths can be overridden in the config file.

## Config File

Location: `~/.config/riffraft/config.json`

The config file is a JSON object. Fields:

| Field | Type | Description |
|---|---|---|
| `vaultPath` | string | Absolute path to the Obsidian vault root |
| `demucsPath` | string | Path to the demucs binary (default: `demucs`) |
| `ffmpegPath` | string | Path to the ffmpeg binary (default: `ffmpeg`) |
| `pythonPath` | string | Path to the Python binary (default: `python3`) |
| `headrushIp` | string | Reserved for `feat_guitar_tech` |
| `openaiApiKey` | string | Reserved for future use |

## State File

Location: `/tmp/riffraft-state.json`

The state file persists information across IPC calls that mpv cannot report via its property interface. It is written by `rr playback play` and updated by `rr playback pitch`. It is deleted by `rr playback stop`.

Fields:

| Field | Type | Description |
|---|---|---|
| `active_song` | string | Vault title of the currently loaded song |
| `active_rig` | string \| null | Active rig name (set externally; null by default) |
| `pitch_ratio` | number | Current rubberband pitch scale factor (1.0 = no shift) |

The state file exists because mpv's rubberband filter does not expose a readable pitch property via IPC. The ratio is converted to semitones by `log2(ratio) * 12` when reporting status.

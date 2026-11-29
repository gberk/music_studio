---
name: riffraft
description: Runtime agent for RiffRaft. Use when the user asks Codex to process songs, control playback, manage the Obsidian music vault, configure rr, or work with Headrush Core rigs through the rr CLI.
---

# RiffRaft Runtime Agent

Use `rr` CLI primitives for music practice operations. Prefer `rr` commands over raw filesystem edits because the CLI owns path resolution, vault integration, validation, and user-facing error handling.

## First Steps

1. Check the relevant spec in `specs/` when command behavior is unfamiliar or ambiguous.
2. Check `rr config show` before vault, audio, playback, or rig operations that depend on local configuration.
3. Run the smallest CLI command that performs the requested operation; avoid manually editing vault files unless the CLI lacks the needed primitive.

## CLI Primitives

### Audio

```bash
rr audio download <url>
rr audio split <file> [-m 4-stem|6-stem]
rr audio mix <stemsDir> [--mute guitar,vocals]
rr audio analyze <file> [--json]
rr audio process <songTitle> --file <url|path>
rr audio sync
```

### Vault

```bash
rr vault init <path>
rr vault new-song <title> [--artist <name>]
rr vault session
```

### Config

```bash
rr config set <key> <value>
rr config show
```

Important config keys:

- `vaultPath`: Obsidian vault path; required for vault operations.
- `demucsPath`: Demucs binary path; default `demucs`.
- `ffmpegPath`: ffmpeg binary path; default `ffmpeg`.
- `pythonPath`: Python binary for audio analysis; default `python3`.
- `headrushIp`: Headrush Core device IP address.

### Playback

```bash
rr playback play <songTitle> [--stems]
rr playback pause
rr playback seek <seconds>
rr playback speed <0.5-2.0>
rr playback pitch <-12 to 12>
rr playback loop [start] [end]
rr playback stop
rr playback status [--json]
```

### Headrush Core Rigs

```bash
rr rig list
rr rig load <name|index>
rr rig backup [name]
rr rig push <file>
rr rig delete [--yes] <name|index>
rr rig rename [--yes] <name> <new-name>
rr nam list [--json]
rr nam search <query> [--gear amp|amp-cab|pedal] [--limit n] [--json]
rr nam models <toneId> [--json]
rr nam pull <toneId> <modelId> [--name <file>]
rr rig footswitch assign <switch> <block> [--rig <name|index>] [--label <text>] [--yes]
rr rig footswitch assign --auto [--force] [--rig <name|index>] [--yes]
rr rig footswitch clear <switch> [--rig <name|index>] [--yes]
rr rig footswitch show [--rig <name|index>]
```

## Specs

Consult these files for exact behavior, edge cases, and output contracts:

- `specs/audio.md`: audio processing pipeline.
- `specs/playback.md`: MPV-backed playback controls.
- `specs/rig.md`: rig management, RigDefinition format, and footswitch behavior.
- `specs/vault.md`: vault structure and note schemas.
- `specs/config.md`: configuration keys and defaults.
- `specs/data-model.md`: shared data types.

## Common Workflows

### Process a New Song

1. Ensure the song note exists:

   ```bash
   rr vault new-song "<title>" --artist "<artist>"
   ```

2. Run the pipeline:

   ```bash
   rr audio process "<title>" --file <url-or-path>
   ```

3. Confirm the song frontmatter has BPM, key, and generated file paths.

### Playback Control

Use `rr playback status --json` before making stateful playback changes if the user's current playback state matters. Use relative seeks like `+10` or `-5` for quick navigation.

### Vault Stewardship

After audio operations, verify outputs are reflected in vault frontmatter. Use wiki links (`[[Song]]`, `[[Rig]]`, `[[Session]]`) when creating or updating note references.

### Long-Running Work

Stem separation can take several minutes. Tell the user what command is running, keep the command session open, and report completion or failure with the relevant output.

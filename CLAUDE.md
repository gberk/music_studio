# RiffRaft — Claude Code Context

RiffRaft is a headless, CLI-first music practice tool for guitarists. The CLI is a **library of deterministic primitives** designed to be orchestrated by AI agents, mapped to hardware (foot switches, MIDI), or driven by voice. Use the `riffraft` skill (invoked as `/riffraft`) for natural-language practice requests.

## Using the riffraft skill

The `riffraft` skill translates natural language into `rr` CLI commands. Examples:

- "Practice the bridge of Neon at 75%, step up 5% each loop on the clean tone"
- "Load the fuzz rig and loop bars 32–48 at 80%"
- "Download and process Gravity by John Mayer"
- "What's the BPM and key of Neon?"

## CLI Primitives (`rr`)

All commands write data to **stdout**, status to **stderr**. Use `--json` for machine-readable output. Use `--dry-run` on destructive commands to preview what would happen.

### Vault (`rr vault`)
```
rr vault new-song <title> [--artist <name>]   # Create a Song note
rr vault session                               # Open today's practice log
rr vault read <title> [--json]                # Read song frontmatter
```

### Audio (`rr audio`)
```
rr audio process <songTitle> --file <url|path>   # Full pipeline: download → split → mix → update vault
rr audio download <songTitle> <url>              # Download to Assets/Audio/{SongName}/raw.mp3
rr audio split <songTitle> <file>                # Stem separation → Assets/Audio/{SongName}/
rr audio mix <stemsDir> [--mute <stems>]         # Build backing.mp3 from stems
rr audio migrate-assets [--dry-run]              # Migrate old Inbox/htdemucs_* layout to per-song folders
```

### Config (`rr config`)
```
rr config set <key> <value>   # e.g., vaultPath, demucsPath, ffmpegPath
rr config show                # View current config
```

## Vault & Asset Layout

Config: `~/.config/riffraft/config.json`
Vault path: set via `rr config set vaultPath`

```
{vaultPath}/
├── Songs/{Title}.md          # master record: BPM, key, tuning, rig, mastery
├── Sessions/YYYY-MM-DD.md    # practice log
├── Rigs/{Name}.md            # Headrush preset snapshot
└── Assets/Audio/{SongName}/  # one folder per song
    ├── raw.mp3               # yt-dlp download
    ├── backing.mp3           # ffmpeg mix (all non-guitar stems)
    ├── drums.wav
    ├── bass.wav
    ├── guitar.wav
    ├── vocals.wav
    └── other.wav
```

Song frontmatter keys (flat, top-level):
```yaml
title: Neon
artist: John Mayer
bpm: 102
key: Eb Minor
full_mix: Assets/Audio/Neon/raw.mp3
backing: Assets/Audio/Neon/backing.mp3
stems_dir: Assets/Audio/Neon/
```

## Key Conventions for Development

- **TypeScript strict mode** — no `any`, no implicit nulls
- **Commander.js** for all CLI commands
- **stdout = data, stderr = humans** — never mix them
- **gray-matter** for all frontmatter read/write
- Exit codes: `0` success · `1` error · `2` invalid args
- `src/lib/audio.ts` — AudioManager + `sanitizeSongTitle()`
- `src/lib/vault.ts` — VaultManager (gray-matter r/w)
- `src/lib/config.ts` — loadConfig/saveConfig

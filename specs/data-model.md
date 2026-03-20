# Data Model

The vault is an Obsidian-compatible directory tree of Markdown files. All structured data is stored as YAML frontmatter. The body of each file is unstructured Markdown for human notes.

## Vault Directory Layout

```
{vault}/
  Songs/          Song notes (one per song)
  Sessions/       Practice session notes (one per day)
  Rigs/           Guitar rig presets (Headrush Core backups)
  Assets/Audio/   Audio files organized by song name
  Inbox/          Legacy drop zone (no longer created by new commands)
  Notes/          Freeform notes
  .riffraft/
    templates/    Note templates (song.md, session.md)
    backups/      Pre-migration backups (YYYY-MM-DD/)
```

## Song Note

File path: `Songs/{Title}.md`

The title in the filename has special characters replaced with underscores. The `title` frontmatter field preserves the original.

```yaml
type: song
id: string              # UUID assigned at creation
title: string
artist: string          # defaults to "Unknown" if not provided
bpm: number             # beats per minute; 0 if analysis not yet run
key: string             # musical key (e.g. "A minor"); empty string if not yet analyzed
tuning: string          # guitar tuning (e.g. "standard"); empty string if not set
link: string            # source URL for yt-dlp download
full_mix: string        # vault-relative path to raw downloaded audio
backing: string         # vault-relative path to mixed backing track
stems_dir: string       # vault-relative path to stems directory (trailing slash)
preferred_rig: string   # name of the preferred rig preset
default_speed: number   # playback speed multiplier, 0.5–2.0; defaults to 1.0
default_transpose: number  # transposition in semitones; defaults to 0
last_practiced: string  # YYYY-MM-DD date string
mastery: number         # self-assessed mastery level, 1–5; defaults to 1
```

All fields default to empty string or 0 when a song is created. `link` is an extra field not in the base template; it is written manually or by other tools and preserved through migrations.

Audio path fields (`full_mix`, `backing`, `stems_dir`) are vault-relative paths. They are resolved against the vault root at runtime.

### Old Nested Schema

Songs created before `feat_frontmatter_simplification` may use a nested schema:

```yaml
meta:
  bpm: number
  key: string
  tuning: string
files:
  full_mix: string
  backing: string
  stems_dir: string
defaults:
  preferred_rig: string
  speed: number
  transpose: number
state:
  last_practiced: string
  mastery: number
```

`rr vault migrate` converts nested notes to the flat schema. See [vault.md](vault.md) for migration details.

## Session Note

File path: `Sessions/YYYY-MM-DD.md`

Session notes are created by `rr vault session` and updated by `rr playback status`. The flat frontmatter schema (as written by `rr playback status`):

```yaml
type: session
date: string            # YYYY-MM-DD
status: string          # "active" (set at creation)
active_song: string     # Obsidian wikilink, e.g. "[[Song Title]]"
playback_pos: number    # position in seconds at last status call
speed_percent: number   # playback speed as integer percentage (e.g. 100)
transpose_semitones: number  # pitch shift in semitones
loop_a: number | null   # A-B loop start in seconds; null if not set
loop_b: number | null   # A-B loop end in seconds; null if not set
active_rig: string      # active rig name; empty string if not set
```

`rr playback status` writes to the session note for today's date. If no session note exists yet, it creates a minimal one.

## Rig Note

File path: `Rigs/{Name}.md`

Rig notes are created and updated by `rr rig backup` and `rr rig push`. The `preferred_rig` field in song notes and the `active_rig` field in session notes reference rig names by the base filename (without `.md`).

```yaml
---
type: rig
name: string          # rig name as it appears on the device
device: "Headrush Core"
routing: string       # routing mode name (e.g. "S", "SPS-1", "Vocal")
backed_up: string     # YYYY-MM-DD date of last backup
data: string          # vault-relative path to the RigDefinition JSON file
---
```

The body is left empty for the user to annotate.

A companion JSON file is saved alongside each rig note at `Rigs/{Name}.json`. It contains the full `RigDefinition` for the rig (see [rig.md](rig.md)).

If a rig note already exists when a backup or push runs, the frontmatter fields (`name`, `routing`, `backed_up`, `data`) are updated and the JSON overwritten. The note body is preserved.

**Note on block parameter values:** The `RigDefinition` JSON stores block parameters in
device-internal units, not the UI display units shown in the Headrush interface. Values may
appear to be outside the documented Hz/dB/ms ranges — this is expected and correct. Do not
modify these values manually unless you know the internal unit representation.

## Audio Assets

Audio files are stored under `Assets/Audio/{SongName}/` where `{SongName}` is the song title with characters illegal on common filesystems removed (slashes, colons, asterisks, etc.) and whitespace normalized.

Standard layout for a processed song:

```
Assets/Audio/{SongName}/
  raw.mp3         Raw downloaded audio (output of yt-dlp)
  drums.wav       Drum stem (output of demucs)
  bass.wav        Bass stem
  vocals.wav      Vocal stem
  other.wav       Other instruments stem
  guitar.wav      Guitar stem (6-stem model only)
  piano.wav       Piano stem (6-stem model only)
  backing.mp3     Mixed backing track (output of ffmpeg)
```

Stem file extensions vary by demucs version but are typically `.wav`. The mix command searches for stems by name with `.mp3`, `.wav`, and `.flac` extensions.

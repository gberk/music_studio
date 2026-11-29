# Audio

```
rr audio download <songTitle> <url>
rr audio split [--model 4-stem|6-stem] [--force] <songTitle> <file>
rr audio mix [--mute <stems>] <stemsDir>
rr audio analyze [--json] <filePath>
rr audio process [--file <path>] [--model <model>] [--mute <stems>] [--force] [songTitle]
rr audio batch [--model <model>] [--mute <stems>] [--force] <url|title=url...>
rr audio sync
rr audio migrate-assets [--dry-run]
```

Audio commands manage downloading, stem separation, mixing, and analysis. All audio files are stored under `Assets/Audio/{SongName}/` in the vault. The song name in the directory path has filesystem-unsafe characters removed and whitespace normalized.

## `rr audio download <songTitle> <url>`

Downloads audio from a URL into the vault using yt-dlp.

**Arguments:**
- `<songTitle>` — vault song title; determines the output directory name
- `<url>` — any URL supported by yt-dlp (YouTube, SoundCloud, etc.)

**Requires:** `yt-dlp` in PATH (or configured via `demucsPath` in config)

**stdout:** absolute path of the downloaded file

**stderr:** progress messages from yt-dlp; `Downloading <url> → <path>...`

**Exit codes:**
- 0 — success
- 1 — download failed or output file not found after download

**Output path:** `Assets/Audio/{SongName}/raw.mp3`

**yt-dlp flags used:** `--extract-audio --audio-format mp3 --audio-quality 0 --no-playlist`

**Notes:**
- Creates the song directory if it does not exist.
- If `raw.mp3` already exists, yt-dlp overwrites it.

## `rr audio split [--model 4-stem|6-stem] [--force] <songTitle> <file>`

Separates an audio file into individual stems using demucs.

**Arguments:**
- `<songTitle>` — vault song title; determines the output directory
- `<file>` — absolute or relative path to the audio file to split

**Options:**
- `--model 4-stem|6-stem` — demucs model to use; default: `4-stem`
  - `4-stem` uses the `htdemucs` model (drums, bass, vocals, other)
  - `6-stem` uses the `htdemucs_6s` model (drums, bass, vocals, other, guitar, piano)
- `--force` — overwrite existing stem files; default: false

**Requires:** `demucs` in PATH (or configured via `demucsPath` in config)

**stdout:** absolute path of the stems directory (`Assets/Audio/{SongName}/`)

**stderr:** progress messages; `Splitting <file> with <model> → <dir>...`; `Stems ready in <dir>`

**Exit codes:**
- 0 — success
- 1 — demucs exited with a non-zero code, or no output found

**Output path:** `Assets/Audio/{SongName}/` — stems are placed directly in the song directory (not in demucs's default nested `{model}/{trackName}/` layout)

**Notes:**
- Uses a temporary `.demucs_staging/` subdirectory to capture demucs output, then flattens the stems into the song directory. The staging directory is always removed after the run.
- Without `--force`, existing stem files are skipped with a warning on stderr.
- The most recently modified track directory is used when multiple track directories exist in the staging area.

## `rr audio mix [--mute <stems>] <stemsDir>`

Mixes stem files into a single `backing.mp3` using ffmpeg.

**Arguments:**
- `<stemsDir>` — absolute path to the directory containing stem files (typically `Assets/Audio/{SongName}/`)

**Options:**
- `--mute <stems>` — comma-separated list of stem names to exclude from the mix (e.g. `guitar,vocals`)

**Requires:** `ffmpeg` in PATH (or configured via `ffmpegPath` in config)

**stdout:** absolute path of the output file

**stderr:** progress messages; stem count and muted stems; `Mix complete.`

**Exit codes:**
- 0 — success
- 1 — no stems found, or ffmpeg failed

**Output path:** `{stemsDir}/backing.mp3`

**Notes:**
- Looks for stems named `drums`, `bass`, `vocals`, `other`, `guitar`, `piano` with extensions `.mp3`, `.wav`, or `.flac` (in that order of preference).
- Uses ffmpeg's `amix` filter with `duration=first` and `dropout_transition=2`.
- Overwrites any existing `backing.mp3` in the directory.
- Exits 1 if no unmuted stem files are found.

## `rr audio analyze [--json] <filePath>`

Detects the BPM and musical key of an audio file using librosa.

**Arguments:**
- `<filePath>` — path to the audio file to analyze

**Options:**
- `--json` — output result as JSON to stdout instead of human-readable text

**Requires:** Python 3 with `librosa` and `numpy` installed (binary path configured via `pythonPath`)

**stdout:**
- Without `--json`: `BPM: <number>, Key: <string>`
- With `--json`: `{"bpm":<number>,"key":"<string>"}`

**stderr:** `Analyzing...`; warnings if Python is unavailable or analysis fails

**Exit codes:**
- 0 — always (failures are soft; defaults `{ bpm: 0, key: "Unknown" }` are returned)
- 1 — file not found

**Notes:**
- Delegates to `scripts/analyze.py` via a child process.
- If the Python binary is not found, or if the script exits non-zero, or if its output cannot be parsed, the command returns `{ bpm: 0, key: "Unknown" }` with a warning on stderr rather than failing.

## `rr audio process [--file <path>] [--model <model>] [--mute <stems>] [--force] [songTitle]`

Runs the complete audio processing pipeline for a song in one call.

**Arguments:**
- `[songTitle]` — vault song title; if omitted, `--file` must be a URL and the title is read with `yt-dlp --print "%(title)s" --no-playlist <url>`

**Options:**
- `--file <path>` — input audio file path or URL (required); if the value starts with `http`, the file is downloaded first via yt-dlp
- `--model <model>` — demucs model; default: `6-stem`
- `--mute <stems>` — stems to mute in the backing track; default: `guitar,vocals`
- `--force` — overwrite existing stems

**Requires:** song note to exist in vault when `[songTitle]` is supplied; yt-dlp (if URL or deriving title), demucs, Python/librosa, ffmpeg

**stdout:** JSON object:
```json
{
  "title": "SongName",
  "stemsDir": "/absolute/path/to/Assets/Audio/SongName",
  "backingPath": "/absolute/path/to/Assets/Audio/SongName/backing.mp3"
}
```

**stderr:** progress messages from each stage

**Exit codes:**
- 0 — success
- 1 — config not found, song not found in vault, or `--file` not provided

**Pipeline:**
1. Resolve title — if `[songTitle]` is omitted, read the remote title and create a Song note with `artist: "Unknown"` if needed
2. Download — if `--file` is a URL, download via yt-dlp to `Assets/Audio/{SongName}/raw.mp3`
3. Split — separate audio into stems using demucs
4. Analyze — detect BPM and key using librosa
5. Mix — sum unmuted stems into `backing.mp3`
6. Update vault — write to song frontmatter: `bpm`, `key`, `full_mix` (vault-relative path to input), `backing` (vault-relative path to backing), `stems_dir` (vault-relative path to stems directory), and `link` for URL inputs

**Notes:**
- All five stages always run in sequence. There is no way to skip individual stages via `process`; use the individual subcommands instead.
- Analysis failures (Python not available) produce `bpm: 0, key: "Unknown"` in the vault rather than aborting the pipeline.
- When `[songTitle]` is supplied and the Song note does not exist, the command exits 1. Auto-creation only happens when the title is derived from a URL.

## `rr audio batch [--model <model>] [--mute <stems>] [--force] <url|title=url...>`

Processes multiple URLs sequentially by invoking the same one-song workflow used by `rr audio process`.

**Arguments:**
- `<url|title=url...>` — one or more URLs supported by yt-dlp; use `Title=https://...` to provide a custom title for an item

**Options:**
- `--model <model>` — demucs model; default: `6-stem`
- `--mute <stems>` — stems to mute in the backing track; default: `guitar,vocals`
- `--force` — overwrite existing stems

**stdout:** JSON summary object:
```json
{
  "processed": 2,
  "succeeded": 1,
  "failed": 1,
  "results": [
    {
      "url": "https://example.test/song",
      "title": "SongName",
      "status": "succeeded",
      "stemsDir": "/absolute/path/to/Assets/Audio/SongName",
      "backingPath": "/absolute/path/to/Assets/Audio/SongName/backing.mp3"
    }
  ]
}
```

**stderr:** progress from each `rr audio process` run and per-track errors

**Exit codes:**
- 0 — all URLs succeeded
- 1 — config not found or one or more URLs failed

**Notes:**
- The URL argument list is the queue. There is no persistent queue file or database.
- Items without an explicit title derive the title with `yt-dlp`; items written as `Title=URL` pass the title to `rr audio process`.
- A failure for one URL is recorded in the summary and does not stop later URLs.

## `rr audio sync`

Scans all song notes for songs that have a `link` field but no backing track, and processes each one.

**stdout:** nothing (all output on stderr)

**stderr:** count of songs found; per-song progress; errors for failed songs

**Exit codes:**
- 0 — always (per-song errors are logged but do not set the exit code)
- 1 — config not found

**Notes:**
- A song is considered to need syncing if it has a non-empty `link` (or nested `meta.link`) and either has no `backing` field or the path in `backing` does not exist on disk.
- Uses the `6-stem` model and mutes `guitar` and `vocals` for every song.
- Handles both flat (`link`) and nested (`meta.link`) frontmatter when checking the link field.

## `rr audio migrate-assets [--dry-run]`

Migrates audio files from the old layout (`Inbox/` and `Assets/Audio/htdemucs_*/`) to the current per-song folder layout (`Assets/Audio/{SongName}/`).

**Options:**
- `--dry-run` — print what would happen without moving any files

**stdout:** nothing (all output on stderr)

**stderr:**
- Without `--dry-run`: `Moved <src> → <dest>` for each file moved; `Updated frontmatter for "<title>"` for each song updated; `Migration complete.`
- With `--dry-run`: `[dry-run] Would move <src> → <dest>` for each file; `[dry-run] Would update frontmatter for "<title>": <json>` for each song; `Dry-run complete.`

**Exit codes:**
- 0 — always
- 1 — config not found

**What it migrates:**
- `full_mix` pointing to `Inbox/` → moved to `Assets/Audio/{SongName}/raw.mp3`
- `stems_dir` pointing to `Assets/Audio/htdemucs_*/` → individual stem files moved to `Assets/Audio/{SongName}/`; `backing.mp3` included

**After migration:**
- Song frontmatter is updated with flat keys (`full_mix`, `backing`, `stems_dir`) pointing to the new locations; the old nested `files` object is removed
- Empty old demucs model directories (e.g. `htdemucs_6s/`) are removed if they are fully emptied

**Notes:**
- Skips files that already exist at the destination (does not overwrite).
- Reads both flat (`full_mix`, `stems_dir`) and nested (`files.full_mix`, `files.stems_dir`) frontmatter to find source paths.

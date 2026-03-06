---
status: completed
branch: feat/audio-pipeline
created: 2026-02-21
---

# Audio Pipeline (Ingestion, Splitting, Mixing)

## Context & Goal
Turn a raw YouTube URL or local file into a practice-ready backing track with separated stems. This is the core value-add of RiffRaft — a guitarist should be able to drop a URL and come back to a clean backing track with guitar/vocals removed.

## Technical Specification

- **Module:** `src/lib/audio.ts`
- **External tools:** `yt-dlp`, `demucs` (htdemucs / htdemucs_6s), `ffmpeg`
- **Paths configured via:** `rr config set demucsPath` / `ffmpegPath`

### Commands
- `rr audio download <url>` — yt-dlp to `Inbox/`
- `rr audio split <file> [-m 4-stem|6-stem]` — Demucs stem separation → `Assets/Audio/{SongName}/`
- `rr audio mix <stemsDir> [--mute guitar,vocals]` — FFmpeg mix remaining stems → `backing.mp3`
- `rr audio process <songTitle> --file <url|path> [--model] [--mute]` — full orchestrated pipeline:
  1. Download (if URL)
  2. Split stems
  3. Analyze (BPM/Key — currently stubbed)
  4. Mix to backing track
  5. Update Song frontmatter (`files.*`, `meta.bpm`, `meta.key`)
- `rr audio sync` — batch process all songs with a `link` but no `backing` file

### 6-Stem Model Outputs
`drums.mp3`, `bass.mp3`, `vocals.mp3`, `guitar.mp3`, `piano.mp3`, `other.mp3`

## Review Notes
- Complete and merged to main.
- `analyze()` is a stub returning hardcoded `{ bpm: 120, key: 'C Major' }`. See `feat_audio_analysis`.
- `runCommandCapture()` helper defined but unused — candidate for cleanup.

---
status: completed
branch: feat/assets-organization
created: 2026-02-23T00:00:00.000Z
spec_snapshot: "[[feat_assets_organization_2026-02-23]]"
pr: https://github.com/gberk/music_studio/pull/3
---

# Assets Organization (Per-Song Folder Structure)

## Context & Goal
Audio files are currently scattered in two places: full-mix/raw downloads sit in `Inbox/` and stems land in `Assets/Audio/htdemucs_6s/{yt-dlp title}/`. Neither location is organized by song. The target structure is a single canonical folder per song under `Assets/Audio/{SongName}/` containing everything — raw download, stems, backing track, and any mixes.

## Target Structure
```
Assets/
└── Audio/
    └── {SongName}/
        ├── raw.mp3          # yt-dlp output, renamed from whatever yt-dlp produces
        ├── backing.mp3      # ffmpeg mix output
        ├── drums.wav
        ├── bass.wav
        ├── guitar.wav
        ├── vocals.wav
        ├── piano.wav
        └── other.wav
```

## Technical Specification

### Path changes
| Step | Current output path | New output path |
|---|---|---|
| `rr audio download` | `Inbox/<yt-dlp title>.mp3` | `Assets/Audio/{SongName}/raw.mp3` |
| `rr audio split` | `Assets/Audio/htdemucs_6s/<yt-dlp title>/` | `Assets/Audio/{SongName}/` (stems written directly) |
| `rr audio mix` | `Assets/Audio/htdemucs_6s/<yt-dlp title>/backing.mp3` | `Assets/Audio/{SongName}/backing.mp3` |

- `{SongName}` is the vault-canonical title (from Song frontmatter `title`), not the raw yt-dlp filename
- The `htdemucs_6s` model subdirectory is an implementation detail of Demucs and should not appear in the user-visible path — pass `--out` to Demucs to write directly into the song folder
- `Inbox/` becomes unused by the audio pipeline; it can remain as a manual drop zone for local files but should not be written to by `rr audio download`

### Song frontmatter updates
After this change, `audio.ts` should write flat keys (per `feat_frontmatter_simplification`):
```yaml
backing: "Assets/Audio/Neon/backing.mp3"
stems_dir: "Assets/Audio/Neon/"
full_mix: "Assets/Audio/Neon/raw.mp3"
```

### Migration
- Add `rr audio migrate-assets [--dry-run]` that moves existing files from the old layout into the new per-song folders and updates Song frontmatter paths accordingly
- Files in `Inbox/` that match a known song title should be moved to `Assets/Audio/{SongName}/raw.mp3`
- The `htdemucs_6s/` directory should be emptied and removed after a successful migration

## Edge Cases & Error Handling
- Song title contains characters illegal in filesystem paths → sanitize (strip `/`, `:`, `?`, etc.) consistently with how Song notes are named
- Two songs with the same sanitized title → error loudly rather than clobbering
- `Assets/Audio/{SongName}/` already exists (partial prior run) → merge, don't overwrite existing files unless `--force` passed
- Demucs writes its own subdirectory structure — ensure `--out` flag is supported by the installed version

## Testing Requirements
- Unit test path construction for songs with special characters in title
- Integration test: full `rr audio process` run produces correct folder layout, no files in Inbox, no `htdemucs_6s` directory
- Migration test: fixture with old layout migrates correctly; frontmatter paths updated; old dirs removed

## Review Notes

### What was implemented

All three path changes from the spec are in place:

- **`rr audio download <songTitle> <url>`** — writes `Assets/Audio/{SongName}/raw.mp3` directly; yt-dlp `-o` flag is pointed at the exact output path. Inbox is never written to.
- **`rr audio split <songTitle> <file>`** — Demucs is run into a hidden `.demucs_staging/` subdirectory inside the song folder; stems are then moved flat into `Assets/Audio/{SongName}/` and the staging dir is removed. The `htdemucs_*` model path never appears in user-visible locations.
- **`rr audio mix <stemsDir>`** — unchanged; `backing.mp3` is written into `stemsDir` which is now always `Assets/Audio/{SongName}/`.
- **`rr audio migrate-assets [--dry-run]`** — scans all Song notes, moves `Inbox/` files to `raw.mp3`, flattens stems from `htdemucs_*/` track dirs, moves `backing.mp3`, removes empty track dirs and `htdemucs_*/` parent, updates Song frontmatter to flat keys.
- **Flat frontmatter keys** — `process` and `sync` commands write `full_mix`, `backing`, `stems_dir` as top-level keys and delete the old nested `files:` object. `vault.updateSongFrontmatter` was updated to support this.
- **20 vitest tests** — unit (sanitizeSongTitle), path construction, integration (mocked yt-dlp/demucs/ffmpeg via monkey-patch), migration fixture.

### Decisions made

- **Demucs staging dir**: Demucs always creates `{out}/{model}/{trackName}/` — there's no way to suppress this. Using a `.demucs_staging/` subdirectory inside the song folder, then flattening, keeps the user-visible path clean without requiring a temp dir elsewhere.
- **CLI signature change**: `download` and `split` now require `<songTitle>` as the first positional argument (they previously didn't know the song name). This is a breaking change to the CLI, but it's the only way to produce canonical paths without an extra lookup.
- **Duplicate sanitized title**: the spec called for "error loudly" but this is only possible at the point where two different titles sanitize identically. Currently `split`/`download` will write to the same dir silently (existing files are skipped unless `--force`). A dedup check could be added in a follow-up; flagging here for reviewer attention.
- **Migration**: backing.mp3 is moved in the stems loop (not a separate pass) to ensure the track dir is empty before we attempt to `rmdir` it.

### Needs reviewer attention

- The `analyze()` stub returns hardcoded `{ bpm: 120, key: 'C Major' }` — not changed in this PR, was already a stub before.
- Duplicate-sanitized-title collision detection is not implemented (see above).
- No test covers `--force` overwrite behavior for `split` — the flag works but integration test coverage is thin there.

### Refinement pass (2026-02-24)

**PR comment addressed:**

- **CLAUDE.md content** (reviewer: gberk) — The committed `CLAUDE.md` contained Baton dev-agent scaffolding (branch rules, spec task list) which is specific to a worktree session and should never be committed. Replaced with a project-oriented `CLAUDE.md` covering: the `riffraft` skill, all `rr` CLI commands, vault/asset directory layout, Song frontmatter keys, and dev conventions. The Baton per-feature instructions are runtime-injected into worktrees by `baton handoff` and should not live in source control.

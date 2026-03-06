---
status: draft
branch: feat/json-store
created: 2026-02-25
---

# JSON Backing Store (Replace Obsidian Vault for Structured Data)

## Context & Goal

All structured data currently lives in Obsidian Markdown frontmatter (gray-matter). This made sense as a starting point but everything stored there is **operational state** — song metadata, audio paths, playback config — that has no need for Obsidian's NL and linking features yet. The costs are real: gray-matter parsing on every song lookup, a full file scan to find a song by title, frontmatter schema migrations (see `feat_frontmatter_simplification`), and a vault init ceremony borrowed from the Baton toolchain rather than native to RiffRaft.

Replace markdown frontmatter with plain JSON files for all structured data. Keep session logs as plain markdown prose — no frontmatter — so they remain human- and AI-readable without a parser. The NL/vault layer can be reintroduced when the music teacher and practice design features make it genuinely useful.

## Technical Specification

### Directory structure

Default data directory: `~/.riffraft/data/` (user-configurable via `rr config set dataDir <path>`)

```
~/.riffraft/
├── config.json              # { "dataDir": "/path/to/data" }
└── data/
    ├── songs/
    │   ├── neon.json
    │   └── mary-janes-last-dance.json
    └── sessions/
        └── 2026-02-25.md   # prose only — no frontmatter
```

Song slugs are kebab-case of the title, with special characters stripped: `"Mary Jane's Last Dance"` → `mary-janes-last-dance.json`.

### Song schema (`songs/{slug}.json`)

```json
{
  "id": "uuid",
  "title": "Neon",
  "artist": "John Mayer",
  "bpm": 102,
  "key": "Eb Minor",
  "tuning": "standard",
  "backing": "Assets/Audio/Neon/backing.mp3",
  "full_mix": "Assets/Audio/Neon/raw.mp3",
  "stems_dir": "Assets/Audio/Neon/stems",
  "preferred_rig": "",
  "default_speed": 1.0,
  "default_transpose": 0,
  "last_practiced": "2026-02-25",
  "mastery": 1
}
```

All fields are optional except `id` and `title`. Audio paths are relative to `dataDir`.

### Session logs (`sessions/YYYY-MM-DD.md`)

Plain markdown prose. No frontmatter. The playback snapshot (from `writeSessionSnapshot`) is written as a readable markdown section rather than parsed YAML:

```markdown
# Practice Log - 2026-02-25

## Playback Snapshot — 21:04
- Song: Neon
- Position: 145.5s / 310.2s
- Speed: 80%
- Pitch: +1 semitone
- Loop: 30.0s → 45.0s

...
```

The agent and music teacher can read these as plain text. No gray-matter required.

### Config (`~/.riffraft/config.json`)

Add `dataDir` field alongside existing fields:

```json
{
  "dataDir": "/home/user/.riffraft/data"
}
```

If `dataDir` is not set, default to `~/.riffraft/data/` and create it on first use. Remove `vaultPath` once migration command is provided.

### Files to update

- **`src/lib/vault.ts`** — replace all gray-matter calls with `fs-extra` + `JSON.parse`/`JSON.stringify`; update `createSong` to write `.json`; update `readSong`, `updateSong`; remove `migrateSong` (no longer needed); update `createSession` to write prose-only `.md`
- **`src/lib/playback.ts`** — `readSongFrontmatter` → `readSongJson`; `writeSessionSnapshot` → `appendSessionSnapshot` (appends markdown section to session file)
- **`src/lib/audio.ts`** — replace frontmatter write calls with JSON equivalents
- **`src/index.ts`** — update config loading; rename any `vaultPath` references to `dataDir`
- **`baton_context.md`** — update Data Model section; remove gray-matter from Key Conventions

### Remove dependency

- `gray-matter` — remove from `package.json` once no files import it

### Migration command

```
rr data migrate-from-vault <vaultPath>
```

Reads existing `Songs/*.md` files, extracts frontmatter via gray-matter (one-time use in the migration script only), writes `songs/*.json` to the configured `dataDir`. Prints a summary of migrated songs. `--dry-run` supported.

## Interface Contract

**Commands affected:**
```
rr vault init <path>     → rr config set dataDir <path>   (or auto-init on first use)
rr vault new-song        → unchanged (backed by JSON now)
rr vault session         → unchanged (writes prose .md now)
rr vault migrate         → removed (superseded by rr data migrate-from-vault)
rr data migrate-from-vault <vaultPath> [--dry-run]   → new
```

All other commands (`rr playback`, `rr audio`) are unaffected at the CLI level — only their internal read/write calls change.

**Output contract for `rr data migrate-from-vault`:**
- stdout: list of song slugs written (or would be written in dry-run)
- stderr: parse failures, skipped files
- Exit codes: 0 = all succeeded, 1 = one or more failed

## Edge Cases & Error Handling

- `dataDir` not set and `~/.riffraft/data/` doesn't exist → auto-create on first `new-song` or `migrate-from-vault`
- Song slug collision (two songs with the same normalized title) → append `-2`, warn on stderr
- `migrate-from-vault`: song has no audio paths set → write JSON with empty strings, log a warning; do not skip the song
- Partial JSON write (crash mid-write) → use write-to-temp-then-rename pattern for atomicity

## Testing Requirements

- Unit test: title → slug normalization (apostrophes, accents, colons, long titles)
- Unit test: `readSongJson` returns null for unknown title; matches on `title` field not filename
- Unit test: `appendSessionSnapshot` creates session file if absent; appends correctly on second call
- Integration test: `migrate-from-vault` on fixture vault dir produces correct JSON files
- Regression: `rr playback play` still resolves audio path after migration

---

## Review Notes


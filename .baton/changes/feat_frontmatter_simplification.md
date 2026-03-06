---
status: completed
branch: feat/frontmatter-simplification
created: 2026-02-23T00:00:00.000Z
spec_snapshot: "[[feat_frontmatter_simplification_2026-02-23]]"
pr: https://github.com/gberk/music_studio/pull/2
---

# Frontmatter Simplification (Flat YAML Schema)

## Context & Goal
Song notes currently use deeply nested YAML objects (`meta:`, `files:`, `defaults:`, `state:`). This is hard to read and edit directly in Obsidian — a user eyeballing a note to check a song's key or paste in a backing track path has to dig through indented sub-keys. Flat, top-level keys are more scannable, easier to hand-edit, and work better with Dataview queries without dot-path syntax.

## Technical Specification

### New flat schema (song template)
```yaml
---
type: song
id: "{{uuid}}"
title: "{{title}}"
artist: "{{artist}}"
bpm: {{bpm}}
key: "{{key}}"
tuning: "{{tuning}}"
full_mix: ""
backing: ""
stems_dir: ""
preferred_rig: ""
default_speed: 1.0
default_transpose: 0
last_practiced: {{date}}
mastery: 1
---
```

### Fields removed / renamed
| Old path | New key | Notes |
|---|---|---|
| `meta.bpm` | `bpm` | |
| `meta.key` | `key` | |
| `meta.tuning` | `tuning` | |
| `files.full_mix` | `full_mix` | |
| `files.backing` | `backing` | |
| `files.stems_dir` | `stems_dir` | |
| `defaults.preferred_rig` | `preferred_rig` | |
| `defaults.speed` | `default_speed` | prefix avoids collision with reserved words |
| `defaults.transpose` | `default_transpose` | |
| `state.last_practiced` | `last_practiced` | |
| `state.mastery` | `mastery` | |

### Files to update
- `src/lib/vault.ts` — all frontmatter read/write calls; update field accessors
- `src/lib/playback.ts` — reads `files.backing` / `files.full_mix`; update to flat keys
- `src/lib/audio.ts` — reads/writes `files.*` after processing; update
- `.riffraft/templates/song.md` — update template
- Any Dataview queries in `Dashboard.md` / `_Dashboard.md` that use dot-path syntax

### Migration
- Add a `rr vault migrate` subcommand that rewrites all existing Song notes in-place to the new flat schema
- Dry-run mode: `rr vault migrate --dry-run` prints a diff without writing
- Back up originals to `.riffraft/backups/YYYY-MM-DD/` before rewriting

## Interface Contract

**Command signature:**
```
rr vault migrate [--dry-run]
```

**Output contract:**
- stdout: list of files rewritten (or would be rewritten in dry-run)
- stderr: errors (parse failures, write failures)
- Exit codes: 0 = success, 1 = one or more files failed

**AI Agent:**
```json
{
  "name": "rr_vault_migrate",
  "description": "Migrate all Song notes to the flat frontmatter schema",
  "parameters": {
    "type": "object",
    "properties": {
      "dryRun": { "type": "boolean", "description": "If true, print diffs without writing" }
    },
    "required": []
  }
}
```

## Edge Cases & Error Handling
- Song note has partial nesting (hand-edited) → merge gracefully; log a warning
- Unknown extra keys → preserve as-is at top level
- File not writable → skip and report to stderr; continue with others
- Template file already flat → no-op

## Testing Requirements
- Unit test: parse nested → flat conversion for each field
- Unit test: `migrate --dry-run` produces correct diff, writes nothing
- Integration test: run migrate on a fixtures directory, verify all notes read correctly afterward
- Regression: playback and audio modules still resolve file paths after migration

## Review Notes

### What was implemented
- `src/lib/vault.ts`: song template updated to flat schema; `updateSongFrontmatter` simplified (no nested-merge logic); exported `flattenSongFrontmatter()`, `isAlreadyFlat()`, `diffFrontmatter()` utilities; added `VaultManager.migrateSong()` and `migrateSongs()` with dry-run and backup support
- `src/index.ts`: `audio process` and `audio sync` updated to write flat keys (`bpm`, `key`, `full_mix`, `backing`, `stems_dir`); `rr vault migrate [--dry-run]` command added under the `vault` group
- `src/__tests__/vault-migrate.test.ts`: 28 unit, integration, and regression tests — all passing
- `src/lib/playback.ts` does not exist yet; no changes needed there
- No Dataview dashboards exist in this repo yet; no changes needed

### Decisions made
- `flattenSongFrontmatter` prefers the nested group value when both a nested group and a flat key exist for the same field (handles partially hand-edited notes gracefully)
- Unknown top-level keys are preserved as-is via spread
- Backup directory is only created when at least one song file exists and `--dry-run` is not set
- Diff output uses JSON.stringify for nested values so objects display readably

### Reviewer attention
- [ ] Confirm Dataview queries in dashboards are updated (no dashboards in repo yet)
- [x] Verify `rr vault migrate` handles Songs created before this change (covered by integration tests with fixture nested notes)
- [ ] Check if any Rig or Session templates also need flattening (out of scope per spec)

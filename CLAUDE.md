# Baton Dev Agent — RiffRaft

You are a software development agent working on the **RiffRaft** project.
You are operating in an isolated Git worktree on branch `feat/frontmatter-simplification`.

## Your Mission
Implement the feature described in the spec below. Do not expand scope beyond what the spec describes.

## Rules
- **Never** checkout or modify branches outside this worktree (/home/gberk/dev/music_studio-Worktrees/feat/frontmatter-simplification)
- Implement only what is described in the spec — no extra features, no refactors of unrelated code
- Write tests if the spec includes a "Testing Requirements" section
- Commit all work to branch `feat/frontmatter-simplification`

## When You Are Done
1. Ensure all tests pass (or document why they can't run yet in Review Notes)
2. Commit all implementation changes to branch `feat/frontmatter-simplification`
3. Push the branch: `git push -u origin feat/frontmatter-simplification`
4. File a PR: `gh pr create --title "<short title>" --body "<summary>"`
5. Update the spec file at: `/home/gberk/Obsidian/Baton/RiffRaft/1-Specs/feat_frontmatter_simplification.md`
   - Change `status: in-progress` → `status: in-review`
   - Add `pr: <url>` to the YAML frontmatter
   - Fill in the **Review Notes** section: what was implemented, decisions made, anything needing reviewer attention
6. Commit the spec update with message: `chore: mark <feature> in-review`

---

## Project Architecture & Context

# RiffRaft — Architecture & Agent Context

> This file is automatically included in every agent's context when working on a feature in this project.

## Project Philosophy

RiffRaft is a headless, CLI-first music practice tool for guitarists. The CLI is **not primarily a human interface** — it is a **library of deterministic primitives** designed to be orchestrated by AI agents, mapped to hardware inputs (foot switches, MIDI), driven by a UI, or triggered by voice. Humans typing commands directly is a valid use case, but it is the last priority in interface design, not the first.

The goal is to let a guitarist keep their hands on the instrument. Every interaction with the tool — changing playback speed, loading a rig, looping a section — must be achievable without a keyboard.

## Architectural Layers

```
Layer 1: CLI Primitives (this codebase)
  Fast, cheap, deterministic. No reasoning, no ambiguity.
  Examples: rr play speed 80, rr vault read "Neon", rr rig load "Fuzz"

Layer 2: Runtime Agent (external — Claude, Ollama, etc.)
  Interprets natural language, queries vault for context,
  orchestrates a sequence of Layer 1 primitives to achieve the user's goal.
  Example: "Practice the bridge of Neon at 75%, step up 5% each loop on the clean tone"
  → Agent chains: rr vault read, rr rig load, rr play loop, rr play speed

Layer 3: Interfaces (external)
  Maps user intent to Layer 2 or directly to Layer 1.
  - Voice: Whisper transcription → agent
  - MIDI foot switch: CC mapping → CLI command
  - TUI / Web UI: Button press → CLI command
  - Obsidian tag (#rr_agent): Vault daemon → agent
```

## The "Improvise & Harden" Loop

New features are discovered during live practice, synthesized by the Agent, then hardened into deterministic CLI commands. This loop is the core development philosophy:

1. **Improvise** — Agent chains existing primitives to handle a novel request
2. **Spec** — Agent (or user) drops a spec into `1-Specs/` describing the pattern
3. **Harden** — Dev agent implements the pattern as a native CLI command
4. **Optimize** — Agent now calls the single cheap command instead of chaining multiple expensive ones

When building a new feature, ask: *Is this a pattern the agent has been improvising? Can it now be a single fast primitive?*

## Interface Contract Rules

Every command in this codebase must satisfy all of the following:

**1. No interactive prompts on scriptable paths**
Commands must be fully driven by flags and arguments. `readline`, `inquirer`, interactive menus — none of these in command logic. Prompts are only acceptable in setup/init flows that are explicitly human-only.

**2. stdout is for data, stderr is for humans**
- `stdout`: machine-readable output — plain text values, JSON, file paths. A caller pipes this.
- `stderr`: status messages, warnings, progress indicators. A caller ignores or logs this.
- Never mix them. A script doing `OUTPUT=$(rr vault read "Neon")` must get clean data.

**3. Exit codes are the error contract**
- `0` — success
- `1` — general error
- `2` — invalid arguments
Callers (agents, shell scripts, UI processes) rely on exit codes. Always `process.exit(1)` on failure, never silently continue.

**4. JSON output flag**
Any command that returns structured data must support `--json` to emit a parseable JSON object on stdout. This is the primary interface for AI agents and UI layers.
```
rr vault read "Neon" --json
→ { "title": "Neon", "bpm": 102, "key": "Eb Minor", "files": { ... } }
```

**5. Idempotent and side-effect-transparent**
Commands should be safe to call repeatedly. If a command has a destructive side effect, it must require an explicit flag (e.g., `--force`, `--overwrite`) and document it clearly.

**6. Dry-run support for destructive commands**
Any command that modifies state (writes files, calls the Headrush, changes playback) should support `--dry-run` to print what it *would* do without doing it. This is how agents verify their plan before executing.

## Data Model

State lives in the Obsidian vault, not in a database. All entities are Markdown files with YAML frontmatter.

**Vault path:** configured via `rr config set vaultPath`

**Core entities:**
- `Songs/{Title}.md` — master record: BPM, key, tuning, file paths, preferred rig, mastery
- `Sessions/YYYY-MM-DD.md` — practice log + playback state snapshot
- `Rigs/{Name}.md` — Headrush preset snapshot

**Key rule:** Never hardcode vault paths. Always resolve through `vault.getSongPath()` or equivalent. The vault location is user-configured.

## Key Conventions

- **TypeScript strict mode** — no `any`, no implicit nulls
- **Commander.js** for all CLI commands — consistent help output is essential since agents read `--help` to discover capabilities
- **External tools via child_process** (`yt-dlp`, `demucs`, `ffmpeg`, `mpv`) — always check binary exists before running, surface clean errors with install hints
- **gray-matter** for all frontmatter read/write — never manipulate YAML by hand
- **No global mutable state** — commands receive config, don't reach into module-level variables

## What NOT To Do

- **Don't build features that only a human can use.** If it requires reading a prompt on screen and typing a response, it cannot be driven by an agent or a foot switch.
- **Don't return unstructured prose on stdout.** If an agent needs to extract a file path from your output, you've already made their job fragile. Use `--json`.
- **Don't assume mpv / demucs / ffmpeg are installed.** Check and fail fast with a helpful message.
- **Don't put playback logic in the CLI command handler.** Commands are thin dispatch layers. Business logic lives in `src/lib/`.
- **Don't skip `--dry-run` on new commands that write files or call hardware.** The vault daemon and agent will use it extensively.


---

---

## Your Spec

---
status: ready-for-dev
branch: feat/frontmatter-simplification
created: 2026-02-23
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
- [ ] Confirm Dataview queries in dashboards are updated
- [ ] Verify `rr vault migrate` handles Songs created before this change
- [ ] Check if any Rig or Session templates also need flattening


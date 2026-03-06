---
status: completed
branch: feat/vault-manager
created: 2026-02-21
---

# Vault Manager

## Context & Goal
All RiffRaft entities (Songs, Sessions, Rigs) live as Markdown files in an Obsidian vault. The Vault Manager is the data layer — it handles initialization, templating, and YAML frontmatter CRUD so all other modules have a clean, consistent interface to read and write state.

## Technical Specification

- **Module:** `src/lib/vault.ts`
- **Vault structure initialized by `rr vault init <path>`:**
  ```
  {VaultPath}/
  ├── .riffraft/templates/   # Handlebars templates
  ├── Inbox/
  ├── Notes/
  ├── Songs/
  ├── Sessions/
  ├── Rigs/
  └── Assets/Audio|Visuals|Recordings
  ```
- **Templating:** Handlebars — `song.md` and `session.md` templates
- **Frontmatter CRUD:** `gray-matter` for parse/stringify; deep merge preserves existing nested keys (`meta`, `files`)
- **Commands:**
  - `rr vault init <path>` — scaffold vault directories and templates
  - `rr vault new-song <title> [--artist <name>]` — create Song note with UUID and schema
  - `rr vault session` — create or open today's `Sessions/YYYY-MM-DD.md`

## Song Frontmatter Schema
```yaml
type: song
id: "<uuid>"
title: "..."
artist: "..."
meta:
  bpm: 0
  key: ""
  tuning: ""
files:
  full_mix: ""
  backing: ""
  stems_dir: ""
defaults:
  preferred_rig: ""
  speed: 1.0
  transpose: 0
state:
  last_practiced: YYYY-MM-DD
  mastery: 1
```

## Review Notes
- Complete and merged to main.
- `analyze()` in audio module currently returns hardcoded BPM/Key — `meta.bpm` and `meta.key` will be wrong until `feat_audio_analysis` is implemented.

---
status: completed
branch: feat/cli-foundation
created: 2026-02-21
---

# CLI Foundation & Config Manager

## Context & Goal
Establish the core CLI scaffolding and persistent global configuration so all subsequent modules have a consistent entry point and a place to store user settings (vault path, API keys, binary paths).

## Technical Specification

- **Entry point:** `src/index.ts` — Commander.js program, `rr` binary (`dist/index.js`)
- **Config module:** `src/lib/config.ts`
  - Stored at `~/.config/riffraft/config.json`
  - Fields: `vaultPath`, `headrushIp`, `openaiApiKey`, `demucsPath`, `ffmpegPath`
  - `loadConfig()` / `saveConfig()` helpers
- **Commands:**
  - `rr config set <key> <value>`
  - `rr config show`
- Build: TypeScript → `dist/` via `tsc`, ES Modules

## Review Notes
- Complete and merged to main.

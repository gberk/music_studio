---
status: draft
branch: feat/vault-daemon
created: 2026-02-23
---

# Vault Daemon (Tag-Driven Watcher)

## Context & Goal
Instead of requiring the user to type CLI commands, RiffRaft should watch the Obsidian vault for intent signals — hashtags and frontmatter changes written by the user (or the Runtime Agent) — and execute the corresponding pipelines automatically. This makes Obsidian the command center: the user writes a note, adds `#rr_track`, and comes back to a processed song.

## Technical Specification

- **New files:** `src/daemon/watcher.ts`, `src/daemon/queue.ts`, `src/daemon/dispatcher.ts`
- **Command:** `rr watch` — starts the daemon (foreground; intended to run in tmux or as a systemd service)

### Tag Protocol
| Tag | Pipeline Triggered |
|---|---|
| `#rr_track` | Download audio from `URL:` field in note → update frontmatter |
| `#rr_separate` | Run Demucs stem separation on `files.full_mix` |
| `#rr_backing` | Mix stems into `backing.mp3` (muting guitar/vocals by default) |
| `#rr_analyze` | Run BPM/key analysis, update `meta.bpm` / `meta.key` |
| `#rr_agent` | Pass the entire note to the LLM Agent for natural language interpretation |

Tags are consumed (removed from the file) after the pipeline completes. Status callouts are written back inline:
```markdown
> [!info] RiffRaft: Splitting audio (45%)...
> [!success] RiffRaft: Backing track ready → [[Assets/Audio/Neon/backing.mp3]]
```

### Watcher (`src/daemon/watcher.ts`)
- `chokidar` watching `Songs/` and `Sessions/` for `change` events
- Debounce: 1500ms to avoid firing mid-keystroke
- On change: parse frontmatter + body, extract tags, dispatch to queue

### Task Queue (`src/daemon/queue.ts`)
- Priority queue; heavy GPU tasks (Demucs) serialized — max 1 concurrent
- Other tasks (download, mix, analyze) allow up to 3 concurrent
- On completion: remove tag from file, write status callout

### Agent Interface (`src/daemon/dispatcher.ts`)
- For `#rr_agent`: send note content + available `rr` tool schemas to LLM
- Configurable provider via `rr config set openaiApiKey` (or local Ollama endpoint)

## Edge Cases & Error Handling
- Vault file locked by Obsidian during write → retry with backoff
- Pipeline failure → write `> [!error] RiffRaft: ...` callout, do NOT remove tag (allows user to fix and retry)
- Multiple tags in same note → execute in dependency order (track → separate → backing)
- `#rr_agent` with ambiguous request → LLM should write a clarifying question back into the note

## Testing Requirements
- Unit test tag parser (extract tags, detect URL field)
- Test queue concurrency limits
- Test status callout writer (must not corrupt existing note body)

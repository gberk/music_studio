---
status: draft
branch: feat/music-teacher
created: 2026-02-23
---

# Music Teacher (Practice Routines & Theory Assistant)

## Context & Goal
The Music Teacher turns RiffRaft from a tool into a coach. It analyzes Session logs to surface mastery trends, generates structured practice routines, and answers music theory questions with full context from the vault — knowing what songs the user is learning, their key, tuning, and difficulty level.

## Technical Specification

- **Module:** `src/lib/teacher.ts` (new file — replaces stub in `src/index.ts`)
- **LLM provider:** Configurable — OpenAI via `rr config set openaiApiKey` or local Ollama endpoint

### Commands
```bash
rr practice routine [--duration 45m]   # Generate a timestamped practice plan
rr practice stats                       # Analyze session logs, show mastery trends
rr theory ask "<question>"              # RAG-powered theory Q&A using vault context
```

### Practice Routine Generator
- Reads active songs from `Songs/` (sorted by `state.mastery` ascending — lowest mastery first)
- Reads recent `Sessions/` logs for time-on-song data
- Generates a plan like:
  ```
  45-min Practice Plan — 2026-02-23
  ├── 5m   Warm-up scales (Eb Minor)
  ├── 10m  Ear training
  ├── 15m  Neon — bridge transition (mastery: 2/5)
  └── 15m  Little Wing — intro riff (mastery: 1/5)
  ```
- Writes plan to `Sessions/YYYY-MM-DD.md` under a `## Today's Routine` section

### Theory Assistant (RAG)
- Context window includes:
  - Active song's frontmatter (key, BPM, tuning)
  - Contents of `Notes/` folder (user's theory notes)
  - Song markdown body (user's own annotations)
- Example: `rr theory ask "What modes work over the chord progression in Neon?"`
- LLM receives song key, any chord info from the note body, and relevant theory notes

### Progress Insights (`rr practice stats`)
- Parse all `Sessions/YYYY-MM-DD.md` files
- Extract `snapshot.active_song` history
- Calculate time-on-song and mastery delta over time
- Output a summary table (terminal) or write to `Notes/Progress.md`

## Agent Skill Specification
```json
{
  "name": "rr_theory_ask",
  "description": "Ask a music theory question with full vault context",
  "parameters": {
    "question": { "type": "string" },
    "songTitle": { "type": "string", "description": "Optional: scope context to this song" }
  }
}
```

## Edge Cases & Error Handling
- No sessions logged yet → graceful message, suggest starting with `rr vault session`
- LLM API key not configured → prompt user to run `rr config set openaiApiKey`
- Theory question outside vault context → LLM should answer from general knowledge but note lack of vault context

## Testing Requirements
- Test session log parser for mastery trend calculation
- Test routine generator with fixture song/session data
- Test RAG context assembly (correct frontmatter fields included)

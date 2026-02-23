# Baton Dev Agent — RiffRaft

You are a software development agent working on the **RiffRaft** project.
You are operating in an isolated Git worktree on branch `feat/audio-analysis`.

## Your Mission
Implement the feature described in the spec below. Do not expand scope beyond what the spec describes.

## Rules
- **Never** checkout or modify branches outside this worktree (/home/gberk/dev/music_studio-Worktrees/feat/audio-analysis)
- Implement only what is described in the spec — no extra features, no refactors of unrelated code
- Write tests if the spec includes a "Testing Requirements" section
- Commit all work to branch `feat/audio-analysis`

## When You Are Done
1. Ensure all tests pass
2. Update the spec file at: `/home/gberk/Obsidian/Baton/RiffRaft/1-Specs/feat_audio_analysis.md`
   - Change `status: in-progress` → `status: in-review`
   - Fill in the **Review Notes** section with a brief summary of what was implemented, any decisions made, and anything that needs the reviewer's attention
3. Commit the updated spec file as part of your final commit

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
branch: feat/audio-analysis
created: 2026-02-23
---

# Audio Analysis (BPM & Key Detection)

## Context & Goal
`audio.analyze()` currently returns hardcoded values (`bpm: 120, key: 'C Major'`), which means every song in the vault has wrong metadata. Real detection unlocks the vault as a meaningful music database: the Music Teacher can build key-appropriate practice routines, the metronome can sync to the song's actual tempo, and the theory assistant can give contextually correct answers.

This feature adds a standalone `rr audio analyze` command and replaces the stub with a real implementation using a Python/librosa subprocess, with a graceful fallback if Python is unavailable.

## Technical Specification

### New CLI command
Add `rr audio analyze <filePath>` to `src/index.ts`, backed by the existing `audio.analyze()` method in `src/lib/audio.ts`.

### Implementation — `src/lib/audio.ts`
Replace the stub body of `analyze(filePath)` with a Python subprocess call:

1. Resolve the configured Python path via `loadConfig()` (`config.pythonPath`, default `python3`)
2. Spawn `python3 scripts/analyze.py <filePath>` via `child_process`
3. Parse the JSON written to stdout: `{ "bpm": number, "key": string }`
4. On any failure (non-zero exit, missing binary, parse error) fall back to `{ bpm: 0, key: 'Unknown' }` and emit a warning to stderr

### New file — `scripts/analyze.py`
```python
import sys, json
import librosa
import numpy as np

def estimate_key(y, sr):
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    chroma_mean = np.mean(chroma, axis=1)
    keys = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
    major_profile = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88]
    minor_profile = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17]
    best, best_score = 'C Major', -1
    for i, key in enumerate(keys):
        major = np.corrcoef(chroma_mean, np.roll(major_profile, i))[0,1]
        minor = np.corrcoef(chroma_mean, np.roll(minor_profile, i))[0,1]
        if major > best_score: best, best_score = f'{key} Major', major
        if minor > best_score: best, best_score = f'{key} Minor', minor
    return best

y, sr = librosa.load(sys.argv[1])
tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
key = estimate_key(y, sr)
print(json.dumps({"bpm": round(float(tempo)), "key": key}))
```

### Config
- `rr config set pythonPath /usr/bin/python3` — override Python binary path (default: `python3`)
- Install: `pip install librosa numpy`

### Integration with `rr audio process`
The `audio process` pipeline already calls `audio.analyze()` — no changes needed there. The new standalone command just exposes the same method directly.

## Interface Contract

**Command signature:**
```
rr audio analyze <filePath> [--json]
```

**Output contract:**
- stdout: `BPM: 102, Key: Eb Minor` (human), or JSON with `--json`
- stderr: progress (`Analyzing...`), warnings (`librosa not found, returning defaults`)
- Exit codes: 0 = success (including fallback), 1 = file not found or unreadable

**JSON mode:**
```json
{ "bpm": 102, "key": "Eb Minor" }
```

**AI Agent:**
```json
{
  "name": "rr_audio_analyze",
  "description": "Detect the BPM and musical key of an audio file",
  "parameters": {
    "type": "object",
    "properties": {
      "filePath": { "type": "string", "description": "Absolute path to the audio file" }
    },
    "required": ["filePath"]
  }
}
```

**UI / Other interfaces:**
- UI: Runs automatically after stem splitting; results populate the BPM and Key fields in the song editor — no manual trigger needed
- Hardware: Not directly triggered; analysis is always async/background

## Edge Cases & Error Handling
- `filePath` does not exist → exit 1, clear message to stderr
- `python3` not found → fall back to `{ bpm: 0, key: 'Unknown' }`, warn to stderr with `pip install librosa`
- `librosa` not installed → same fallback as above
- Corrupt or unsupported audio format → librosa raises an exception; catch subprocess stderr, fall back gracefully
- Very short audio clips (< 5s) → BPM detection unreliable; warn to stderr but still return best guess

## Testing Requirements
- Unit test: known audio fixture with fixed BPM (e.g. 120 BPM sine-wave click track) → assert correct BPM returned
- Unit test: Python unavailable (mock `child_process` to fail) → assert fallback `{ bpm: 0, key: 'Unknown' }` returned without throwing
- Unit test: `--json` flag → assert stdout is valid JSON matching schema
- Integration test: `rr audio analyze <real-mp3>` exits 0 and returns plausible values

## Review Notes
(To be filled during review phase)
- [ ] BPM accuracy acceptable on real-world test tracks?
- [ ] Key detection accurate enough to be useful, or should we surface confidence score?
- [ ] Should fallback return `bpm: 0` or omit the field entirely?
- [ ] **Flat key notation:** The key list in `scripts/analyze.py` uses only sharps (`C#, D#, F#, G#, A#`). Conventional music notation prefers flats in many keys (e.g. `Eb Minor` not `D# Minor`, `Bb Major` not `A# Major`). The implementation should apply enharmonic conversion so output matches how a guitarist would write the key.


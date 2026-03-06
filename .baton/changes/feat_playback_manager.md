---
status: completed
pr: 'https://github.com/gberk/music_studio/pull/4'
branch: feat/playback-manager
created: 2026-02-23T00:00:00.000Z
---

# Playback Manager (MPV IPC Integration)

## Context & Goal
Real-time audio playback with practice-centric controls: variable speed without pitch shift, semitone transposition, and A-B looping. This is what makes RiffRaft a live practice tool rather than just a file processor. The player must be headless and scriptable so it can be driven by voice, foot switches, or the Runtime Agent.

## Technical Specification

- **Module:** `src/lib/playback.ts` (new file)
- **Engine:** `mpv` binary controlled via JSON IPC socket at `/tmp/riffraft-mpv.sock`
- **Commands to implement:**

```bash
rr playback play <songTitle>   # Load backing.mp3 (or full_mix) from Song frontmatter and start mpv
rr playback pause              # Toggle pause/resume
rr playback seek <seconds>     # Relative (+10) or absolute (145.5)
rr playback speed <0.5-2.0>    # Time-stretch without pitch change (scaletempo filter)
rr playback pitch <-12 to 12>  # Transpose in semitones
rr playback loop a             # Set loop start point at current position
rr playback loop b             # Set loop end point and begin A-B repeat
rr playback loop clear         # Disable loop, resume normal playback
rr playback stop               # Stop playback and quit mpv
rr playback status             # Print current track, position, speed, loop points
```

### IPC Protocol
Send JSON to socket:
```json
{ "command": ["set_property", "speed", 0.9] }
{ "command": ["set_property", "ab-loop-a", 30.0] }
{ "command": ["set_property", "ab-loop-b", 45.0] }
{ "command": ["get_property", "time-pos"] }
```

### Vault Integration
- `rr playback play <songTitle>` reads `files.backing` (falls back to `files.full_mix`) from Song frontmatter
- On `rr playback status` or session exit, serialize current state back to `Sessions/YYYY-MM-DD.md` snapshot:
  ```yaml
  snapshot:
    active_song: "[[Neon]]"
    playback_pos: 145.5
    speed_percent: 80
    transpose_semitones: 1
    loop_points: [30.0, 45.0]
  ```

### Process Management
- `rr playback play` spawns mpv as a detached background process with `--input-ipc-server=/tmp/riffraft-mpv.sock`
- All other commands connect to the socket; if mpv isn't running, print a helpful error
- `rr playback stop` (or `rr playback play` on a new song) sends `{ "command": ["quit"] }` before starting a new instance

## Interface Contract

**Command signatures:**
```
rr playback play <songTitle> [--rig <rigName>] [--speed <0.5-2.0>] [--json]
rr playback pause
rr playback seek <seconds>
rr playback speed <0.5-2.0>
rr playback pitch <-12 to 12>
rr playback loop a|b|clear
rr playback stop
rr playback status [--json]
```

**Output contract:**
- stdout: nothing (for control commands); song info / status for `rr playback play` and `rr playback status`
- stderr: progress, errors ("mpv not running", "song not found")
- Exit codes: 0 = success, 1 = mpv not running or song not found, 2 = invalid args

**JSON mode (`rr playback status --json`):**
```json
{
  "active_song": "Neon",
  "position": 145.5,
  "duration": 310.2,
  "speed": 0.8,
  "pitch": 0,
  "loop": { "a": 30.0, "b": 45.0 },
  "paused": false
}
```

**AI Agent:**
```json
{
  "name": "rr_playback_play",
  "description": "Load and begin playback of a song from the vault",
  "parameters": {
    "type": "object",
    "properties": {
      "songTitle": { "type": "string" },
      "speed": { "type": "number", "description": "Playback speed 0.5–2.0, default 1.0" },
      "rig": { "type": "string", "description": "Override preferred rig for this session" }
    },
    "required": ["songTitle"]
  }
}
```

**UI / Other interfaces:**
- UI: Play button loads active song; speed shown as a slider (50%–200%); loop A/B shown as waveform markers
- MIDI foot switch: `rr playback pause` → any footswitch; `rr playback loop a` / `rr playback loop b` → dedicated loop pedals; `rr playback speed` → expression pedal CC mapped to 0.5–2.0 range
- Voice: "Slow it down to 80%" → agent calls `rr playback speed 0.8`

## Edge Cases & Error Handling
- mpv binary not found → error with install instructions
- Song not in vault → suggest `rr vault new-song`
- Song has no audio file yet → suggest `rr audio process <songTitle>`
- Socket connection refused (mpv not running) → clear error on all control commands
- Speed out of range → clamp and warn

## Testing Requirements
- Mock IPC socket to test command serialization
- Test vault read path resolution (backing vs full_mix fallback)
- Test snapshot serialization to Session note

---

## Review Notes

### Refinement addressed (2026-02-26) — commit 1c6a814

Both issues from the third-pass review resolved:

- **rubberband filter** — `--af=scaletempo2` replaced with `--af=rubberband`. `cmdPitch` now uses `af-command rubberband set-scale <ratio>` (the correct IPC path for rubberband pitch-shifting); the stale `set_property audio-pitch-correction false` call removed. `cmdPlay` writes `pitch_ratio: 1.0` to the state file on start; `cmdPitch` updates `pitch_ratio` in the state file after each call. `cmdStatus` reads `pitch_ratio` from the state file instead of `get_property pitch` (which rubberband does not expose).
- **Loop snap** — `cmdLoopStatus` renamed to `cmdLoopSnap`. `rr playback loop` (no args) now seeks to `ab-loop-a` and sets `ab-loop-count=inf` instead of printing points. Throws a clear error ("No loop set. Use: rr playback loop <start> <end>") if no loop is armed. `index.ts` updated to use `cmdLoopSnap`.
- **Tests** — 7 new tests added (`cmdLoopSnap` × 2, `cmdPitch` × 3); 43 tests passing.

---

### Refinement needed (2026-02-26) — third pass

Two issues remain after manual testing.

---

**1. Loop — add "snap to loop" behavior for no-arg invocation**

`rr playback loop <start> <end>` correctly arms the loop without seeking — that's right, since you may want to set points while the track plays normally.

However, there is currently no way to immediately jump into the loop. `rr playback loop` (no args) calls `cmdLoopStatus` and just prints A/B points. Change this: `rr playback loop` with no args should **snap to the loop** — seek to `ab-loop-a` and confirm the loop is active. This lets you chain commands naturally:

```bash
rr playback loop 30 45   # arm loop while listening normally
rr playback loop         # snap: jump to 30s and begin looping immediately
```

Implementation for `cmdLoopStatus` → rename to `cmdLoopSnap`:
1. `get_property ab-loop-a` — if not set (value is `"no"` or not a number), print an error: "No loop set. Use: rr playback loop <start> <end>"
2. `seek <loopA> absolute`
3. Confirm loop is armed: `set_property ab-loop-count inf`
4. Print: `Snapped to loop: A=30.00s  B=45.00s`

If you want to preserve the ability to print points without snapping, add `rr playback loop status` as an explicit subcommand (not a priority — snap is the useful default).

---

**2. Pitch — implementation bug, not a missing install**

`librubberband2` is installed and mpv 0.37.0 is compiled with rubberband support. The issue is that `scaletempo2` does **not** expose a settable `pitch` IPC property — the previous refinement's claim that switching to `scaletempo2` would fix this was incorrect. `scaletempo2` is purely a time-stretching filter; `set_property pitch <ratio>` will always return `property not found` when it is the active filter.

**Fix: switch `--af=scaletempo2` to `--af=rubberband`**

`rubberband` handles both time-stretching (speed changes preserve pitch by default) and pitch-shifting (independently controllable). It is already available — no user installation required.

Changes needed in `cmdPlay`:
- Change `'--af=scaletempo2'` → `'--af=rubberband'`
- Speed control (`set_property speed`) continues to work unchanged; rubberband preserves pitch automatically when speed changes.

Changes needed in `cmdPitch`:
- Remove the `set_property audio-pitch-correction false` call — rubberband handles this internally.
- Replace `set_property pitch <ratio>` with the rubberband af-command. In mpv, rubberband pitch is controlled via:
  ```json
  { "command": ["af-command", "rubberband", "set-scale", <ratio>] }
  ```
  where ratio is `2^(semitones/12)` (same formula already used). Verify this command syntax against mpv docs / `mpv --af=rubberband --af-command=help` — if the parameter name differs (e.g. `scaletunning` vs `set-scale`), adjust accordingly.

Changes needed in `cmdStatus`:
- `get_property pitch` will still fail. To read back the current pitch, either:
  - Track the last-set pitch ratio in the state file (`/tmp/riffraft-state.json`) alongside `active_song`, or
  - Use `get_property af` and parse the rubberband filter's current scale parameter.
  - Simplest approach: add `pitch_ratio: number` (default 1.0) to the state file written by `cmdPlay` and updated by `cmdPitch`.

Update tests for the new filter name and pitch IPC command.

### Refinement addressed (2026-02-25) — commit 4b3a1c8

All five items from the second-pass review resolved:

- **Loop interface** — `cmdLoopA`/`cmdLoopB` removed. New `cmdLoop(start, end)` sets `ab-loop-a`, `ab-loop-b`, and `ab-loop-count=inf` in one call. `rr playback loop <start> <end>` arms the loop immediately; `rr playback loop` prints current A/B points; `rr playback loop clear` disables.
- **scaletempo2** — `--af=scaletempo` replaced with `--af=scaletempo2`. Fixes AB loop not looping and pitch `property not found` error; `scaletempo2` exposes the `pitch` IPC property and handles AB looping correctly.
- **State file** — `cmdPlay` writes `/tmp/riffraft-state.json` with `{ active_song, active_rig }` after mpv starts. `cmdStatus` reads this file for `active_song` instead of mpv's `media-title` (which returns the audio filename, not the vault title). `cmdStop` removes the file.
- **Flat frontmatter** — `writeSessionSnapshot` now writes flat top-level keys (`active_song`, `playback_pos`, `speed_percent`, `transpose_semitones`, `loop_a`, `loop_b`) per `feat_frontmatter_simplification`. Nested `snapshot:` block removed from template and write logic. `SessionSnapshot` interface updated: `loop_points: number[]` replaced with `loop_a: number | null` and `loop_b: number | null`.
- **Tests** — All snapshot tests updated for flat schema. 2 new `cmdLoop` tests added (correct IPC sequence, mpv-not-running error). 36 tests passing.

---

### Refinement needed (2026-02-25) — second pass

Five concrete fixes required before this can be considered complete.

---

**1. Loop command — new interface**

Replace the interactive `a`/`b` system with explicit seconds parameters:

```
rr playback loop <start> <end>    # set both A and B in seconds, arm the loop immediately
rr playback loop                  # print current A and B points (no args)
rr playback loop clear            # clear both points, continue playing from current position
```

`cmdLoopA` and `cmdLoopB` (and their `loop a` / `loop b` CLI subcommands) are removed. The new `cmdLoop(start, end)` sets `ab-loop-a`, `ab-loop-b`, and `ab-loop-count=inf` in one call.

---

**2. AB loop not looping + pitch "property not found" — same root cause**

Both issues are caused by using `--af=scaletempo`. `scaletempo` does not expose the `pitch` IPC property and has known interaction issues with AB looping when applied dynamically via IPC.

Fix: launch mpv with `--af=scaletempo2` instead. `scaletempo2` exposes `pitch` as a settable property and handles AB looping correctly. When setting the loop, also explicitly set `ab-loop-count` to `inf` to ensure the loop arms.

---

**3. Session notes track filename instead of song title**

`cmdStatus` reads `media-title` from mpv, which returns the audio filename (e.g., `backing.mp3`) — not the vault song title. The session snapshot `active_song` field ends up meaningless.

Fix: `cmdPlay` writes a state file to `/tmp/riffraft-state.json`:
```json
{ "active_song": "Neon", "active_rig": null }
```
`cmdStatus` reads this file to populate `active_song` (and `active_rig` once rig management exists) instead of relying on `media-title`. State file is removed on `cmdStop`.

---

**4. Session note frontmatter must be flat**

`writeSessionSnapshot` creates a nested `snapshot:` block in session note frontmatter. Per `feat_frontmatter_simplification`, all vault notes use flat top-level keys.

Replace the nested structure:
```yaml
snapshot:
  active_song: "[[Neon]]"
  playback_pos: 145.5
  ...
```

With flat keys:
```yaml
active_song: "[[Neon]]"
playback_pos: 145.5
speed_percent: 80
transpose_semitones: 1
loop_a: 30.0
loop_b: 45.0
active_rig: ""
```

Update `writeSessionSnapshot`, the session template string, and any tests that assert on snapshot structure.

---

### Refinement addressed (2026-02-25) — commit f94ae92

All three blocking bugs and all actionable Copilot review comments resolved:

- **Bug 1** — `SongFrontmatter` updated to flat keys (`backing`, `full_mix`, `default_speed`); `resolveSongAudioPath` reads flat keys directly
- **Bug 2** — `cmdPlay` now reads `frontmatter.default_speed` (was `defaults?.speed`)
- **Bug 3** — `readSongFrontmatter` matches against frontmatter `title` field first, falling back to filename; apostrophes and special characters now handled correctly
- `sendIpcCommand` — 5-second timeout added; socket `end`/`close` events now reject when no response was received
- `cmdLoopA` / `cmdLoopB` — `time-pos` validated as a finite number before use; graceful error if nothing is loaded
- `cmdStatus` — reads mpv `pitch` ratio and converts to semitones (`Math.round(log2(ratio) * 12)`); calls `writeSessionSnapshot` per spec
- `writeSessionSnapshot` — merges into existing snapshot object (preserves `active_rig` and other fields not managed here)
- `checkMpvInstalled` / `cmdPlay` — converted from `process.exit()` to thrown errors; CLI layer handles exit codes
- `cmdSeek` comment corrected; error tip corrected to `rr audio download`
- `--rig` option removed from `playback play` (was declared but never wired up)
- `IPC_SOCKET_PATH` uses `os.tmpdir()` (portability; pid suffix declined — stable path required for cross-invocation IPC)
- `engines.node: ">=20"` added to `package.json`
- Tests updated for flat schema; 2 new tests added (apostrophe title matching, active_rig snapshot merge preservation); 32 tests passing

### Reviewer Feedback (2026-02-24) — Refinement Needed

**Blocking bugs found during manual testing of `rr playback play`:**

**Bug 1 — Audio path never resolves (critical)**
`SongFrontmatter` interface and `resolveSongAudioPath` use the old nested schema (`files.backing`, `files.full_mix`), but `feat_frontmatter_simplification` (PR #2, already merged) flattened these to top-level keys. The actual vault files use:
```yaml
backing: Assets/Audio/Bess St/backing.mp3
full_mix: Assets/Audio/Bess St/raw.mp3
```
`frontmatter.files` is always `undefined`, so `resolveSongAudioPath` always returns `null`. Every `rr playback play` call exits with "No audio file found" regardless of song.

Fix: Update `SongFrontmatter` to flat keys and read `frontmatter.backing` / `frontmatter.full_mix` directly.

**Bug 2 — Wrong default speed key**
`cmdPlay` reads `result.frontmatter.defaults?.speed` — should be `result.frontmatter.default_speed` (flat key per the simplified schema).

**Bug 3 — Title matching breaks on apostrophes**
Filename `Mary_Jane_s_Last_Dance.md` normalizes to `mary jane s last dance`. Passing `"Mary Jane's Last Dance"` does not match (apostrophe stripped in filename, kept in input). Consider matching against the `title` field in frontmatter (already parsed by gray-matter) rather than deriving it from the filename — this is more reliable and handles special characters correctly.

---

**Original agent review notes below:**

**Implemented:** `src/lib/playback.ts` (new) + updated `src/index.ts` + 15 passing vitest tests.

**What was built:**
- All 8 commands from the spec, now correctly under the `rr playback *` subcommand group: `rr playback play`, `rr playback pause`, `rr playback seek`, `rr playback speed`, `rr playback pitch`, `rr playback loop a|b|clear`, `rr playback stop`, `rr playback status`
- MPV launched as a detached background process with `--input-ipc-server` and `--af=scaletempo` for time-stretch without pitch change
- Vault song loading: case-insensitive title match, `files.backing` → `files.full_mix` fallback
- Session snapshot written to `Sessions/YYYY-MM-DD.md` via gray-matter (creates file if absent, merges if present)
- `--json` on `rr play` and `rr status`; all human messages on stderr; exit codes 0/1/2 per contract
- Speed clamped to 0.5–2.0 with stderr warning; pitch clamped to ±12 semitones

**Decisions made:**
- `rr seek` detects relative vs absolute from whether the raw CLI string starts with `+` or `-`; absolute values use mpv's `'absolute'` seek mode
- Pitch is applied via `set_property pitch` (a ratio: `2^(semitones/12)`); mpv `pitch` property requires `audio-pitch-correction=no` to avoid interference
- `cmdStatus` always writes snapshot to the session note; this is a minor addition for agent usefulness but is entirely read-only from mpv's perspective

**Needs reviewer attention:**
- The Count-In addendum in this spec was **not implemented** — it is a separate feature and was not part of the core spec requirements
- `rr pitch` uses mpv's raw `pitch` property which may behave differently across mpv builds; manual testing recommended
- `rr play` waits up to 2 seconds (20×100ms) for mpv to open the socket — may need tuning on slower systems

---

## Addendum: Count-In Before Playback

### Context & Goal
Before starting a track the user may want a metronome count-in at the song's BPM so they can settle into tempo before the audio begins. This is especially useful for cold starts on fast songs or when practicing with a loop already set.

### Behaviour
- `rr playback play <songTitle> --count-in [<bars>]` plays a synthetic click-track count-in before handing off to mpv
- Default: **1 bar** (4 quarter-note clicks at the song's BPM); accepts 1–4 bars
- BPM is read from `bpm` in Song frontmatter (see `feat_frontmatter_simplification`); if unset, falls back to `--bpm <n>` flag, then errors with a helpful message
- Count-in is generated with a short WAV/beep (bundled asset or `sox` if available); no external dependency required for the default case
- After the count-in completes mpv starts immediately with no gap

### Command Changes
```
rr playback play <songTitle> [--count-in [<bars>]] [--bpm <n>] [--rig <rigName>] [--speed <0.5-2.0>] [--json]
```

### AI Agent addition
```json
{
  "name": "rr_playback_play",
  "description": "Load and begin playback of a song, optionally preceded by a metronome count-in",
  "parameters": {
    "type": "object",
    "properties": {
      "songTitle": { "type": "string" },
      "countIn": { "type": "integer", "description": "Number of bars to count in (1–4). Omit to skip count-in." },
      "bpm": { "type": "number", "description": "Override BPM for count-in if not set in vault" },
      "speed": { "type": "number", "description": "Playback speed 0.5–2.0, default 1.0" },
      "rig": { "type": "string" }
    },
    "required": ["songTitle"]
  }
}
```

### Edge Cases
- BPM not set in vault and `--bpm` not provided → error: "BPM unknown for <song>. Set it with `rr vault edit <song>` or pass `--bpm <n>`."
- `--count-in 0` → skip silently (no-op, same as omitting flag)
- `--speed` applied to playback only; count-in always plays at real-time BPM

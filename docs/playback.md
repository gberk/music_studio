# Playback

```
rr playback play [--speed <0.5-2.0>] [--json] <songTitle>
rr playback pause
rr playback seek <seconds>
rr playback speed <0.5-2.0>
rr playback pitch <-12 to 12>
rr playback loop [<start> <end>]
rr playback loop clear
rr playback stop
rr playback status [--json]
```

Playback commands control a detached mpv process via a Unix domain socket (IPC). All playback state (position, speed, loop points, pause state) lives in mpv. The additional state file at `/tmp/riffraft-state.json` bridges the gap for data mpv cannot report: the vault song title and the current rubberband pitch ratio.

## IPC Mechanism

mpv is launched with `--input-ipc-server=/tmp/riffraft-mpv.sock`. Commands are sent as newline-delimited JSON objects over a Unix socket connection. mpv responds with a JSON object per command. The socket path is `/tmp/riffraft-mpv.sock` (derived from `os.tmpdir()`).

All commands except `play` require mpv to already be running. If the socket does not exist or connection is refused, the command exits 1 with the message: `mpv is not running. Start playback with: rr playback play <songTitle>`

## `rr playback play [--speed <0.5-2.0>] [--json] <songTitle>`

Loads a song from the vault and starts mpv.

**Arguments:**
- `<songTitle>` — vault song title; matched case-insensitively against the `title` frontmatter field, with filename-derived title as fallback

**Options:**
- `--speed <0.5-2.0>` — initial playback speed; defaults to `default_speed` from song frontmatter, then 1.0
- `--json` — output a JSON object to stdout instead of human-readable status

**stdout:**
- Without `--json`: nothing (status on stderr)
- With `--json`: `{"song":"<title>","audio":"<absolute path>","speed":<number>}`

**stderr:**
- Without `--json`: `Playing: <title>\nFile:    <path>\nSpeed:   <speed>`

**Exit codes:**
- 0 — success
- 1 — config not found, song not found, no audio file in vault, audio file not on disk, or mpv not installed

**Audio file selection:** prefers `backing` over `full_mix`. If both are empty, exits 1.

**mpv launch flags:**
```
mpv --no-video --input-ipc-server=/tmp/riffraft-mpv.sock --speed=<n> --af=rubberband <file>
```

mpv is launched detached (`stdio: ignore`, `unref()`) so the `rr` process exits immediately after confirming the socket is open.

**Side effects:**
- If mpv is already running, it is stopped (via IPC `quit`) before the new instance starts. A 200ms delay allows the socket to be released.
- Waits up to 2 seconds (20 × 100ms polls) for mpv to open the IPC socket.
- Writes `/tmp/riffraft-state.json` with `{ active_song, active_rig: null, pitch_ratio: 1.0 }`.

## `rr playback pause`

Toggles mpv's pause state (pause → resume or resume → pause).

**stdout:** nothing

**stderr:** nothing

**Exit codes:**
- 0 — success
- 1 — mpv not running or IPC error

## `rr playback seek <seconds>`

Seeks within the current track.

**Arguments:**
- `<seconds>` — position in seconds
  - If the value starts with `+` or `-`, seeks relative to the current position
  - Otherwise, seeks to an absolute position

**Examples:**
```
rr playback seek 30        # jump to 0:30
rr playback seek +10       # jump forward 10 seconds
rr playback seek -5        # jump back 5 seconds
```

**stdout:** nothing

**stderr:** nothing

**Exit codes:**
- 0 — success
- 1 — mpv not running or IPC error
- 2 — `<seconds>` is not a valid number

## `rr playback speed <0.5-2.0>`

Sets playback speed. Speed is time-stretched without pitch change (rubberband handles the separation internally).

**Arguments:**
- `<speed>` — speed multiplier, 0.5–2.0

**stdout:** nothing

**stderr:** warning if value is clamped to range

**Exit codes:**
- 0 — success (value is clamped to 0.5–2.0 rather than rejected)
- 1 — mpv not running or IPC error
- 2 — `<speed>` is not a valid number

**Notes:**
- Values outside 0.5–2.0 are clamped with a warning rather than rejected.

## `rr playback pitch <-12 to 12>`

Transposes playback pitch in semitones without changing speed.

**Arguments:**
- `<semitones>` — integer number of semitones, -12 to 12

**stdout:** nothing

**stderr:** warning if value is clamped to range

**Exit codes:**
- 0 — success
- 1 — mpv not running or IPC error
- 2 — `<semitones>` is not a valid integer

**Notes:**
- Pitch is controlled via rubberband's `af-command set-scale` with ratio `2^(semitones/12)`.
- Values outside -12 to 12 are clamped with a warning rather than rejected.
- The resulting ratio is persisted to `/tmp/riffraft-state.json` so `rr playback status` can report it. mpv's rubberband filter does not expose a readable pitch property via IPC.

## `rr playback loop [<start> <end>]`

Manages A-B loop points. Behavior depends on arguments:

### `rr playback loop <start> <end>`

Arms the loop. Sets mpv's `ab-loop-a`, `ab-loop-b`, and `ab-loop-count=inf`.

**Arguments:**
- `<start>` — loop start point in seconds (float)
- `<end>` — loop end point in seconds (float)

**stdout:** nothing

**stderr:** `Loop set: A=<start>s  B=<end>s`

**Exit codes:**
- 0 — success
- 1 — mpv not running
- 2 — `<start>` or `<end>` is not a valid number

**Notes:**
- Does not seek. mpv continues from its current position. When playback reaches the loop end point, it wraps back to the start point.

### `rr playback loop` (no arguments)

Snaps playback to the loop start point.

**stdout:** nothing

**stderr:** `Snapped to loop: A=<start>s  B=<end or "not set">`

**Exit codes:**
- 0 — success
- 1 — no loop set (ab-loop-a not set), or mpv not running

**Notes:**
- Reads `ab-loop-a` from mpv. If not set or not a finite number, exits 1.
- Seeks to `ab-loop-a` and confirms `ab-loop-count=inf`.

### `rr playback loop clear`

Disables the A-B loop.

**stdout:** nothing

**stderr:** `Loop cleared.`

**Exit codes:**
- 0 — success
- 1 — mpv not running

**Notes:**
- Sets `ab-loop-a` and `ab-loop-b` to `"no"` in mpv, which disables A-B looping.

## `rr playback stop`

Stops playback and quits mpv.

**stdout:** nothing

**stderr:** nothing

**Exit codes:**
- 0 — success
- 1 — mpv not running or IPC error

**Side effects:**
- Sends `quit` to mpv via IPC
- Deletes `/tmp/riffraft-state.json`

## `rr playback status [--json]`

Reports current playback state.

**Options:**
- `--json` — output JSON to stdout instead of human-readable text

**stdout:**
- Without `--json`: nothing (status on stderr)
- With `--json`:
  ```json
  {
    "active_song": "Song Title or null",
    "position": 45.2,
    "duration": 240.0,
    "speed": 0.75,
    "pitch": -2,
    "loop": { "a": 30.0, "b": 60.0 },
    "paused": false
  }
  ```
  `pitch` is in semitones (integer). `loop.a` and `loop.b` are `null` when no loop is set.

**stderr (without `--json`):**
```
Song:     <title or "(unknown)">
Position: <pos>s / <duration>s
Speed:    <percent>%
Pitch:    <semitones> semitones
Loop:     A=<time>s  B=<time>s  (or "not set")
Paused:   true|false
```

**Exit codes:**
- 0 — success
- 1 — mpv not running or IPC error

**Data sources:**
- `active_song` and `pitch` — read from `/tmp/riffraft-state.json`
- `position`, `duration`, `speed`, `loop`, `paused` — queried from mpv via IPC

**Side effects:**
- If a vault path is configured and an active song is tracked in the state file, writes a snapshot to today's session note (`Sessions/YYYY-MM-DD.md`). If the session note does not exist, a minimal one is created. See [data-model.md](data-model.md) for the session note schema.
- Session snapshot write failures are non-fatal and do not affect the exit code.

## State File

Location: `/tmp/riffraft-state.json`

The state file exists because mpv's rubberband audio filter does not expose the current pitch scale as a readable IPC property. Writing the pitch ratio to a sidecar file allows `status` to report it accurately.

Fields:
- `active_song` — vault title of the playing song (not the filename); written by `play`
- `active_rig` — always `null` currently; reserved for guitar rig integration
- `pitch_ratio` — rubberband pitch scale factor; updated by `pitch`; `1.0` means no shift

The file is created by `play` and deleted by `stop`. If the file is absent when `status` runs, `active_song` is reported as `null` and pitch is reported as 0 semitones.

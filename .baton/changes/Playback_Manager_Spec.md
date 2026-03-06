# Specification: Playback Manager (MPV Integration)

**Status:** Draft **Module:** `src/lib/playback.ts` **Dependencies:** `mpv` (binary)

## 1. Overview
The Playback Manager is responsible for high-fidelity audio output with real-time manipulation. It uses `mpv` as the underlying engine, controlled via a JSON IPC socket. This allows the CLI to remain "headless" while providing a responsive interface for practice.

## 2. Core Capabilities

### 2.1 Remote Process Management
- **Lifecycle:** Start/Stop a background `mpv` instance.
- **IPC Communication:** Use a Unix socket (e.g., `/tmp/riffraft-mpv.sock`) to send commands and receive property updates (time-pos, volume, speed).

### 2.2 Practice-Centric Controls
- **Time-Stretching:** Change playback speed (0.5x to 2.0x) without affecting pitch (using `scaletempo` filter).
- **Pitch-Shifting:** Transpose the audio in semitones (useful for playing a song in Eb tuning while the recording is in E).
- **A-B Looping:** 
    - `set-loop-a`: Mark start point.
    - `set-loop-b`: Mark end point and begin loop.
    - `clear-loop`: Return to normal playback.

### 2.3 Vault Integration
- **Auto-Load:** Load the `backing.mp3` or `full_mix` path directly from a Song's YAML frontmatter.
- **State Snapshot:** Save current position, speed, and active loop points back to the current Practice Session note.

## 3. CLI Command Interface (Proposed)

```bash
rr play <songTitle>        # Load and start playback
rr pause                   # Toggle pause
rr seek <seconds>          # Relative or absolute jump
rr speed <0.5-2.0>         # Adjust tempo
rr pitch <-12 to 12>       # Transpose in semitones
rr loop a|b|clear          # Manage A-B points
rr status                  # Show current track, pos, speed
```

## 4. Implementation Details
- **IPC Protocol:** Send JSON objects: `{ "command": ["set_property", "speed", 0.9] }`.
- **Event Loop:** Monitor `mpv` events to update the "active session" in the vault in real-time.

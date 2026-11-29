# Practice UI

RiffRaft is currently CLI-first, but the long-term user experience is a hands-free practice interface for guitarists. The first UI is a terminal user interface (TUI) that preserves the existing CLI primitive model while adding a session-oriented surface that can later accept a foot switch, voice input, and richer interactive tablature.

## Design Principles

- **Library first.** The default screen is the song library so the player can choose from practicable songs before entering a session.
- **Low attention.** The player should be able to understand the current selection, song readiness, rig state, tempo, loop, and playback state at a glance from several feet away.
- **Four-button viable.** Core navigation and session actions must be reachable with a simple 4-button input. The MVP maps those inputs to keyboard keys before supporting hardware.
- **Explicit confirmation.** Hands-free and low-button input is ambiguous. The UI should show what command was received, what will happen, and whether the action succeeded.
- **Recoverable changes.** Session controls should prefer toggles, stepping, undo-like return paths, and visible state over hidden modal flows.
- **CLI-compatible.** The UI should call existing `rr` primitives where available and treat unimplemented features as planned backend contracts rather than inventing a parallel model.

## MVP Scope

The MVP is a keyboard-driven TUI. Shipped on the `UI` branch.

Included:

- Library view as the default screen
- Song list with readiness indicators (audio, stems, tab, rig)
- Song detail view for initial practice settings
- Basic playback start from a selected song
- Initial speed/tempo and pitch settings before playback
- Preferred rig load from the song detail view when available
- Device rig picker: browse rigs on the Headrush, load one, or set it as the song's preferred rig
- Headrush master tempo sync to the song's effective practice BPM
- Auto-transcribed tablature that scrolls with the playhead (monophonic by default; polyphonic/chords when a `basic-pitch`-enabled Python env is configured)
- Real tab file attachment and display, manually scrollable, taking priority over auto-transcription
- Keyboard simulation of four-button input using `z`, `x`, `c`, and `v`
- Standard keyboard navigation using arrow keys, `Enter`, and `Esc`

Deferred:

- Voice input
- Real-time stem mixing
- Hardware foot switch integration
- Rig generation from inside the TUI — available today as an external agent-driven action (the `rr_rig_generate` skill), not yet a TUI command
- Playhead-synced scrolling for real (non-transcribed) tab files, since they carry no timing data

## Information Architecture

The application is organized around three top-level areas. The TUI starts in Library.

### Library

The default area. It lists songs that can be practiced and exposes enough readiness state to choose what to work on. It should support search or filtering later, but the MVP can start with a scrollable list.

### Song Detail

A preparation area for one selected song. It lets the user review metadata, set initial practice values, and manage Headrush rig selection before entering the practice workspace.

### Practice

The focused performance area. It contains the current song, playback controls, loop state, and eventually tablature. Rig management and initial setup should stay out of this screen unless needed for immediate status or recovery.

### Setup

A less frequent area for device and input configuration: Headrush connection, foot switch mapping, voice input calibration once voice exists, vault status, and external dependency checks.

## Library View

The Library view opens on app start.

Each song row should show:

- Title
- Artist when known
- BPM and key when known
- Audio readiness: playable backing, full mix only, or no audio
- Stem readiness: none, 4-stem, or 6-stem when known
- Tablature readiness: real tab file, auto-transcribed, or none
- Preferred rig name when set
- Last practiced date and mastery when available

The MVP can treat a song as practicable when it has either a `backing` or `full_mix` audio path that resolves to an existing file. Songs without playable audio can remain visible but should be clearly marked unavailable.

At narrow terminal widths, lower-priority columns (readiness badges, BPM/key, last-practiced) drop progressively rather than wrapping — the title and primary audio-readiness badge are always shown.

### Library Input

Four-button mapping in Library:

| Input | Keyboard | Press |
|---|---|---|
| Button 1 | `z` | Move selection up |
| Button 2 | `x` | Move selection down |
| Button 3 | `c` | Select current song / confirm |
| Button 4 | `v` | Unmapped in MVP; reserved for search, voice, or context actions |

Standard keyboard mapping:

- `ArrowUp` moves selection up.
- `ArrowDown` moves selection down.
- `Enter` selects the current song.
- `Esc` moves back to the previous screen when applicable.
- Double `Esc` returns to the Library from deeper screens.

When the selected song is unavailable for playback, selecting it opens the Song Detail view rather than failing silently.

## Song Detail View

The Song Detail view is the preparation surface for a selected song. It should avoid cluttering the Practice view with setup actions.

It should show:

- Title and artist
- BPM, key, tuning, and mastery
- Playback readiness and audio paths in user-friendly form
- Stem readiness
- Preferred rig and current Headrush availability
- Initial speed as a percentage
- Effective tempo when BPM is known
- Initial pitch transposition in semitones

MVP actions:

- Start practice
- Change initial speed in fixed steps, initially 5%
- Set initial speed back to 100%
- Change pitch in semitone steps
- Reset pitch to 0
- Load preferred rig when one is set
- Open a device rig picker: browse all rigs on the Headrush, load one directly, or mark it as this song's preferred rig
- Sync the Headrush master tempo to the song's effective practice BPM (song BPM × current speed)
- Return to Library

Later actions:

- Generate a rig for the song
- Rebuild or choose a stem mix
- Attach or choose tablature from within the TUI (currently done via `rr tab <song> --set <file>` or `rr audio transcribe`, outside the TUI)

Selecting **Start practice** re-reads the selected song from the database and disk before staging speed/pitch and starting playback, so a transcription or tab attached after the TUI launched is picked up without a restart. If playback cannot start, the UI remains on Song Detail and shows the error.

## Practice Workspace

The Practice workspace should fit on one screen whenever possible and avoid setup controls that are better handled before playback.

### Persistent Status

The top-level status should always show:

- Active song title and artist
- Current rig name, or a clear "no rig loaded" state
- Playback state: stopped, playing, paused
- Position and duration
- Current speed as a percentage
- Current pitch transposition in semitones
- Current loop points, if set
- Current tempo/BPM when known
- Input status: current mode, last command, confirmation needed, or error

### Main Content

The center of the screen shows tablature when available, otherwise a placeholder pointing at how to generate or attach it.

Two tablature sources, in priority order:

1. **Real tab file** — attached via `rr tab <song> --set <file>`, or auto-discovered as `tab.txt`/`tab.md` next to the song's audio. Plain text/markdown, rendered as-is with manual `j`/`k` scrolling. No timing metadata, so it cannot scroll with the playhead.
2. **Auto-transcribed tab** — generated by `rr audio transcribe <song>` into `notes.json`, rendered as a scrolling 6-string window that tracks the playhead. Monophonic by default (single dominant pitch per note); polyphonic (real chords) when the configured transcription Python environment has `basic-pitch` installed.

Tablature behavior:

- Auto-transcribed tab scrolls with playback position and highlights the current playhead; real tab files scroll manually
- Fret assignment for auto-transcribed notes is neck-position-aware — consecutive notes bias toward the previous note's fret so a line stays in one area rather than jumping across positions
- Provides a fallback state when no tab is available, naming the command to generate or attach one

Deferred: jumping to sections/measures by metadata, keeping the current measure visible during loops, playhead sync for real tab files.

### Bottom Control Strip

The bottom strip should expose the most important session actions with stable positions:

- Play/pause
- Rewind or snap to loop start
- Set/clear loop
- Speed/tempo control

Rig management and stem mix editing are not primary Practice actions in the MVP. The Practice view can show rig and stem status, but setup and selection belong in Song Detail until there is a clear hands-free performance workflow for them.

## Hands-Free Control Model

The hands-free model should use modes so four buttons can cover more than four commands without becoming unpredictable. The MVP uses keyboard input to simulate the future four-button device.

### MVP Keyboard Adapter

The four simulated inputs are:

| Button | Keyboard |
|---|---|
| 1 | `z` |
| 2 | `x` |
| 3 | `c` |
| 4 | `v` |

The same TUI also supports arrow keys, `Enter`, and `Esc` so it remains usable without the simulated foot switch mapping.

### Default Practice Mode: Transport

Recommended initial mapping:

| Input | Keyboard | Press | Hold |
|---|---|---|---|
| Button 1 | `z` | Play/pause | Stop |
| Button 2 | `x` | Rewind 5 seconds | Snap to loop start |
| Button 3 | `c` | Set loop point / complete loop | Clear loop |
| Button 4 | `v` | Return to Song Detail | Open action mode later |

Loop point behavior:

- First press of button 3 sets loop A at the current playback position.
- Second press sets loop B and enables looping.
- Pressing button 3 again while a loop is active snaps to loop start.
- Holding button 3 clears the loop.
- If loop B would be before loop A, the UI should either swap points or reject with a clear message. The preferred behavior is to reject and ask the user to set B after A.

Additional keyboard-only bindings not mapped to the four-button model (used less often, or need modifier/shift keys the hardware switch won't have): `←/→` seek, `↑/↓` speed, `[`/`]` pitch, `0` full speed, `h` half speed, `r` restart, `b` sync Headrush tempo to the current effective BPM, `j`/`k` scroll a real tab file, `Esc`/`v` back to Song Detail, `q` quit. These are acceptable for keyboard-driven practice but should not block future foot-switch support, since the four primary buttons still cover the core transport loop.

### Action Mode

Action mode is deferred for the MVP. Later, button 4 can enter a temporary action mode. In action mode, the same four buttons map to a visible set of context actions, then automatically return to transport mode after an action or timeout.

Initial action mode pages:

- **Tempo:** slower, faster, half speed, normal speed
- **Stems:** toggle vocals, toggle guitar, full mix, backing mix
- **Navigation:** previous section, next section, previous song, next song

The UI should show the active mode and the current four button labels in large text. Mode changes should never be silent.

### Voice Input

Voice input is deferred until after the MVP. When added, it should be command-oriented, not conversational, during active practice.

Useful command examples:

- "Pick song Neon"
- "Load preferred rig"
- "Generate a rig for this song"
- "Set tempo to 92"
- "Slower"
- "Back to full speed"
- "Set loop start"
- "Set loop end"
- "Clear loop"
- "Add vocals"
- "Remove vocals"
- "Isolate guitar"
- "Start backing track"
- "Pause"

Voice behavior:

- Show recognized text before executing when confidence is low or the action is destructive/disruptive.
- Execute immediately for safe commands such as play/pause, slower, faster, and snap to loop.
- Require confirmation before generating a new rig, switching songs while playback is active, overwriting a preferred rig, or starting long-running backend work.
- Provide a short visible result after every command: success, no-op, failed, or needs confirmation.

## Core Workflows

### Pick a Song for Practice

Entry points:

- Search or browse in Library
- Voice command from Practice
- Next/previous song from a setlist or recent queue

Expected behavior:

1. Resolve the requested song against vault song notes.
2. Show readiness: backing track, stems, tab, preferred rig, BPM/key.
3. Load the song into the Practice workspace.
4. If audio is ready, allow immediate playback via `rr playback play`.
5. If a preferred rig exists, offer to load it automatically or show it as the primary rig action.

Open question: should selecting a song automatically start playback, or should it only stage the song until the player presses play?

### Generate or Load a Rig

The rig panel supports these actions from Song Detail:

- **Load preferred rig** (`g`): calls `HeadrushCoreClient.loadRig` for the song's `preferred_rig` when set.
- **Pick a rig** (`R`): opens a full-screen picker listing every rig on the device. `Enter`/`c` loads the selected rig; `p` sets it as this song's preferred rig (written to the database immediately, independent of loading).
- **Generate song rig:** not yet a TUI action. Available today as an external agent-driven step via the `rr_rig_generate` skill (natural-language tone description → pushed rig), and as a target for a future `rr rig generate` CLI command the TUI could shell out to.

For generated rigs (when this ships):

- The UI should show progress because generation and device push may take time.
- The generated rig should become available as the current rig after success.
- The user should be able to save it as the song's preferred rig.
- Failure should leave the currently loaded rig unchanged.

Existing CLI-backed behavior:

- `rr rig list`
- `rr rig load <name|index>`
- `rr rig push <file>`
- `rr rig update <name|index>`
- `rr rig footswitch ...`
- `rr rig tempo [bpm] [--song <title>]` — read or set the Headrush master tempo

Planned behavior:

- UI/agent bridge for "generate a rig for this song"
- Natural-language rig editing ("make it brighter", "add a slapback delay") from inside a session

### Set Tempo and Speed

The UI should distinguish original song BPM from playback speed.

- **Song BPM** is metadata from the song note or audio analysis.
- **Practice tempo** is the effective tempo after speed changes.
- **Playback speed** maps to `rr playback speed <0.5-2.0>`.

Hands-free inputs:

- "Set tempo to 92" calculates the speed multiplier from song BPM when known.
- "Slower" steps speed down by a configurable increment, initially 5%.
- "Faster" steps speed up by the same increment.
- "Half speed" sets speed to 50%.
- "Normal speed" sets speed to 100%.

If song BPM is unknown, "set tempo to N" should ask the user whether to save N as the song BPM or treat it as an estimated practice tempo.

**Headrush metronome sync:** the `b` key sends the current effective BPM (song BPM × speed) to the device's master tempo clock via `PUT /Evil/Engine/Tempo` (`BPM = Tempo × 210 + 30`, clamped 30–240). Rigs with `TempoFromMaster=true` follow this automatically. Available from both Song Detail (staged speed) and Practice (live speed) so the on-device metronome/tap-tempo-synced effects stay in step with practice tempo changes.

### Set Loop Points

Loop controls map to `rr playback loop <start> <end>`, `rr playback loop`, and `rr playback loop clear`.

The UI should support:

- Set A at current position
- Set B at current position and enable loop
- Snap to A
- Clear loop
- Adjust A or B by small increments
- Show loop duration

The player should be able to create a loop without looking at a precise timestamp.

### Backing Track and Stems

The practice UI should expose a stem mixer even before real-time stem mixing is fully implemented.

Target controls:

- Full mix
- Backing mix
- Toggle vocals
- Toggle guitar
- Toggle bass
- Toggle drums
- Isolate a single stem

Existing CLI-backed behavior:

- `rr audio mix --mute <stems> <stemsDir>` can produce a backing track file.
- `rr playback play` currently prefers `backing` over `full_mix`.

Planned behavior:

- Real-time or low-latency stem muting during playback.
- A current stem mix state in session status.
- Clear handling for songs with only 4-stem output versus 6-stem output.

If real-time stem changes are not yet available, the UI should show queued or unavailable state instead of pretending the action happened.

## Data Model

RiffRaft's source of truth is a SQLite database at `<library>/.riffraft/riffraft.db` (Node's built-in `node:sqlite`, no native dependency), not Obsidian frontmatter. This superseded the original per-note-frontmatter model described in earlier drafts of this spec.

- **`songs` table**: title (unique, case-insensitive), artist, bpm, key, tuning, link, audio paths (`full_mix`/`backing`/`stems_dir`, relative to the library root), `tab_path`, `preferred_rig`, `default_speed`, `default_transpose`, `mastery`, `last_practiced`.
- **`practice_sessions` table**: song title, start/end timestamps, duration, starting speed/pitch, whether a loop was used. Ending a session updates the song's `last_practiced`.
- Audio files stay on disk under `<library>/Assets/Audio/{Song}/`; the database stores relative paths into that tree.
- Legacy Obsidian vault notes (`Songs/*.md`) auto-import into the `songs` table the first time the database is opened with zero rows, or explicitly via `rr db import`. Import is idempotent (upsert by title) so re-running is safe.
- A song's on-disk readiness (does the audio file actually exist, are there stem files, is there a `notes.json` or tab file) is computed fresh each time the library is listed — it is not cached in the database, so the UI reflects the filesystem immediately after files are added.

## State Model

The UI should maintain a practice session state composed from existing and planned sources.

Current sources:

- The `songs` and `practice_sessions` tables (library, detail, stats)
- On-disk readiness checks (audio files, stems, `notes.json`, tab files) re-scanned per song
- `rr playback status --json` equivalent (`getPlaybackStatus()`), polled during Practice
- Headrush rig list/load responses and master tempo

Planned sources:

- Tablature metadata and current measure mapping (for real tab files with section markers)
- Real-time stem mix state
- Input device state and active foot switch mode
- Voice recognition state

Minimum UI session state:

```json
{
  "activeSong": "Song Title",
  "activeRig": "Rig Name",
  "playback": {
    "state": "playing",
    "position": 45.2,
    "duration": 240,
    "speed": 0.75,
    "pitch": 0,
    "loop": { "a": 30, "b": 42 }
  },
  "practice": {
    "songBpm": 122,
    "effectiveBpm": 92,
    "inputMode": "transport",
    "lastCommand": "Set loop end",
    "lastResult": "Loop set"
  },
  "stems": {
    "available": ["drums", "bass", "vocals", "other", "guitar", "piano"],
    "muted": ["vocals", "guitar"],
    "isolated": null
  }
}
```

The implemented in-memory state additionally tracks: `rigPicker` (device rig list + selection index, when the picker overlay is open), `tabLines`/`tabScroll` (real tab file content and manual scroll offset), and `transcription` (parsed `notes.json`), since tablature source selection happens client-side rather than being encoded into the session snapshot above.

## Error and Feedback Behavior

Common error states should be visible and actionable:

- No library configured
- Song has no playable audio
- mpv is not running
- Headrush device unreachable (rig load, rig picker, and tempo sync all surface this the same way)
- No preferred rig set (Song Detail points at `R` to pick one)
- Stems unavailable for this song
- Tablature unavailable for this song (names the exact command to fix it)
- Loop B requested before loop A (rejected, not silently swapped)
- Voice command not understood
- Foot switch disconnected

The UI should avoid modal interruptions during playback unless confirmation is required. Most feedback should appear as a status banner or command result region that times out after a short interval.

## Implementation Notes

- The UI polls playback state in-process via `getPlaybackStatus()` (a shared library function, not a spawned `rr playback status` process) every 500ms while in the Practice view.
- UI actions call the same library functions the CLI commands wrap (`startPlayback`, `setSpeed`, `setPitch`, `setLoop`, `HeadrushCoreClient` methods, `RiffRaftDb` methods) directly in-process, rather than shelling out to `rr` subcommands — the CLI commands are themselves thin wrappers over this shared library.
- Long-running actions (rig picker fetch, rig load, tempo sync, starting playback) show a `busy` status label in the footer while in flight.
- The UI does not require the Obsidian app to be open; it reads/writes the SQLite database directly and does not touch any vault Markdown files.
- Ending a Practice session (leaving the view, quitting, or explicit stop) closes out the `practice_sessions` row and updates `last_practiced` synchronously before returning to Song Detail — no background write.

## Open Questions

- What physical 4-button foot switch should be targeted first, and does it appear as keyboard input, MIDI, HID, or something else?
- Should voice input be push-to-talk by default, always listening, or configurable per session?
- Should song selection automatically load the preferred rig?
- Should song selection automatically start playback?
- How should generated rigs be named and associated with songs?
- Should tempo changes update `default_speed` on the song, the current session only, or both when explicitly saved?
- Should real tab files support inline section/measure markers so the UI can offer jump-to-section even without playhead-synced scrolling?
- Should stem changes during playback rebuild a backing file, switch audio tracks, or use a real-time mixer process?
- Should the rig picker's "set as preferred" (`p`) also offer to load the rig immediately, or should those stay two separate actions as they are now?

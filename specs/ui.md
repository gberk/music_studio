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

The MVP is a keyboard-driven TUI.

Included:

- Library view as the default screen
- Song list with readiness indicators
- Song detail view for initial practice settings
- Basic playback start from a selected song
- Initial speed/tempo and pitch settings before playback
- Preferred rig load from the song detail view when available
- Keyboard simulation of four-button input using `z`, `x`, `c`, and `v`
- Standard keyboard navigation using arrow keys, `Enter`, and `Esc`

Deferred:

- Voice input
- Real-time tablature display
- Real-time stem mixing
- Hardware foot switch integration
- Rig generation from inside the TUI, unless exposed as a simple external action later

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
- Tablature readiness when implemented
- Preferred rig name when set
- Last practiced date and mastery when available

The MVP can treat a song as practicable when it has either a `backing` or `full_mix` audio path that resolves to an existing file. Songs without playable audio can remain visible but should be clearly marked unavailable.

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
- Return to Library

Later actions:

- Generate a rig for the song
- Save the current rig as the song's preferred rig
- Choose a different existing rig
- Rebuild or choose a stem mix
- Attach or choose tablature

Selecting **Start practice** should stage the selected speed and pitch, call playback for the song, apply speed and pitch if needed, then enter the Practice view. If playback cannot start, the UI remains on Song Detail and shows the error.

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

The center of the screen is reserved for interactive tablature once implemented. Until tablature exists, this area can show song notes, section markers, or a placeholder practice timeline sourced from available song metadata.

Tablature behavior:

- Scrolls with playback position
- Allows jumping to sections or measures when that metadata exists
- Highlights the current playhead
- Keeps the current measure visible during loops
- Supports large, high-contrast display suitable for a player standing near the screen
- Provides a fallback state when no tab is available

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

The rig panel should support two separate actions:

- **Load preferred rig:** calls `rr rig load <preferred_rig>` when the song has a preferred rig.
- **Generate song rig:** starts a rig generation flow based on the song and current tone request.

For generated rigs:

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

Planned behavior:

- UI/agent bridge for "generate a rig for this song"
- Song-level action to set or update `preferred_rig`
- Active rig synchronization into playback/session state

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

## State Model

The UI should maintain a practice session state composed from existing and planned sources.

Current sources:

- Song note frontmatter
- Rig note frontmatter
- `rr playback status --json`
- Headrush rig list/load responses
- Session note frontmatter

Planned sources:

- Tablature metadata and current measure mapping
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

## Error and Feedback Behavior

Common error states should be visible and actionable:

- No vault configured
- Song has no playable audio
- mpv is not running
- Headrush device unreachable
- No preferred rig set
- Stems unavailable for this song
- Tablature unavailable for this song
- Voice command not understood
- Foot switch disconnected

The UI should avoid modal interruptions during playback unless confirmation is required. Most feedback should appear as a status banner or command result region that times out after a short interval.

## Implementation Notes

- The first UI implementation can poll `rr playback status --json` for playback state.
- UI commands should call existing CLI primitives first, then absorb new backend primitives as they are built.
- Long-running actions such as rig generation and audio processing need progress states and cancellation affordances.
- The UI should not require the Obsidian app to be open, but it should keep writing session state in the existing vault format.
- A future local service may be useful to avoid spawning many CLI processes for high-frequency status updates, real-time stem control, input devices, and voice recognition.

## Open Questions

- What physical 4-button foot switch should be targeted first, and does it appear as keyboard input, MIDI, HID, or something else?
- Should voice input be push-to-talk by default, always listening, or configurable per session?
- Should song selection automatically load the preferred rig?
- Should song selection automatically start playback?
- How should generated rigs be named and associated with songs?
- Should tempo changes update `default_speed` on the song, the current session only, or both when explicitly saved?
- What tablature source and file format should the backend eventually support?
- Should stem changes during playback rebuild a backing file, switch audio tracks, or use a real-time mixer process?

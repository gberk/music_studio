---
created: 2026-03-17
---

# Headrush Core — Rig Client and CLI

## Problem

The `rr guitar` command is a stub that does nothing. There is no way to interact with the Headrush Core pedal from the CLI — no rig management, no backup to the vault, and no primitive for pushing a rig to the device. The pedal exposes a local HTTP API and stores rigs as structured files, but neither the API shape nor the rig file format has been formally captured in the codebase.

## Intended Behavior

### Implementation

Create `src/lib/headrush.ts` — a `HeadrushCoreClient` class that encapsulates all communication with the Headrush Core device. This is a concrete, Headrush-specific implementation with no plugin abstraction. If a second pedal is ever added, the interface can be extracted at that point.

`HeadrushCoreClient` responsibilities:
- Device address read from `rr config get headrushIp` (already supported by config system)
- Network auto-discovery: attempt mDNS/Bonjour lookup for `headrushcore.local` before falling back to configured IP
- Maintain a persistent WebSocket connection for the duration of any session that needs writes
- All HTTP calls go through a single internal `request()` helper with timeout and typed error handling

Key methods:
```typescript
class HeadrushCoreClient {
  discover(): Promise<DeviceInfo>
  listRigs(): Promise<RigSummary[]>
  loadRig(id: string): Promise<void>
  exportRig(id: string): Promise<RigDefinition>
  pushRig(rig: RigDefinition): Promise<{ id: string }>
  deleteRig(id: string): Promise<void>
  renameRig(id: string, name: string): Promise<void>
}
```

`src/lib/guitar.ts` wires the client to CLI commands and replaces the stub in `src/index.ts`.

### RigDefinition Type

`RigDefinition` is a TypeScript type representing the complete state of a Headrush rig. `exportRig()` must fetch all of the following API paths and assemble them into a single object. `pushRig()` must restore all of them in order (chain first, then blocks, then globals, then footswitch).

| Field | API Path | Contents |
|---|---|---|
| `chain` | `Patch/Chain` | Slot→block assignments, routing mode, stereo flags, tails |
| `blocks` | `Patch/{BlockName}` | Per-block parameter values; one entry per occupied slot |
| `rig` | `Patch/Rig` | Name, tempo, MIDI out, ext amp, A/B state |
| `input` | `Patch/Input` | Input gain, noise gate, pitch tracking, input source |
| `inputVocal` | `Patch/Input_Vocal` | Vocal gate, 3-band EQ, high-pass |
| `output` | `Patch/Output` | Rig volume, stereo width, alt out gain |
| `outputVocal` | `Patch/Output_Vocal` | Vocal volume, stereo width |
| `mix` | `Patch/Mix` | Path A/B levels, panning, delay, crossfade |
| `footswitch` | `FootSwitch` | Switch modes, module assignments, labels, colors, all 10 scenes |
| `setlist` | _(optional)_ | Name of the setlist to assign this rig to on push. See note below. |

**Setlist assignment:** When `setlist` is present in a `RigDefinition` being pushed, `pushRig()` must assign the newly created rig to that setlist after saving. The API method for adding a rig to a setlist has not been confirmed — the implementation must discover and use the correct call. If no method exists, log a warning and skip silently rather than failing. This field is ignored by `exportRig()` (setlist membership is not stored in the rig itself on-device).

### Validation

All `RigDefinition` objects must be validated before being sent to the device. Validation runs in `rr rig push` and inside `pushRig()`. Errors are collected and reported together, not one at a time.

**Structural validation:**
- All required top-level fields present (`chain`, `blocks`, `rig`, `input`, `output`, `footswitch`)
- Slot numbers in `chain` are integers within 1–14
- No duplicate slot assignments in `chain`
- Routing mode is an integer within 0–9
- Each block named in `chain` has a corresponding entry in `blocks`
- Footswitch switch indices are within 1–10
- Scene slot indices are within 1–14

**Semantic validation:**
- Block names must be from the 136 known types in `docs/headrush-block-schemas.json` — reject unknown block names with a clear message listing the offending name
- Numeric parameter values must be within the documented `min`/`max` range for that block and parameter — clamp with a warning rather than hard-failing, so a slightly out-of-range generated rig can still be pushed
- Enum parameter values must exactly match one of the documented `options` strings for that parameter — hard-fail on unknown enum values
- File path parameters (`LoadedClone`, `IR`): USB paths must be absolute starting with `/media/FILES/`; built-in paths must be relative (no leading `/`) — warn but do not fail, as the file may be valid on the device

**Reporting:**
- Hard failures (unknown block, unknown enum, missing required field): print each error to stderr, exit 1
- Warnings (clamped value, unverifiable file path): print to stderr prefixed with `Warning:`, continue

### API Reference

The Headrush Core API has no public documentation. It was reverse-engineered from the device's built-in web UI and is fully documented in `docs/headrush-api.md`. The agent must treat that file as the authoritative source of truth and must not invent or guess endpoints not documented there.

Additional reference files committed alongside this CO:
- `docs/block-schemas/` — parameter schemas for all 136 block types organized by category (ranges, units, enum options); see `docs/block-schemas/index.md` for the full listing
- `docs/headrush-rig-example.json` — complete serialized rig ("40-VOX-Ambient", Vocal routing)
- `docs/headrush-rig-example-2.json` — complete serialized rig ("Wd4", SPS-1 routing, SuperClone + IR)
- `docs/headrush-rig-example-3.json` — complete serialized rig ("Early beatles", S routing)

Key protocol facts:
- Base URL: `http://{headrushIp}/api/v1`
- Read: `GET /api/v1/subtree/{objectPath}` — no auth required
- Write (methods): `POST /api/v1/object-method/{objectPath}/{methodName}` with `{"arguments": [...]}` — **requires active WebSocket**
- Write (properties): `PUT /api/v1/object-properties/{objectPath}` with `{"propertyName": value}` — requires active WebSocket
- WebSocket: `ws://{headrushIp}` — open before any writes, hold for duration of session
- Block names use underscores in URL paths (`AIR_Reverb`) but spaces in serialization (`AIR Reverb`)
- Open items in `docs/headrush-api.md` must be resolved empirically during implementation

### Commands

```
rr rig list                        List all rigs stored on the device
rr rig load <name|index>           Switch the active rig on the device
rr rig backup [name]               Export rigs → Rigs/<name>.md + Rigs/<name>.json in the vault
rr rig push <file>                 Push a RigDefinition JSON file to the device and save to vault
rr rig delete <name|index>         Delete a rig from the device
rr rig rename <name> <new-name>    Rename a rig on the device
```

All commands that modify or delete device state accept a `--yes` flag to skip confirmation prompts. Without `--yes`, the command prompts interactively before proceeding. Agent skills must always pass `--yes`.

**`rr rig list`**
Prints a numbered list of rig names to stdout. One rig per line.

**`rr rig load <name|index>`**
Resolves the argument to a rig by name match (case-insensitive) or index. Prints `Loaded: <name>` on success.

**`rr rig backup [name]`**
Without `[name]`: backs up all rigs on the device.
With `[name]`: backs up only the named rig (matched case-insensitively; error if not found).

For each rig, saves two files to the vault:

1. `Rigs/{RigName}.md` — the Obsidian note:
```yaml
---
type: rig
name: "<RigName>"
device: "Headrush Core"
routing: "S"           # routing mode name string
backed_up: YYYY-MM-DD
data: "Rigs/<RigName>.json"  # vault-relative path to the serialized data
---
```
Body is left empty for the user to annotate.

2. `Rigs/{RigName}.json` — full `RigDefinition` JSON

If a rig note already exists, the frontmatter is updated and the JSON overwritten; the note body is preserved.

Prints a summary line per rig: `  ✓ Mayer Clean → Rigs/Mayer Clean.md`

The spec phase must also define the Rig Note schema in `specs/data-model.md` (currently marked "reserved").

**`rr rig push <file>`**
Validates the `RigDefinition` JSON (see Validation above). On hard failure, prints errors and exits 1. On success (with optional warnings), calls `HeadrushCoreClient.pushRig()`, then saves to the vault as a backed-up rig. If the definition includes a `setlist` field, assigns the rig to that setlist after saving. Prints the rig name and vault path on success.

This is the primitive that agent skills use to deploy a generated rig — see [[feat_headrush_rig_generate]].

**`rr rig delete <name|index> [--yes]`**
Resolves the argument to a rig by name or index. Without `--yes`, prompts: `Delete "<name>" from device? This cannot be undone. [y/N]`. On confirmation, deletes the rig from the device. Does not remove vault backup files — those are left as a record. Prints `Deleted: <name>` on success.

**`rr rig rename <name> <new-name> [--yes]`**
Resolves `<name>` to a rig by name or index. Without `--yes`, prompts: `Rename "<name>" to "<new-name>"? [y/N]`. Renames the rig on the device. If a vault backup exists at `Rigs/{name}.md`, renames both the `.md` and `.json` files to match and updates the frontmatter. Prints `Renamed: <name> → <new-name>` on success.

### Error Handling

- Device unreachable: print `Error: Headrush Core not reachable at <ip>. Check headrushIp config or verify the device is on the network.` to stderr, exit 1
- Unknown rig name: print `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.` to stderr, exit 1
- Validation failures on `push`: print each error to stderr, exit 1
- Rename collision (rig with new name already exists): print `Error: A rig named "<new-name>" already exists.` to stderr, exit 1

## Out of Scope

- A plugin interface or abstraction layer for multi-pedal support — to be introduced if and when a second pedal is added
- `rr rig edit <param> <value>` — live parameter editing via API (a separate CO)
- Linking rigs to songs via `preferred_rig` / auto-loading from `rr play` (a separate CO)
- Setlist management beyond the optional `setlist` field on push — see [[feat_headrush_setlists]]
- Looper runtime controls (record, play, overdub, clear) — the hardware looper has no API; not feasible
- Natural language rig generation — handled by the `rr_rig_generate` Claude skill in [[feat_headrush_rig_generate]], which depends on this CO being merged first

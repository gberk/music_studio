# Rig Management

```
rr rig list
rr rig load <name|index>
rr rig backup [name]
rr rig push <file>
rr rig delete <name|index> [--yes]
rr rig rename <name> <new-name> [--yes]
```

Rig commands communicate with a Headrush Core guitar pedal over the local network. The device address is read from `rr config get headrushIp`. If `headrushIp` is not configured, the device is discovered via mDNS at `headrushcore.local`. If both fail, the command exits 1 with the error message below.

All rig commands require the device to be reachable. If the device cannot be contacted:

```
Error: Headrush Core not reachable at <ip>. Check headrushIp config or verify the device is on the network.
```

Commands that modify or delete device state (`load`, `push`, `delete`, `rename`) accept a `--yes` flag to skip interactive confirmation prompts. Without `--yes`, the command prompts before proceeding. Agent skills must always pass `--yes`.

---

## `rr rig list`

Prints all rigs stored on the device to stdout, one per line, numbered starting at 1.

**stdout:** numbered list of rig names
```
1. Mayer Clean
2. 40-VOX-Ambient
3. Wd4
```

**stderr:** nothing

**Exit codes:**
- 0 — success
- 1 — device unreachable

---

## `rr rig load <name|index>`

Switches the active rig on the device.

**Arguments:**
- `<name|index>` — rig name (case-insensitive match) or 1-based index from `rr rig list`

**stdout:** nothing

**stderr:** `Loaded: <name>`

**Exit codes:**
- 0 — success
- 1 — device unreachable, or no rig found matching the argument

**Errors:**
- No match: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`

---

## `rr rig backup [name]`

Exports rigs from the device and saves them to the vault.

**Arguments:**
- `[name]` — optional rig name (case-insensitive match); if omitted, all rigs are backed up

**stdout:** nothing

**stderr:** one summary line per rig saved:
```
  ✓ Mayer Clean → Rigs/Mayer Clean.md
  ✓ 40-VOX-Ambient → Rigs/40-VOX-Ambient.md
```

**Exit codes:**
- 0 — success
- 1 — device unreachable, or named rig not found

**Errors:**
- Named rig not found: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`

**Vault output per rig:**

Two files are saved to the vault for each rig:

1. `Rigs/{RigName}.md` — the Obsidian note (see [Rig Note](#rig-note) in data-model.md). If the note already exists, its frontmatter is updated and the JSON overwritten; the note body is preserved.
2. `Rigs/{RigName}.json` — the full rig data as a `RigDefinition` JSON object

---

## `rr rig push <file>`

Validates a `RigDefinition` JSON file and pushes it to the device. On success, saves the rig to the vault.

**Arguments:**
- `<file>` — path to a `RigDefinition` JSON file

**stdout:** nothing

**stderr:**
- On hard validation failure: one error per line, then exits 1
- On warnings: each warning prefixed with `Warning:`, then continues
- On success: `<name> → Rigs/<name>.md`

**Exit codes:**
- 0 — success (with optional warnings)
- 1 — validation hard failure, device unreachable, or file not found

**Validation — hard failures (print to stderr, exit 1):**
- Required top-level fields missing: `chain`, `blocks`, `rig`, `input`, `output`, `footswitch`
- Slot numbers in `chain` outside 1–14 or not integers
- Duplicate slot assignments in `chain`
- Routing mode outside 0–9
- A block named in `chain` with no corresponding entry in `blocks`
- Footswitch switch indices outside 1–10
- Scene slot indices outside 1–14
- Block names not in the 136 known types (lists the offending name)
- Enum parameter values not matching any documented option for that parameter

**Validation — warnings (print to stderr with `Warning:` prefix, continue):**
- Numeric parameter values outside the documented min/max range — the value is clamped to the range before pushing
- File path parameters: USB paths not starting with `/media/FILES/`, or built-in paths with a leading `/`

**After successful push:**
- The rig is saved to the vault as if `rr rig backup <name>` had run: `Rigs/{name}.md` and `Rigs/{name}.json`
- If the `RigDefinition` includes a `setlist` field, the rig is assigned to that setlist after saving. If the assignment fails or no API method exists, a warning is printed and the command succeeds.

---

## `rr rig delete <name|index> [--yes]`

Deletes a rig from the device.

**Arguments:**
- `<name|index>` — rig name (case-insensitive) or 1-based index

**Options:**
- `--yes` — skip confirmation prompt

**stdout:** nothing

**stderr:**
- Without `--yes`: `Delete "<name>" from device? This cannot be undone. [y/N]`
- On success: `Deleted: <name>`

**Exit codes:**
- 0 — success or user declined
- 1 — device unreachable, or no rig found matching the argument

**Notes:**
- Vault backup files (`Rigs/{name}.md`, `Rigs/{name}.json`) are not removed. They remain as a record of the deleted rig.

**Errors:**
- No match: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`

---

## `rr rig rename <name> <new-name> [--yes]`

Renames a rig on the device.

**Arguments:**
- `<name>` — current rig name (case-insensitive) or 1-based index
- `<new-name>` — new name for the rig

**Options:**
- `--yes` — skip confirmation prompt

**stdout:** nothing

**stderr:**
- Without `--yes`: `Rename "<name>" to "<new-name>"? [y/N]`
- On success: `Renamed: <name> → <new-name>`

**Exit codes:**
- 0 — success or user declined
- 1 — device unreachable, no rig found matching `<name>`, or a rig named `<new-name>` already exists

**Notes:**
- If a vault backup exists at `Rigs/{name}.md`, both the `.md` and `.json` files are renamed to match the new name, and the frontmatter `name` field is updated.

**Errors:**
- No match: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`
- Name collision: `Error: A rig named "<new-name>" already exists.`

---

## RigDefinition

A `RigDefinition` is a JSON object representing the complete state of a Headrush rig. It is produced by `rr rig backup` (via export) and consumed by `rr rig push`. All fields are assembled from and restored to the device in order: chain first, then blocks, then globals (`rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`), then footswitch.

**Required fields:**

| Field | Contents |
|---|---|
| `chain` | Slot-to-block assignments, routing mode, stereo flags, tails |
| `blocks` | Per-block parameter values, keyed by block name; one entry per occupied slot |
| `rig` | Rig name, tempo, MIDI out, ext amp, A/B state |
| `input` | Input gain, noise gate, pitch tracking, input source |
| `output` | Rig volume, stereo width, alt out gain |
| `footswitch` | Switch modes, module assignments, labels, colors, all 10 scenes |

**Optional fields:**

| Field | Contents |
|---|---|
| `inputVocal` | Vocal gate, 3-band EQ, high-pass |
| `outputVocal` | Vocal volume, stereo width |
| `mix` | Path A/B levels, panning, delay, crossfade |
| `setlist` | Name of the setlist to assign this rig to on push; ignored by `exportRig()` |

**Constraints:**
- Block names must be from the 136 known types documented in `docs/block-schemas/`
- Slot numbers are integers 1–14
- Routing mode is an integer 0–9
- Footswitch switch indices are 1–10; scene slot indices are 1–14
- Numeric parameter values must be within the documented min/max range for the block and parameter
- Enum parameter values must exactly match a documented option string
- File path parameters: USB paths start with `/media/FILES/`; built-in paths are relative (no leading `/`)

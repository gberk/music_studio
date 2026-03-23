# Rig Management

```
rr rig list
rr rig load <name|index>
rr rig backup [name]
rr rig push <file>
rr rig update <name|index>
rr rig delete <name|index> [--yes]
rr rig rename <name> <new-name> [--yes]
rr rig footswitch assign <switch> <block> [--rig <name|index>] [--label <text>] [--yes]
rr rig footswitch assign --auto [--force] [--rig <name|index>] [--yes]
rr rig footswitch clear <switch> [--rig <name|index>] [--yes]
rr rig footswitch show [--rig <name|index>]
rr rig footswitch scene <scene-num> <switch> [--rig <name|index>] [--yes]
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

Switches the active rig on the device. If the current rig has unsaved changes, they are
discarded before loading.

**Arguments:**
- `<name|index>` — rig name (case-insensitive match) or 1-based index from `rr rig list`

**stdout:** nothing

**stderr:** `Loaded: <name>`

**Exit codes:**
- 0 — success
- 1 — device unreachable, or no rig found matching the argument

**Errors (to stderr):**
- No match: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`

---

## `rr rig backup [name]`

Exports rigs from the device and saves them to the vault. Side effect: loads each rig on the
device during export — the active rig will cycle through each exported rig in sequence.

**Arguments:**
- `[name]` — optional rig name (case-insensitive match); if omitted, all rigs are backed up

**stdout:** nothing

**stderr:** one summary line per rig on success, progress lines, and per-rig error lines on failure:
```
Exporting "Mayer Clean"...
  ✓ Mayer Clean → Rigs/Mayer Clean.md
  ✗ <name>: <error message>
```

**Exit codes:**
- 0 — success (individual rig failures are non-fatal; only the overall device/config errors exit 1)
- 1 — device unreachable, vault not configured, or named rig not found

**Errors (to stderr):**
- Named rig not found: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`

**Vault output per rig:**

Two files are saved to the vault for each rig:

1. `Rigs/{RigName}.md` — the Obsidian note (see [Rig Note](#rig-note) in data-model.md). If the note already exists, its frontmatter is updated and the JSON overwritten; the note body is preserved.
2. `Rigs/{RigName}.json` — the full rig data as a `RigDefinition` JSON object

**Side effect — probe log accumulation:**

After each rig is saved, `rr rig backup` silently merges any newly-observed integer parameter
values into `docs/block-probe-log.json`. This is a background write with no stdout/stderr output
and no effect on exit codes. The probe log tracks which enum option indices have been seen on
real rigs; over time this confirms that the `options` arrays in `docs/headrush-block-schemas.json`
are complete and correctly ordered. Values from backed-up rigs are treated as valid by definition
since they come from the device. If the probe log does not exist, this step is silently skipped.

---

## `rr rig push <file>`

Validates a `RigDefinition` JSON file and pushes it to the device as a **new rig**. On success,
saves the rig to the vault. This command always creates a new rig via `makeNewRig` + `saveRigAs`
— it does not overwrite an existing rig even if one with the same name exists.

**Arguments:**
- `<file>` — path to a `RigDefinition` JSON file

**Partial definition support:**

If the JSON file lacks a `footswitch` key, the command treats it as a partial definition and
calls `expandDefaults` before pushing. No flag is required — detection is by the absence of
`footswitch`. `expandDefaults` fills all structural sections with fixed defaults so the agent
only needs to provide `name`, `chain`, and `blocks`.

`expandDefaults` fills `rig`, `input`, `inputVocal`, `output`, `outputVocal`, and `mix` with
fixed defaults. `rig.PresetName` is set from `partial.name`; all other values are sourced from
the implementation. `footswitch` is not filled — the device initializes it on `makeNewRig`.

Full `RigDefinition` objects (those that include `footswitch`) are pushed as-is without expansion.

`rr rig backup` output is unchanged — it continues to export full `RigDefinition` objects.

**stdout:** nothing

**stderr:**
- On success: `Pushed: <name> → Rigs/<name>.md (id: <id>)`
- On hard validation failure: one error per line, then exits 1
- On warnings: each warning prefixed with `Warning:`, then push continues
- On per-section device errors: `Warning: could not set params for block "<name>": <error>`

**Exit codes:**
- 0 — success (with optional warnings)
- 1 — validation hard failure, device unreachable, file not found, or JSON parse failure

**Validation — hard failures (print to stderr, exit 1):**
- Required top-level fields missing
- Slot numbers in `chain` outside 1–14 or not integers
- Duplicate slot assignments in `chain`
- Routing mode outside 0–9
- A block named in `chain` with no corresponding entry in `blocks`
- Footswitch switch mode values outside 0–2
- Scene slot mode values outside 0–2
- Block names not in the 272 known types (lists the offending name)
- String enum parameter values not matching any documented option for that parameter

**Validation — warnings (print to stderr with `Warning:` prefix, push continues):**
- Numeric parameter values outside the documented min/max range. The value is **not** modified
  — it is sent to the device unchanged. The device stores parameter values in device-internal
  units that often differ from the UI display ranges documented in the block schemas; backed-up
  values may legitimately fall outside the documented range.
- `SltEQF`, `SltEQHP`, `SltEQLP`, `SltEQQ` parameters are skipped in validation entirely —
  these are device-internal slot-level EQ parameters whose values have no correspondence to the
  schema ranges.
- File path parameters: USB paths not starting with `/media/`, or built-in paths with a leading `/`

**After successful push:**
- The rig is saved to the vault: `Rigs/{name}.md` and `Rigs/{name}.json`
- If the `RigDefinition` includes a `setlist` field, the rig is assigned to that setlist after saving. If the assignment fails, a warning is printed and the command succeeds.

---

## `rr rig update <name|index>`

Reads the corresponding vault backup JSON, loads the rig on the device, applies only the
changed properties as targeted updates, then saves in place. The rig retains its existing ID
and position in the rig list. No new rig is created.

**Arguments:**
- `<name|index>` — rig name (case-insensitive match) or 1-based index from `rr rig list`

**stdout:** nothing

**stderr:**
- Each changed section as it is applied: `Applying <section>...`
- On success: `Updated: <name>`
- On per-section failure: `Warning: could not set params for <section>: <error>` (continues with remaining sections)
- On `saveRig` failure: prints the error; vault backup is not overwritten

**Exit codes:**
- 0 — success (with optional warnings for per-section failures)
- 1 — device unreachable, no rig found matching the argument, no vault backup exists, or `saveRig` fails

**Errors (to stderr):**
- No match: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`
- No vault backup: `Error: No vault backup found for "<name>". Run 'rr rig backup <name>' first.`

**Behavior:**

1. Resolve the rig by name or index on the device.
2. Load `Rigs/<name>.json` from the vault. Exit 1 with the error above if the file does not exist.
3. Call `loadRig` to make the rig active on the device.
4. Fetch the current device state for all rig sections: `chain`, `blocks`, `footswitch`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`, `rig`.
5. Diff vault state against device state. Apply only changed properties — sections that are identical are skipped entirely.
6. For `rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`: PUT only the individual keys whose values differ.
7. For `blocks`: PUT only blocks that have at least one changed property; within each block PUT only the changed properties.
8. For `chain`: if any slot assignment (`ModuleType{N}`) differs between vault and device, re-run the full slot placement sequence for all slots. Chain-level properties (routing mode, stereo flags, tails) are diffed and applied individually.
9. For `footswitch`: diff flat key-value pairs. Apply changed properties in three ordered steps:
   a. PUT `ModeNew{N}` values first (changing switch mode resets label and colour if done together).
   b. PUT `UserFootSwitchText{N}` and `FootSwitchColour{N}` values second.
   c. PUT scene slot modes (`Scene{N}_{slot}_Mode`) last.
   Apply the same exclusions as `rr rig push` — strip `Scene{N}`, `State2Scene{N}` aggregate keys, and `.rig`-format colour constants before any footswitch PUT.
10. Skip any properties in `COMPUTED_BLOCK_PROPS` or the footswitch exclusion list from the diff — these are device-generated and are never sent.
11. Call `saveRig` to persist changes in place. If `saveRig` fails, print the error and exit 1 without overwriting the vault backup.
12. Re-export the rig from the device and overwrite `Rigs/<name>.md` and `Rigs/<name>.json` to reflect the final device state.

**Notes:**
- Block parameter values are passed through unchanged from the vault JSON. Values are in device-internal units; no clamping or conversion is applied.
- Per-section PUT failures print a warning and do not abort the update. All failures are reported before `saveRig` is called. If any section failed, `saveRig` is still called and the vault backup is still overwritten on success.
- `rr rig update` does not accept a `--yes` flag; no confirmation prompt is shown.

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
- On abort: `Aborted.`

**Exit codes:**
- 0 — success or user declined
- 1 — device unreachable, or no rig found matching the argument

**Notes:**
- Vault backup files (`Rigs/{name}.md`, `Rigs/{name}.json`) are not removed. They remain as a record of the deleted rig.

**Errors (to stderr):**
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
- On abort: `Aborted.`

**Exit codes:**
- 0 — success or user declined
- 1 — device unreachable, no rig found matching `<name>`, or a rig named `<new-name>` already exists

**Notes:**
- If a vault backup exists at `Rigs/{name}.md`, both the `.md` and `.json` files are renamed to match the new name, and the frontmatter `name` and `data` fields are updated. The `PresetName` field inside the JSON is also updated.

**Errors (to stderr):**
- No match: `Error: No rig named "<name>". Run 'rr rig list' to see available rigs.`
- Name collision: `Error: A rig named "<new-name>" already exists.`

---

## `rr rig footswitch`

Assigns, clears, and displays footswitch assignments for a rig. All subcommands require the
device to be reachable; if not, exit 1 with the standard unreachable error.

**`--rig <name|index>`** identifies the target rig by name (case-insensitive) or 1-based index
from `rr rig list`. When omitted, the active rig on the device is used.

Switch addresses use bank/position notation: `a1`–`a5` for the A bank (SW6–SW10) and
`b1`–`b5` for the B bank (SW1–SW5). The A bank is active by default on power-on; the B bank
requires holding a switch.

### `assign <switch> <block>`

Assigns a single switch to toggle a named block on/off.

**Arguments:**
- `<switch>` — switch address (`a1`–`a5`, `b1`–`b5`)
- `<block>` — block name as it appears in the rig's chain (case-insensitive match)

**Options:**
- `--label <text>` — display label for the switch; defaults to the block name truncated to fit
- `--rig <name|index>` — target rig; defaults to the active rig
- `--yes` — skip confirmation prompt when overwriting an existing assignment

**stdout:** nothing

**stderr (on success):** `Assigned <switch> → <block> (<rig name>)`

**Exit codes:**
- 0 — success
- 1 — device unreachable, or no block in the rig matches `<block>`

**Errors (to stderr):**
- No matching block: `Error: No block named "<block>" in rig "<rig name>".`

If `<switch>` is already occupied, the command prompts for confirmation before overwriting.
`--yes` skips the prompt.

After a successful assignment, `saveRig` is called to persist the change. The vault backup
(`Rigs/<name>.md` and `Rigs/<name>.json`) is re-exported and overwritten to reflect final
device state.

---

### `assign --auto`

Assigns switches to assignable blocks in the rig's chain using a fixed priority order.

Blocks in the Amp, Cab, and Clone categories are excluded and never assigned. All other
blocks are assignable.

Blocks are taken in chain slot order (lowest slot number first). The first N assignable
blocks are mapped to the first N positions in the priority order:
`a1`, `a2`, `a3`, `b1`, `b2`, `b3`, `a4`, `a5`, `b4`, `b5`.

**Additive by default:** switches that already have an assignment are skipped. Only empty
switches are filled. No confirmation prompt is shown.

**`--force`:** clears all existing assignments first, then reassigns from scratch. Prompts for
confirmation before proceeding; `--yes` skips the prompt.

If all applicable switches are already occupied and `--force` is not passed, exits 0 with:
```
Auto-assigned 0 switches (all occupied — use --force to reassign)
```

If the rig has more assignable blocks than available switch positions (10), excess blocks
receive no assignment.

Labels default to the block name truncated to fit the device display.

**stdout:** nothing

**stderr:** one line per assignment (`Assigned <switch> → <block>`), followed by:
`Auto-assigned <N> switches (<rig name>)`

**Exit codes:**
- 0 — success (including the no-op case when all switches are occupied)
- 1 — device unreachable

After all assignments are applied, `saveRig` is called and the vault backup is overwritten.

---

### `clear <switch>`

Removes the assignment from a switch, leaving it unassigned. Prompts for confirmation;
`--yes` skips the prompt.

No-op if the switch is already unassigned — exits 0 with no prompt.

**Arguments:**
- `<switch>` — switch address (`a1`–`a5`, `b1`–`b5`)

**Options:**
- `--rig <name|index>` — target rig; defaults to the active rig
- `--yes` — skip confirmation prompt

**stdout:** nothing

**stderr (on success):** `Cleared <switch> (<rig name>)`

**Exit codes:**
- 0 — success or already unassigned
- 1 — device unreachable

After clearing, `saveRig` is called and the vault backup is overwritten.

---

### `show`

Prints the current footswitch assignments for the rig. Reads from the device. Does not
modify device state.

**Options:**
- `--rig <name|index>` — target rig; defaults to the active rig

**stdout:**
```
a1  Gray Comp      [toggle]
a2  Tron Filter    [toggle]
a3  Spring Reverb  [toggle]
a4  —
a5  —
b1  —
b2  —
b3  —
b4  —
b5  —

Unassigned blocks: Amp, Cab
```

The "Unassigned blocks" line lists blocks in the rig's chain that have no switch assignment,
including Amp and Cab blocks (which are ineligible for `--auto` but shown here for
completeness).

**stderr:** nothing

**Exit codes:**
- 0 — success
- 1 — device unreachable

---

### `scene <scene-num> <switch>`

Not implemented. Exits 1 with:

```
Error: scene assignment is not yet implemented.
```

This subcommand is specified to establish the command surface for a future change. The
intended behavior is to assign `<switch>` to load scene number `<scene-num>` (1–10) when
pressed. Scene-mode switches are mutually exclusive with effect-toggle assignment on the same
switch.

---

## RigDefinition

A `RigDefinition` is a JSON object representing the complete state of a Headrush rig. It is
produced by `rr rig backup` (via export) and consumed by `rr rig push` and `rr rig update`. All
fields are assembled from and restored to the device: chain first, then blocks, then globals
(`rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`), then footswitch.

**Full definition fields (produced by `rr rig backup`):**

| Field | Required | Contents |
|---|---|---|
| `chain` | yes | Slot-to-block assignments, routing mode, stereo flags, tails |
| `blocks` | yes | Per-block parameter values, keyed by block name; one entry per occupied slot |
| `rig` | yes | Rig name, tempo, MIDI out, ext amp, A/B state |
| `input` | yes | Input gain, noise gate, pitch tracking, input source |
| `output` | yes | Rig volume, stereo width, alt out gain |
| `footswitch` | yes (full) / omit (partial) | Switch modes, module assignments, labels, colors, all 10 scenes |
| `inputVocal` | no | Vocal gate, 3-band EQ, high-pass |
| `outputVocal` | no | Vocal volume, stereo width |
| `mix` | no | Path A/B levels, panning, delay, crossfade |
| `setlist` | no | Name of the setlist to assign this rig to on push; not stored by `exportRig()` |

**Partial definition fields (produced by agent skills):**

| Field | Contents |
|---|---|
| `name` | Rig name (string) |
| `chain` | Slot-to-block assignments, routing mode, stereo flags |
| `blocks` | Per-block parameter values, keyed by block name |

All other fields are filled by `expandDefaults` before the push proceeds. See the partial
definition support section under `rr rig push` for the exact default values.

**Block parameter values:**

Block parameters are stored in device-internal units, not UI display units. The schema ranges
in `docs/headrush-block-schemas.json` reflect UI display values (Hz, dB, ms, etc.); the values
stored in a `RigDefinition` may fall outside those ranges. Do not clamp or convert these values.

Computed/read-only properties are excluded from export and must not be included in push:
- `Curve` on `Para EQ` — a 400-element frequency-response array generated by the device for
  UI display. Not settable; excluded from `RigDefinition.blocks`.

`SltEQF`, `SltEQHP`, `SltEQLP`, `SltEQQ` are device-internal slot EQ parameters present on
every block. They are included in `RigDefinition.blocks` (exported and restored) but skipped
in validation.

**Footswitch layout:**

The Headrush Core has 5 physical switches exposed across two banks. Switch indices in the API
do not match the physical bank order:

| API indices | Bank | Access |
|---|---|---|
| SW6–SW10 | A bank | Active by default on power-on |
| SW1–SW5 | B bank | Accessed by holding a switch |

Conversion: A bank position N = SW index N+5. B bank position N = SW index N.

Non-settable footswitch properties are excluded from export and push — they cause a 404 if
sent via PUT. See `filterFootswitch()` in `src/lib/headrush.ts` for the current exclusion list
(`Scene{N}`, `State2Scene{N}` aggregate keys, and `.rig`-format colour constants).

**Constraints:**
- Block names must be from the 272 known types in `docs/headrush-block-schemas.json`
- Slot numbers are integers 1–14
- Routing mode is an integer 0–9
- Footswitch switch indices are 1–10; scene slot indices are 1–14
- String enum parameter values must exactly match a documented option string
- Integer enum parameters are stored as 0-based option indices; boolean enum parameters as `true`/`false`
- File path parameters: USB paths start with `/media/`; built-in paths are relative (no leading `/`)

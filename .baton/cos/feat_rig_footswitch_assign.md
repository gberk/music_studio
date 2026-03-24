---
created: 2026-03-23
---

# Rig Footswitch Assignment

## Problem

Rigs pushed via `rr rig push` (partial) have no footswitch assignments — `expandDefaults` leaves the footswitch section unset and the device initializes it empty. There is no CLI command to assign footswitches after the fact. The `rr_rig_generate` skill produces rigs with no footswitch assignments, requiring manual on-device configuration before a generated rig is playable in a live context.

## Intended Behavior

### `rr rig footswitch` commands

```
rr rig footswitch assign <switch> <block> [--rig <name|index>] [--label <text>] [--yes]
rr rig footswitch assign --auto [--force] [--rig <name|index>] [--yes]
rr rig footswitch clear <switch> [--rig <name|index>] [--yes]
rr rig footswitch show [--rig <name|index>]
rr rig footswitch scene <scene-num> <switch> [--rig <name|index>] [--yes]   # structure defined; not implemented
```

All subcommands require the device to be reachable; if not, exit 1 with the standard error message used by other `rr rig` subcommands.

**`--rig <name|index>`** identifies the target rig by name (case-insensitive) or 1-based index from `rr rig list`. When omitted, the active rig on the device is used.

Switch addresses use bank/position notation: `a1`–`a5` for the A bank (SW6–SW10) and `b1`–`b5` for the B bank (SW1–SW5). The A bank is active by default on power-on; the B bank requires holding a switch.

#### `assign <switch> <block>`

Assigns a single switch to toggle a named block on/off.

- `<switch>` — switch address (`a1`–`a5`, `b1`–`b5`)
- `<block>` — block name as it appears in the rig's chain (case-insensitive match)
- `--label <text>` — display label for the switch; defaults to the block name truncated to fit
- If `<switch>` is already occupied, prompts for confirmation before overwriting; `--yes` skips the prompt
- Exits 1 if no block in the rig matches `<block>`

**stderr (on success):** `Assigned <switch> → <block> (<rig name>)`

#### `assign --auto`

Assigns switches to assignable blocks in the rig's chain using a fixed priority order.

Blocks in the Amp, Cab, and Clone categories are excluded and never assigned by `--auto`. All other blocks are assignable.

Blocks are taken in chain slot order (lowest slot number first). The first N assignable blocks are mapped to the first N positions in the priority order: `a1`, `a2`, `a3`, `b1`, `b2`, `b3`, `a4`, `a5`, `b4`, `b5`.

**Additive by default:** switches that already have an assignment are skipped. Only empty switches are filled. No confirmation prompt is shown.

**`--force`:** clears all existing assignments first, then reassigns from scratch. Prompts for confirmation before proceeding; `--yes` skips the prompt.

If all applicable switches are already occupied and `--force` is not passed, exits 0 with:
```
Auto-assigned 0 switches (all occupied — use --force to reassign)
```

If the rig has more assignable blocks than available switch positions (10), excess blocks receive no assignment.

Labels default to the block name truncated to fit the device display.

**stderr:** one line per assignment (`Assigned <switch> → <block>`), followed by:
`Auto-assigned <N> switches (<rig name>)`

#### `clear <switch>`

Removes the assignment from a switch, leaving it unassigned. Prompts for confirmation; `--yes` skips the prompt.

- No-op if the switch is already unassigned (exit 0, no prompt)

**stderr (on success):** `Cleared <switch> (<rig name>)`

#### `show`

Prints the current footswitch assignments for the rig and lists unassigned blocks at the bottom. Does not modify device state. Reads from the device.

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

#### `scene <scene-num> <switch>` — structure defined, not implemented

This subcommand is specified here to establish the command surface for a future CO. In this CO, the implementation simply exits 1 with:

```
Error: scene assignment is not yet implemented.
```

Intended future behavior: assign footswitch `<switch>` to load scene number `<scene-num>` (1–10) when pressed. Scene-mode switches are mutually exclusive with effect-toggle assignment on the same switch.

### Shared behavior for modifying subcommands

`assign` and `clear` both follow the same persistence pattern:

1. Resolve the rig — by `--rig` if provided, otherwise the active rig on the device.
2. Apply the footswitch change.
3. Call `saveRig` to persist.
4. Re-export and overwrite the vault backup (`Rigs/<name>.md` and `Rigs/<name>.json`) to reflect final device state — matching the behavior of `rr rig update`.

### Update to `rr_rig_generate` skill (`SKILL.md`)

A new step is inserted between the current steps 6 and 7:

**Step 6.5 — Assign footswitches**

After the temp file is cleaned up, the skill assigns footswitches using explicit `rr rig footswitch assign <switch> <block> --rig <name> --yes` calls rather than `--auto`. The skill has musical context that chain order alone does not capture — it knows which blocks are performance-critical for the tone it just built and should assign the A bank switches accordingly.

The skill prioritizes blocks that a player is likely to toggle during a performance (drives, filters, modulation, delay, reverb) over set-and-forget blocks (gate, EQ). Amp and Cab blocks are not assigned. The specific priority is left to the skill's judgment based on the rig's musical context.

If any assignment call fails, report the failure but do not treat it as fatal — the rig was already pushed successfully.

The step 7 report should include the footswitch assignments made.

The skill's step 4 note (`Do not include footswitch...`) should be updated to clarify that footswitch assignment is handled by step 6.5 rather than `expandDefaults`.

## Out of Scope

- Scene content authoring (defining what block states constitute a scene)
- Scene-to-switch assignment implementation (the `scene` subcommand is spec'd but deferred)
- Footswitch color assignment
- Bulk reordering or relabeling of existing assignments

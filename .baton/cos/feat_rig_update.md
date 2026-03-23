---
created: 2026-03-20
---

# `rr rig update` — In-Place Rig Editing

## Problem

`rr rig push` always creates a new rig via `makeNewRig` + `saveRigAs`. There is no way to
modify an existing rig on the device without creating a duplicate. Editing a backed-up rig
JSON in the vault and pushing it would leave two rigs with the same name and require manual
cleanup.

The device exposes `saveRig` (no arguments) which saves the currently loaded rig in place,
preserving its ID and position in the rig list. This is the correct primitive for updates, but
nothing in the CLI exposes it.

## Intended Behavior

### `rr rig update <name|index>`

Reads the corresponding vault JSON (`Rigs/<name>.json`), loads the rig on the device, applies
the diff as targeted PUT calls, then calls `saveRig` to persist in place. No new rig is created.

**Workflow:**
1. Resolve the rig by name or index (same as `load`, `delete`, `rename`).
2. Load the vault JSON from `Rigs/<name>.json`. Fail with a clear error if no vault backup exists.
3. Call `loadRig` to make it the active rig on the device.
4. Fetch current device state for all rig sections (chain, blocks, footswitch, input, output, mix, rig).
5. Diff vault vs device state. Apply only changed properties — do not PUT sections that are
   identical, and do not PUT individual properties within a section that are unchanged.
6. For footswitch changes, follow the required PUT ordering (confirmed via live testing):
   a. PUT `ModeNew{N}` values first — changing switch mode resets label/colour if done together.
   b. PUT `UserFootSwitchText{N}` and `FootSwitchColour{N}` values second.
   c. PUT scene slot modes (`Scene{N}_{slot}_Mode`) last.
   Apply the same `filterFootswitch()` exclusions as `pushRig` (strip `Scene{N}`, `State2Scene{N}`,
   and `.rig`-format colour constants before any footswitch PUT).
7. Call `saveRig` to persist changes in place.
8. Re-export the rig and overwrite the vault backup to reflect the final device state.
9. Print `Updated: <name>` on success. Print each changed section on stderr as it is applied.

**Error handling:**
- If no vault backup exists: `Error: No vault backup found for "<name>". Run 'rr rig backup <name>' first.` Exit 1.
- If the rig is not found on device: same error as other commands (`Error: No rig named...`).
- If a PUT fails for a section: print a warning and continue with remaining sections (same
  pattern as `pushRig` block param failures). Report all failures at the end.
- If `saveRig` fails: print the error, do not overwrite the vault backup.

### Diff behavior

The diff operates at the property level within each section:

- **`rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`**: compare flat key-value
  pairs. PUT only the keys whose values differ.
- **`chain`**: compare slot layout (`ModuleType{N}`) and chain-level properties separately.
  If any slot changed, re-run the full slot placement sequence (`setModuleTypeInternal` for
  all slots) rather than trying to apply partial slot changes — partial slot changes can leave
  the chain in an inconsistent state.
- **`blocks`**: compare per-block property maps. PUT only blocks that have at least one changed
  property; within a block PUT only the changed properties.
- **`footswitch`**: compare flat key-value pairs with the three-step PUT ordering above.

Skip properties in the diff that are in `COMPUTED_BLOCK_PROPS` or the `filterFootswitch`
exclusion list — these are device-generated and should never be sent.

### Block param values

Block params are stored in device-internal units (not UI display units). Do not clamp or convert
values read from the vault. Pass them through unchanged, same as `pushRig`.

### Bank/switch address helpers

Expose two utility functions for use by the Claude skill and any future natural-language rig
editing tools:

```typescript
// A bank: physical switches 1–5 on the default bank. A1 = SW6, A2 = SW7, ..., A5 = SW10.
export function bankAtoSlot(position: number): number  // bankAtoSlot(1) → 6
export function bankBtoSlot(position: number): number  // bankBtoSlot(1) → 1
```

Export these from `src/lib/headrush.ts` alongside `ROUTING_NAMES` and `blockName2Url`.

## Out of Scope

- **Chain slot reordering**: if the vault has a different slot layout than the device, the
  update re-runs full slot placement. It does not attempt to detect moves vs adds/removes.
- **Creating new blocks**: `rr rig update` only applies diffs to existing rig state. To add a
  new block type that wasn't in the original rig, use `rr rig push` (creates a new rig) or
  a future `rr rig generate` variant.
- **`--dry-run`**: not in scope for this CO but a natural follow-on.
- **setlist assignment**: not updated by `rr rig update`. Use `rr rig push` with a `setlist`
  field in the JSON if setlist assignment is needed.
- **Footswitch scene presets** (`Scene{N}Slot{slot}Preset`): diffed and applied the same as
  other footswitch properties, but no higher-level scene management (create/delete scenes by
  name) is in scope here.

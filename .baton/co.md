---
created: 2026-03-22
---

<<<<<<< co/feat_rig_update/base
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
=======
# Rig generation workflow refinements

## Problem

The `rr_rig_generate` skill works but burns roughly 90% of its token budget on
boilerplate data navigation rather than tone reasoning. Four concrete issues
observed in the Gravity JM rig session (2026-03-22):

**1. Agent must produce 560 fields of footswitch/scene boilerplate.**
`rr rig push` currently requires a complete `RigDefinition` including all
footswitch and `Scene{N}/State2Scene{N}` slot data — 10 scenes × 14 slots × 2
states = 560 near-identical fields. The device initializes footswitch state
correctly on its own via `makeNewRig`. The agent generated all 560 fields anyway,
producing correct but redundant output at significant token cost.

**2. Agent reads the full API doc to get `moduleType` integers.**
`headrush-api.md` is too large to read in one call. The skill requires `moduleType`
per block, so the agent grepped for the section header then read it as a paginated
offset. These integers are stable per-block properties and should live in the block
schema files, not in a separate document requiring a dedicated read.

**3. No amp/cab model character reference exists.**
Selecting an amp model requires reading `Amp.json` to scan 53 model name strings,
then reasoning about which fits the description with no additional signal. A
character reference with one line per model makes selection a single targeted read.

**4. Annotated example files use the wrong serialization format.**
`docs/headrush/examples/` contains rigs captured via the `serializeBlock` API,
which returns a nested `{data: {BlockName: {childorder, children: {param: {type,
value}}}}}` format with display-unit values. `rr rig push` consumes flat normalized
0–1 device-internal values. The skill instructions described a third format. The
annotated examples have caused format confusion in every rig generation session and
provide no value that vault rigs don't provide in the correct format.
>>>>>>> main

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

<<<<<<< co/feat_rig_update/base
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
=======
### 1. `rr rig push` accepts a partial definition

When `rr rig push` receives a JSON file that lacks a `footswitch` key, the CLI
calls `expandDefaults(partial)` before pushing. Detection is by absence of
`footswitch` — no flag required.

`expandDefaults` fills all structural sections using these values, sourced from
`Wd4.json` (the most practiced real-world rig in the vault) except where noted:

```json
"rig": {
  "PresetName": "<from partial.name>",
  "Tempo": 0.4280952215194702,
  "TempoFromMaster": true,
  "MIDIOut": "",
  "ExtAmp": 0,
  "RigCurPedalAB": false
},
"input": {
  "InputGain": 0.8611111044883728,
  "GateThresh": 0,
  "GateRelease": 0.2994985282421112,
  "FilterThreshold": 0,
  "Lock": false,
  "RigInput": false,
  "PPTInGain": 0.5,
  "PPTMono": false,
  "PPTRange": 1,
  "PPTTrigThresh": 0,
  "PPTEndThresh": 0.5,
  "PPTRetrigger": true,
  "PresetName": ""
},
"inputVocal": {
  "GateThresh": 0.5,
  "GateRelease": 0.2994985282421112,
  "FilterThreshold": 0,
  "EQHigh": 0.5, "EQHighF": 0.21384866535663605,
  "EQMid": 0.5,  "EQMidF": 0.07448714226484299,
  "EQLow": 0.5,  "EQLowF": 0.389192670583725,
  "HP": 0,
  "LockVox": false,
  "PresetName": ""
},
"output": {
  "RigVolume": 0.47291669249534607,
  "RigWidth": 1,
  "ToAmpGain": 0.4624999761581421,
  "PresetName": ""
},
"outputVocal": {
  "RigVolume": 0.625,
  "RigWidth": 1,
  "PresetName": ""
},
"mix": {
  "Para1Level": 0.75,
  "Para1Pan": 0.5,
  "Para2Level": 0.75,
  "Para2Pan": 0.5,
  "ParaDelay": 0.5,
  "ParaXFade": 0.5,
  "PresetName": ""
}
```

Note: `mix` uses neutral symmetric defaults rather than Wd4's values — Wd4's
Para1/2 levels are dialed in for that rig's specific parallel routing and would
be wrong for a fresh S-routing rig.

`footswitch` is omitted entirely. The device initializes it on `makeNewRig`.

The agent partial payload format becomes:

```json
{
  "name": "Gravity JM",
  "chain": {
    "routing": 0,
    "isStereo": true,
    "slots": [...]
  },
  "blocks": { ... }
}
```

`rr rig backup` output is unchanged — it continues to export full `RigDefinition`
objects as today.

### 2. Embed `moduleType` in each block schema file

Add a top-level `moduleType` integer field to each of the 136 block schema `.json`
files under `docs/headrush/block-schemas/`. Example:

```json
{
  "moduleType": 67,
  "Gate": {
    "Threshold": { "type": "number", "min": -120.0, "max": 0.0, ... },
    ...
  }
}
```

The agent reads the block schema and gets both parameters and `moduleType` in one
call. The API doc read for the module type index is eliminated.

### 3. Add amp and cab character reference

`docs/headrush/amp-models.md` has been created and is ready for the agent to use.
It covers all 53 Amp models, all 15 Cab types, and all 8 Mic types, each with
real-world reference and a one-line character description. Source: Roby Rocks
"Headrush Models List" FW 4.0.0 (19.11.2024), cross-referenced against `Amp.json`
and `Cab.json`. `Type` and `CabType` values are the raw integers from those schema
files (not normalized).

No further action required for this item — the file exists at the correct path.

### 4. Delete annotated examples; annotate vault rigs

Delete `docs/headrush/examples/` entirely — all three files. They use the
`serializeBlock` wire format and have caused format confusion in every session.

### 5. Update skill instructions

Replace relevant sections of rr_rig_generate `SKILL.md` with:

**Block parameter format:** Flat key/value pairs. Values are normalized 0–1
device-internal units — not display-unit values (Hz, dB, ms), not typed node
wrappers (`{type, value}`). The format in `Rigs/Wd4.json` is the canonical
reference. The schema files document display-unit ranges for human orientation;
do not use those values directly.

**`moduleType`:** Read from the `moduleType` field at the top of each block's
schema file. Do not read `headrush-api.md` for this.

**Amp/cab selection:** Read `amp-models.md` first to identify the right model by
name and index, then read the block schema for parameter ranges.

**Structural defaults:** Omit `footswitch`, `input`, `inputVocal`, `output`,
`outputVocal`, `mix`, and `rig` (except `name`) from the generated file. The CLI
fills them via `expandDefaults`.

**Vault rig examples:** Optional. Use only when matching a specific well-known
tone — grep for a hashtag, read the matching `.json`.

## Out of Scope

- Custom footswitch assignments or scene management (future CO)
- ReValver amp character reference (can follow in a subsequent pass)
- Changes to `rr rig backup` output format
- Automated hashtag search tooling
>>>>>>> main

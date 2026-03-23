---
created: 2026-03-22
---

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

## Intended Behavior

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

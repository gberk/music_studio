# Headrush API — Outstanding Experiments

Things we still need to confirm live before the CO is ready to submit to baton.
Check items off as they're captured and update `headrush-api.md` with findings.

---

## Write Workflows

- [x] **Edit + Save (overwrite)** — confirmed in `headrush-api.md`
- [x] **Edit + Save As New Rig** — confirmed in `headrush-api.md`
- [x] **Edit + Discard** — confirmed in `headrush-api.md`
- [x] **Create New Rig** — confirmed in `headrush-api.md`

For each: copy as cURL from DevTools Network tab. Also check the WS Messages tab for any JSON frames that fire alongside the HTTP call.

---

## Routing Type Examples

Load a rig with each uncaptured routing type, then run:
`GET /api/v1/subtree/Evil/Engine/Patch/Chain`
Record which slots are occupied, their `EffectType`, and serialize all blocks. Save as `docs/headrush-rig-example-N.json` and update the routing table in `headrush-api.md`.

| Value | Name       | Status |
|-------|------------|--------|
| 0     | S          | ✓ `headrush-rig-example-3.json` |
| 1     | SPS-1      | ✓ `headrush-rig-example-2.json` |
| 2     | SPS-2      | not captured |
| 3     | SPS-3      | not captured |
| 4     | PS-1       | not captured |
| 5     | Vocal      | ✓ `headrush-rig-example.json` |
| 6     | Dual       | not captured — priority (stereo/dual-amp) |
| 7     | Dual Vox-4 | not captured |
| 8     | Dual Vox-2 | not captured |
| 9     | DualGuit   | not captured — priority (guitar+vocal) |

---

## Clone File Extensions

| Clone Type  | Extension | Confirmed |
|-------------|-----------|-----------|
| SuperClone  | `.sc`     | ✓ `/media/FILES/Tone Junkie/JA100 1 SuperClone.sc` |
| Amp Clone   | `.ac`     | ✓ `/media/FILES/Tone Junkie/67 DLX DRV CH1 CLN.ac` |
| Pedal Clone | `.pc`?    | not confirmed — load a rig with a USB Pedal Clone |

---

## Other Engine Objects (discovered, not yet documented)

While pulling `/Evil/Engine`, we found several objects beyond `Patch` and `FootSwitch` that
haven't been explored. Listed here for future investigation:

- [ ] **`/Evil/Engine/AudioCtrl/Input`** — input gain/routing? Possibly global, but may be rig-scoped.
- [ ] **`/Evil/Engine/AudioCtrl/Tuner`** — tuner settings/state.
- [ ] **`/Evil/Engine/CPUMeter`** — CPU load readout. Probably read-only/monitoring only.
- [ ] **`/Evil/Engine/FFTCtrl`** — likely FFT/spectrum data for the UI visualizer. Probably read-only.
- [ ] **`/Evil/Engine/GlobalEQAmp`** and **`/Evil/Engine/GlobalEQMain`** — device-level EQ (global, not per-rig). Could be useful for a future `rr device eq` command.
- [ ] **`/Evil/Engine/MIDIOutCtrl`** — MIDI output control. We know `ShowAlt` is a property here from bundle analysis. Worth documenting for future MIDI CO.
- [ ] **`/Evil/Engine/Mic`** and **`/Evil/Engine/MicDryOut`** — microphone input settings.
- [ ] **`/Evil/Engine/Patch/Input`** and **`/Evil/Engine/Patch/Input_Vocal`** — per-rig input settings. Likely rig-scoped and should be in `RigDefinition`.
- [ ] **`/Evil/Engine/Patch/Output`** and **`/Evil/Engine/Patch/Output_Vocal`** — per-rig output settings. Same — likely rig-scoped.
- [ ] **`/Evil/Engine/Patch/Mix`** — probably the mix/blend control. Rig-scoped.
- [ ] **`/Evil/Engine/Patch/CurrentBlock`** — likely tracks which block is currently selected in the UI. Probably read-only/runtime state, not rig data.
- [ ] **`/Evil/Engine/Pedal1`** and **`/Evil/Engine/Pedal2`** — expression pedal assignments. May be rig-scoped.
- [ ] **`/Evil/Engine/Settings/Audio`**, **`/Evil/Engine/Settings/ExpressionPedal`**, **`/Evil/Engine/Settings/General`**, **`/Evil/Engine/Settings/Midi`**, **`/Evil/Engine/Settings/StorageInfo`** — device-level settings. Probably global, not per-rig.
- [ ] **`/Evil/Engine/Tempo`** — global tempo/tap state. Rig has its own `Tempo`; this may be the master clock.

**Priority for this CO:** `Patch/Input`, `Patch/Output`, `Patch/Input_Vocal`, `Patch/Output_Vocal`, `Patch/Mix` — confirmed rig-scoped, documented in `headrush-api.md`. `Pedal1`/`Pedal2` left for later (no expression pedal to test with).

**Tempo** — `/Evil/Engine/Tempo` documented. Device-global master clock; RiffRaft `rr play` integration is a separate CO (`feat_headrush_tempo_sync` or similar).

**Future COs to capture here when drafting:**
- `feat_headrush_tempo_sync` — `rr play <song>` sets device tempo from song BPM in vault; also `rr tempo <bpm>` as a standalone primitive
- `feat_headrush_daw_integration` — USB audio routing, output level control from CLI; depends on confirming whether Core supports USB audio at driver level

---

## Footswitch Modes and Scenes

The Headrush supports at least two footswitch modes:
- **Stomp mode** — each footswitch toggles an individual block on/off (maps to `On{N}` per slot)
- **Scene mode** — named snapshots (e.g. "Lead", "Rhythm") that switch multiple blocks on/off simultaneously

We captured `labels` (footswitch label strings) and `RigCurPedalAB` on `/Evil/Engine/Patch/Rig`, but haven't found the scenes/snapshot object yet. Scenes likely affect `RigDefinition` — if they're stored in the rig file, they need to be in the type definition and backup/push workflow.

- [x] **Discover scenes API** — found at `/Evil/Engine/FootSwitch`. Fully documented in `headrush-api.md`.
- [x] **Capture a rig with scenes configured** — confirmed. Scene 3 (TEST SCENE) captured: `_Mode` values encode `0`=not controlled, `1`=turn on, `2`=turn off per slot.
- [x] **Confirm FootSwitch is rig-scoped** — confirmed. Different rig has completely different switch assignments and scene data. Must be exported/restored with rig.
- [ ] **Confirm B-bank behavior on Core** — Core has 5 physical switches; API exposes 10. Hypothesis: switches 6–10 = B bank via hold. Needs live test.
- [x] **Looper API** — confirmed no API exists. The looper is a dedicated hardware feature that does not appear in the object tree even with the looper UI open. CLI control of the looper is not possible via this API.
- [ ] **Looper block (FX-Loop)** — `moduleType=271` (FX-Loop) is the FX loop send/return block, distinct from the hardware looper. Load a rig with FX-Loop in the chain to capture its properties.

---

## Future COs (discovered during API exploration)

- **`feat_headrush_setlists`** — `/Evil/API/Setlists` is fully featured: `loadSetlist`, `saveSetlist`, `getSetlist`, `deleteSetlist`, `renameSetlist`, `deleteSetlistRig`. Device already has 9 setlists organized by instrument type (01 GUITAR, 02 GUITAR & VOX, 03 VOX, 04 BASS, 05 SYNTH, etc.). Natural CLI: `rr setlist list`, `rr setlist load <name>`, `rr setlist add <rig>`.
- **`feat_headrush_tempo_sync`** — `PUT /Evil/Engine/Tempo` with `{"Tempo": (BPM-30)/210}`. `rr play <song>` sets device tempo from song BPM in vault; also `rr tempo <bpm>` as a standalone primitive.
- **`feat_headrush_daw_integration`** — USB audio routing, output level control from CLI. Depends on confirming whether Core supports USB audio at driver level. Output routing (`ToAmpGain`, `RigInput`, `RigWidth`) is API-accessible.
- **`feat_headrush_looper`** — Hardware looper has no API; cannot be controlled via CLI. Closed — not feasible.
- [ ] **Confirm B-bank behavior on Core** — the Core has 5 physical switches but the API exposes 10 slots. Hypothesis: switches 6–10 are the B bank, accessed by holding a switch on the Core. Test by assigning something to switch 6–10 in the UI and observing what physical action triggers it.

---

## Block Schema File Organization

`headrush-block-schemas.json` is a single 420KB file with all 136 primary block schemas. Should be split for usability.

- [ ] **Split into per-block files** — one file per block type, e.g. `block-schemas/AIR_Reverb.json`, `block-schemas/Para_EQ.json`, etc. Filename matches the URL-encoded block name (underscores for spaces).
- [ ] **Create an index file** — `block-schemas/index.json` (or `.md`) summarizing each block: name, category, brief description of what it does, and a list of its parameter names. This lets the agent (and humans) find the right block without opening every schema file.
- [ ] **Organize by category** — the API exposes `BlockSelectorCategories` / `BlockSelectorCategoriesForDisplay`. Consider subdirectories per category (e.g. `block-schemas/Amp/`, `block-schemas/Reverb/`, `block-schemas/Drive/`) with the index at the top level.
- [ ] **Update CO and API docs** — `feat_headrush_rig_client.md` and `headrush-api.md` reference `headrush-block-schemas.json` directly; update those references once the split is done.

---

## Confirmed (no longer needed)

- ~~PATCH vs PUT body shape~~ — confirmed `PUT /api/v1/object-properties/{path}` with `{ propertyName: value }`
- ~~Block name URL encoding~~ — confirmed underscores (`AIR_Reverb`, `Para_EQ`)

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
Record which slots are occupied, their `EffectType`, and serialize all blocks. Save as `docs/headrush/examples/headrush-rig-example-N.json` and update the routing table in `headrush-api.md`.

| Value | Name       | Status |
|-------|------------|--------|
| 0     | S          | ✓ `docs/headrush/examples/headrush-rig-example-3.json` |
| 1     | SPS-1      | ✓ `docs/headrush/examples/headrush-rig-example-2.json` |
| 2     | SPS-2      | not captured |
| 3     | SPS-3      | not captured |
| 4     | PS-1       | not captured |
| 5     | Vocal      | ✓ `docs/headrush/examples/headrush-rig-example.json` |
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
- [ ] **Looper block (FX-Loop)** — `moduleType=277` (FX-Loop, firmware 5.2.0) is the FX loop send/return block, distinct from the hardware looper. Load a rig with FX-Loop in the chain to capture its properties.

---

## Future COs (discovered during API exploration)

- **`feat_headrush_setlists`** — CO drafted at `feat_headrush_setlists.md`. Blocked on: **confirm whether an "add rig to setlist" API method exists**. Known methods do not include one explicitly. Probe: use the web UI to add a rig to a setlist while watching DevTools Network tab, copy as cURL.
- **`feat_headrush_tempo_sync`** — `PUT /Evil/Engine/Tempo` with `{"Tempo": (BPM-30)/210}`. `rr play <song>` sets device tempo from song BPM in vault; also `rr tempo <bpm>` as a standalone primitive.
- **`feat_headrush_daw_integration`** — USB audio routing, output level control from CLI. Depends on confirming whether Core supports USB audio at driver level. Output routing (`ToAmpGain`, `RigInput`, `RigWidth`) is API-accessible.
- **`feat_headrush_looper`** — Hardware looper has no API; cannot be controlled via CLI. Closed — not feasible.
- **Built-in block reference** — longer-term: a catalog (vault notes or doc) mapping Headrush's obfuscated names to real-world equivalents with a brief character description. E.g., "Plexiglas 100W → Marshall Super Lead 100W, bright/aggressive British crunch." Useful in both directions: (1) as user reference when making specific rig requests ("give me a Plexiglas with a Greenback cab"), and (2) as a decode ring after generation ("the agent picked Treadplate Modern — that's a Mesa Dual Rectifier, makes sense"). Scope: at minimum amp types and cab types; drive blocks if time allows. May overlap with or merge into the clone catalog effort — revisit when drafting that CO.
- [ ] **Confirm B-bank behavior on Core** — the Core has 5 physical switches but the API exposes 10 slots. Hypothesis: switches 6–10 are the B bank, accessed by holding a switch on the Core. Test by assigning something to switch 6–10 in the UI and observing what physical action triggers it.

---

## Block Schema File Organization

**Status: 85/136 files created**, organized into `docs/headrush/block-schemas/{Category}/` with 13 categories. No index yet. Agent was cut off due to usage limits.

Category file counts (as of last run): Drive: 22, Modulation: 16, Delay: 9, Filter: 7, Pitch: 6, EQ: 5, Dynamics: 5, Reverb: 4, Amp: 4, Utility: 3, Cab: 2, Vocal: 1, Clone: 1.

- [ ] **Complete missing files** — read `docs/headrush/headrush-block-schemas.json`, find blocks without a corresponding `docs/headrush/block-schemas/{Category}/{Block_Name}.json`, create them. Do not overwrite existing files. Category assignments:
  - `Amp` — Amp, ReValver Amp; `Cab` — Cab, ReValver Cab, IR, IR (1024); `Clone` — Amp Clone, Pedal Clone, SuperClone
  - `Drive` — OD/dist/fuzz; `Dynamics` — comp/gate/noise; `EQ` — all EQ types; `Filter` — wah/filter
  - `Modulation` — chorus/flanger/phaser/trem/vibe/rotary; `Delay` — all delays; `Reverb` — all reverbs
  - `Pitch` — harmony/wham/octave/detune/drop/12-string; `Vocal` — Vocal Harmony, Auto-Tune, Vocal Doubler, Vocal Stutter, Vocal Distortion, Vocoder, De-Esser
  - `Utility` — Volume, FX-Loop, Kill Seq, Hold, Splicer, Panner, Auto Swell, Sustain, Feedback, DB-33, Electric, Hybrid, Ring Mod, Acoust Sim, Acoustic Pre, Treble Booster
- [ ] **Create index** — `docs/headrush/block-schemas/index.md` with a table per category: block name, file link, one-line description, 2–4 key parameters. Section order: Amp, Cab, Clone, Drive, Dynamics, EQ, Filter, Modulation, Delay, Reverb, Pitch, Vocal, Utility.
- [ ] **Update references** — once complete, update `headrush-api.md` and `feat_headrush_rig_client.md` to point to `block-schemas/` instead of `headrush-block-schemas.json`.

---

## Per-Type Parameter Mapping

The block schemas in `docs/headrush/headrush-block-schemas.json` (and `docs/headrush/block-schemas/`) represent the **union** of all parameters across all model types within a block. The `Type` field on multi-model blocks (Amp, Cab, Drive, etc.) selects the model, and the device UI shows/hides parameters accordingly — but the schema doesn't capture which parameters belong to which type.

This matters for `rr_rig_generate`: to set musically correct parameter values, the skill needs to know which params are actually active for the selected amp/cab/drive type.

### Probe approach

**Prerequisites:** A rig with the target block type (e.g., Amp) already in its chain, loaded on the device. WebSocket open (required for writes).

**For each block with a `Type` enum (at minimum: Amp, Cab, Drive — likely others):**

1. Loop through each `Type` value (e.g., Amp has 53 types, 0–52)
2. `PUT /api/v1/object-properties/Evil/Engine/Patch/{BlockName}` with `{"Type": N}`
3. Immediately `GET /api/v1/subtree/Evil/Engine/Patch/{BlockName}`
4. Record the full property snapshot for that type
5. After all types captured, discard changes (do not save the rig)

**Output:** `docs/headrush/block-schemas/{Category}/{Block_Name}-type-params.json` — a map of type name → parameter snapshot:
```json
{
  "59 Tweed Deluxe": { "GainA": 0.5, "Bass": 0.5, "Treble": 0.5, ... },
  "89 SL-100 Drive": { "GainA": 0.5, "GainB": 0.5, "Bass": 0.5, ... },
  ...
}
```

Diff snapshots offline to determine which params are type-specific vs shared across all types.

**Blocks to probe (priority order):**
- [ ] **Amp** — 53 types (0–52), most important for rig generate
- [ ] **Cab** — check if Cab has per-type param variation
- [ ] **Drive** — likely has per-type variation (different pedal circuits)
- [ ] Other blocks with `Type` enums — check each schema file for a `Type` field

**Notes:**
- This requires the write API (WebSocket + PUT), not read-only
- Run with `--yes`-style automation; no user interaction needed mid-loop
- Discard rig edits at end of session (do not save) so device state is preserved
- A script is more reliable than an agent for a tight loop like this — consider `src/scripts/probe-type-params.ts` as a one-off dev tool
- **Pre-check:** Once `rr rig backup` is working, export several real rigs from the device and compare serialized Amp blocks across different Type values. If irrelevant params are omitted from the serialized JSON (rather than zeroed), that gives us the mapping for free from real rigs without needing the write loop. The three existing examples don't help — they use ReValver Amp (opaque blob format) or no amp at all.

---

## Confirmed (no longer needed)

- ~~PATCH vs PUT body shape~~ — confirmed `PUT /api/v1/object-properties/{path}` with `{ propertyName: value }`
- ~~Block name URL encoding~~ — confirmed underscores (`AIR_Reverb`, `Para_EQ`)

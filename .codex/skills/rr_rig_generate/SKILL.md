---
name: rr_rig_generate
description: Generate and push a Headrush Core guitar rig from a natural-language tone description. Use when the user asks for a rig like "Blue Sky tone", "crunchy rock with slapback", or "clean Fender with chorus".
---

# Rig Generate

Translate the user's tone description into a valid partial `RigDefinition` JSON and push it to the Headrush Core with `rr rig push`.

## Workflow

### 1. Interpret the Tone

Break the request into a practical signal chain:

- Pre-amp effects: gate, compressor, wah, boost, drive, fuzz, distortion.
- Amp character: clean, edge-of-breakup, crunch, high-gain, bass, acoustic.
- Cab or IR.
- Modulation: chorus, flanger, phaser, tremolo, vibrato, rotary.
- Time effects: slapback, tape delay, analog delay, digital delay, spring/room/plate/ambient reverb.
- Utility: EQ, volume, routing, stereo width.

Default to routing `0` (`S`, single guitar series path) unless the user explicitly asks for vocal, dual-path, or parallel processing.

### 2. Choose Amp and Cab Models

If the rig uses an Amp or Cab block, read `docs/headrush/amp-models.md` before the block schema. Use its raw integer `Type`, `CabType`, and `Mic` values directly; these are device enum values, not normalized 0-1 values.

### 2b. Consider a NAM capture for the amp

A Neural Amp Modeler (NAM) capture is often closer to a specific real amp than the built-in Amp models. Prefer one when the tone names a particular amp or record. All of this goes through the Headrush, which holds the Tone 3000 login:

1. `rr nam list` shows the models already on the device. Reuse one if it fits.
2. Otherwise, `rr nam search "<amp or song>" --gear amp --json` (or `--gear amp-cab`). Favor tones with many downloads, and A2 models over legacy A1. A song-named pack can be worth a look, but read its description: some are pedal captures (for example a fixed wah), not amps.
3. `rr nam models <toneId>` lists the models; `rr nam pull <toneId> <modelId> --name "<short name>"` downloads one and prints its `LoadedClone` path.

Block rules (schema: `docs/headrush/block-schemas/Clone/Neural_Amp_Modeler.json`):

- `"LoadedClone": "Neural Amp Modeler/Tone 3000/<name>.nam"`, exactly as `rr nam list` or `rr nam pull` prints it.
- `gear: "amp"` captures are amp only, so put an `IR` or `IR (1024)` block right after the NAM block. `amp-cab` and `full-rig` captures already include the cab: no IR.
- Set `"tails": false` on the chain. The device disables Tails while a NAM block is in the chain.
- Values are normalized 0–1 across the schema's display range: `Input` 0.5 = 0 dB (range ±20 dB), `Output` 0.5 = 0 dB (±40 dB), `Bass`/`Middle`/`Treble` 0.5 = 5 of 10, `Threshold` 0.3 = −70 dB (range −100 to 0 dB).
- `"OutputMode": 2` (Normalize) evens out loudness between captures; `"Gate": true` uses the block's own gate, so no separate Gate block is needed.
- For IRs, `Impulse Responses/Choptones/` and `Impulse Responses/User/` on the device hold 4x12 and other cabs; set both `IR` (path) and `IRName` (file name without `.wav`).

Reference rigs on the device: "Garcia Trio Wolf" (Twin Reverb NAM → IR), "Garcia Trio Tiger" (Deluxe Reverb NAM → IR), "Money for Nothing" (cocked Black Wah → JCM800 NAM → 4x12 IR).

### 3. Read Block Schemas

Use `docs/headrush/block-schemas/index.md` to identify valid blocks. For each selected block, read:

```text
docs/headrush/block-schemas/{Category}/{BlockName}.json
```

The schema gives:

- `moduleType`, used in `chain.slots`.
- Valid parameter names, ranges, units, and enum values.

Only use blocks whose schema files exist.

### 4. Build the Partial RigDefinition

Create a JSON object with only these top-level fields:

- `name`
- `chain`
- `blocks`

Do not include `footswitch`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`, or `rig`. The CLI expands missing structural fields via `expandDefaults`.

Example:

```json
{
  "name": "Gravity JM",
  "chain": {
    "routing": 0,
    "isStereo": true,
    "slots": [
      { "slot": 1, "moduleType": 55, "blockName": "Gate", "effectType": 0, "on": true },
      { "slot": 2, "moduleType": 1, "blockName": "Amp", "effectType": 0, "on": true },
      { "slot": 3, "moduleType": 7, "blockName": "Cab", "effectType": 0, "on": true },
      { "slot": 4, "moduleType": 105, "blockName": "Chorus", "effectType": 0, "on": true }
    ]
  },
  "blocks": {
    "Gate": {
      "Threshold": 0.3,
      "Release": 0.05,
      "On": true
    },
    "Amp": {
      "Type": 12,
      "Gain": 0.45,
      "Bass": 0.5,
      "Mid": 0.55,
      "Treble": 0.6,
      "Presence": 0.5,
      "Volume": 0.65,
      "On": true
    },
    "Cab": {
      "CabType": 3,
      "Mic": 0,
      "MicDistance": 0.3,
      "On": true
    },
    "Chorus": {
      "Rate": 0.25,
      "Depth": 0.4,
      "Mix": 0.35,
      "On": true
    }
  }
}
```

## Field Rules

`name`: Preset name shown on the device.

`chain.routing`: Integer, not a string.

| Integer | Name | Use for |
| --- | --- | --- |
| 0 | S | Single guitar path; default |
| 1 | SPS-1 | Series-parallel split, guitar only |
| 5 | Vocal | Vocal or combined voice/guitar |
| 9 | DualGuit | Guitar and vocal in parallel paths |

`chain.isStereo`: Use `true` for most clean, ambient, modulation, and stereo delay rigs. Use `false` for intentionally mono rigs.

`chain.slots`: `slot` is 1-indexed from 1 to 14. `moduleType` comes from the top-level `moduleType` field in the block schema. `blockName` matches the schema filename display name. Leave `effectType` as `0` unless repo docs say otherwise. `blockName` is authoritative: module-type numbers are firmware-specific, so `rr rig push` re-resolves each slot's number from its name against the device's live table and warns if the stored number was stale.

Block parameter values: Use flat key/value pairs. Most continuous values are normalized 0-1 device-internal values, not display units such as Hz, dB, or ms, and not typed wrappers like `{"type": 0, "value": ...}`. Respect enum and integer values documented by schema files or `amp-models.md`.

Vault rig examples: Optional. Use them only when matching a specific well-known tone. Search `~/Obsidian/Music_Studio/Rigs/*.json` for related tags or names, then read the matching JSON to see real normalized values.

## Push and Footswitches

1. Write the partial definition to `/tmp/rr_generated_rig.json`.
2. Push it:

   ```bash
   rr rig push /tmp/rr_generated_rig.json
   ```

3. Remove the temp file after a successful or failed push.
4. If appropriate, assign performance-critical blocks with explicit commands:

   ```bash
   rr rig footswitch assign <switch> <block> --rig <name> --yes
   ```

Prioritize blocks a player toggles during a performance: drives, filters, modulation, delay, and reverb. Usually skip always-on utility blocks, Amp, and Cab. If a footswitch assignment fails after the rig is pushed, report it but do not treat the rig generation as failed.

## Report

Tell the user:

- Rig name.
- Vault path reported by `rr rig push`.
- Signal chain in order.
- Footswitch assignments, if any.
- Notable musical or technical choices.

## Constraints

- Use only blocks with schema files under `docs/headrush/block-schemas/`.
- Keep values within schema-valid ranges.
- Keep the generated file to `name`, `chain`, and `blocks`.
- Prefer common, musical block combinations unless the user requests something unusual.
- Stop and report validation errors if `rr rig push` exits nonzero.

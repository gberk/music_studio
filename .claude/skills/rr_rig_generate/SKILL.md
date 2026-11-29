---
name: rr_rig_generate
description: Generate a Headrush Core rig from a natural language tone description — "give me a rig for Blue Sky", "crunchy rock with slapback", "clean Fender with chorus". Reads block schemas and vault rig examples, builds a complete RigDefinition, and pushes it to the device via rr rig push.
allowed-tools:
  - Bash
  - Read
  - Write
---

# Rig Generate

The user has described a tone or rig. Your job is to translate that description into a valid partial `RigDefinition` JSON and push it to the Headrush Core device.

## Workflow

### 1. Reason about the tone

Break the description into signal-chain components:
- Pre-amp effects: compressor, wah, boost, drive/fuzz/distortion
- Amp type: clean, crunch, high-gain, bass, acoustic
- Cab/IR
- Modulation: chorus, flanger, phaser, tremolo, vibrato, rotary
- Time-based: delay type (tape, analog, digital, slapback), reverb type (spring, room, plate, ambient)
- Utility: gate, EQ, volume

Default to routing `0` (S — single guitar series path) unless the description explicitly calls for vocal or dual-path processing.

### 2. Select amp/cab model (if using Amp or Cab block)

Read `docs/headrush/amp-models.md` first. It lists all 53 Amp models, 15 Cab types, and 8 Mic types with one-line character descriptions and their raw integer `Type`/`CabType` values. Use this to pick the right model before reading the block schema.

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

### 3. Read block schemas

For each block you plan to use, read its schema file at `docs/headrush/block-schemas/{Category}/{BlockName}.json`. This gives you:
- `moduleType` — the integer needed for `chain.slots` (top-level field in the schema file)
- Available parameters, their types, ranges, and units

Only use blocks whose schema files exist. Block names and categories are listed in `docs/headrush/block-schemas/index.md`.

### 4. Build the partial RigDefinition

Produce a JSON object with only `name`, `chain`, and `blocks`. The CLI fills all structural fields (`rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`, `footswitch`) via `expandDefaults` when it detects the absence of `footswitch`.

```json
{
  "name": "Gravity JM",
  "chain": {
    "routing": 0,
    "isStereo": true,
    "slots": [
      { "slot": 1, "moduleType": 55, "blockName": "Gate",  "effectType": 0, "on": true },
      { "slot": 2, "moduleType": 1,  "blockName": "Amp",   "effectType": 0, "on": true },
      { "slot": 3, "moduleType": 7,  "blockName": "Cab",   "effectType": 0, "on": true },
      { "slot": 4, "moduleType": 105, "blockName": "Chorus","effectType": 0, "on": true }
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

#### Field rules

**`name`** — the preset name that will appear on the device.

**`chain.routing`** — integer, not string:
| Integer | Name     | Use for |
|---------|----------|---------|
| 0       | S        | Single guitar path (default) |
| 1       | SPS-1    | Series-parallel split, guitar-only |
| 5       | Vocal    | Vocal or combined voice+guitar |
| 9       | DualGuit | Guitar + vocal in parallel paths |

**`chain.isStereo`** — set `true` for stereo rigs (most clean/modulation rigs), `false` for mono.

**`chain.slots`** — `slot` is 1-indexed (1–14). `moduleType` comes from the top-level `moduleType` field in the block's schema file. `blockName` is the display name matching the schema filename (underscores to spaces). Leave `effectType` as `0`.

**Block parameter values** — flat key/value pairs. Values are normalized 0–1 device-internal units — **not** display-unit values (Hz, dB, ms) and **not** typed node wrappers (`{type, value}`). The schema files document display-unit ranges for human orientation (so you know what 0.5 means in context); do not use those values directly. The format in vault rig files (`~/Obsidian/Music_Studio/Rigs/*.json`) is the canonical reference.

**`moduleType`** — read from the `moduleType` field at the top of each block's schema file. Do not read `headrush-api.md` for this. `blockName` is authoritative: module-type numbers are firmware-specific, so `rr rig push` re-resolves each slot's number from its name against the device's live table and warns if the stored number was stale.

**Amp/cab selection** — use the `Type` integer from `amp-models.md` directly as the block param value (it is already a device-internal integer, not normalized).

**Do not include** `footswitch`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`, or `rig` in the generated file. The CLI fills them via `expandDefaults`.

### 5. Vault rig examples (optional)

Use only when matching a specific well-known tone. Grep for a hashtag in `~/Obsidian/Music_Studio/Rigs/`, then read the matching `.json` to see how a real rig is structured. Vault rigs use the correct flat normalized format.

### 6. Write and push

1. Write the partial RigDefinition to a temp file: `/tmp/rr_generated_rig.json`
2. Push it: `rr rig push /tmp/rr_generated_rig.json`
3. Clean up: `rm /tmp/rr_generated_rig.json`

### 7. Report

Tell the user:
- The rig name
- The vault path where it was saved (reported by `rr rig push`)
- The signal chain (block list in order)
- Any notable choices or trade-offs

## Constraints

- Only use blocks whose schema files exist under `docs/headrush/block-schemas/`
- Only use parameter values within the documented ranges for each block
- `chain`, `blocks`, and `name` are the only required top-level fields
- Prefer well-known, musically effective block combinations over obscure ones
- Default to S routing (0) unless the description calls for vocal or dual-path

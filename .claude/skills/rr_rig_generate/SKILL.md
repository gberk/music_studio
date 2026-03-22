---
name: rr_rig_generate
description: Generate a Headrush Core rig from a natural language tone description — "give me a rig for Blue Sky", "crunchy rock with slapback", "clean Fender with chorus". Reads block schemas and vault rig examples, builds a complete RigDefinition, and pushes it to the device via rr rig push.
allowed-tools:
  - Bash
  - Read
  - Write
---

# Rig Generate

The user has described a tone or rig. Your job is to translate that description into a complete, valid `RigDefinition` JSON and push it to the Headrush Core device.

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

### 2. Read block schemas

Read `docs/headrush/block-schemas/index.md` for the full listing of available block types, grouped by category. For each block you plan to use, read the corresponding JSON schema file under `docs/headrush/block-schemas/{Category}/{BlockName}.json` to get:
- Available parameters, their types, ranges, and units
- Enum options and their string/integer values

Only use blocks listed in the index. Unknown block types will fail validation.

### 3. Look up moduleType integers

Read `docs/headrush/headrush-api.md` and find the "Block Module Type Index" section. Each block type has an integer (0–271); the index position in the `MODULE_TYPE_NAMES` array is the `moduleType`. You need this integer for each block's `chain.slots` entry.

### 4. Read vault rig examples

Read one or more complete rig files from `~/Obsidian/Music_Studio/Rigs/*.json` that match the routing type you're using. These show the exact structure for `rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`, and `footswitch` — fields you must populate but which are not determined by the tone description. Copy reasonable defaults from a real vault rig of the same routing type.

Also consult the annotated examples in `docs/headrush/examples/` if vault rigs are not available:
- `docs/headrush/examples/headrush-rig-example.json` — Vocal routing (routing=5)
- `docs/headrush/examples/headrush-rig-example-2.json` — SPS-1 routing (routing=1)
- `docs/headrush/examples/headrush-rig-example-3.json` — S routing (routing=0)

### 5. Build the RigDefinition

Produce a complete JSON object matching the `RigDefinition` schema:

```json
{
  "chain": {
    "routing": 0,
    "isStereo": false,
    "voxIsStereo": false,
    "tails": true,
    "slots": [
      { "slot": 1, "moduleType": 67, "blockName": "Gate", "effectType": 0, "on": true },
      { "slot": 2, "moduleType": 1,  "blockName": "Amp",  "effectType": 0, "on": true }
    ]
  },
  "blocks": {
    "Gate": {
      "Threshold": {"type": 0, "value": -60},
      "On": {"type": 1, "state": true}
    },
    "Amp": {
      "Model": {"type": 4, "string": "Fender Deluxe Reverb"},
      "Gain": {"type": 0, "value": 4.0},
      "On": {"type": 1, "state": true}
    }
  },
  "rig": { "PresetName": "My Rig Name", "Tempo": 0.429 },
  "input": { ... },
  "inputVocal": { ... },
  "output": { ... },
  "outputVocal": { ... },
  "mix": { ... },
  "footswitch": { ... }
}
```

#### RigDefinition field rules

**`chain.routing`** — integer, not string:
| Integer | Name     | Use for |
|---------|----------|---------|
| 0       | S        | Single guitar path (default) |
| 1       | SPS-1    | Series-parallel split, guitar-only |
| 5       | Vocal    | Vocal or combined voice+guitar |
| 9       | DualGuit | Guitar + vocal in parallel paths |

**`chain.slots`** — `slot` is 1-indexed (1–14), `blockName` matches the display name in the module type index, `moduleType` is the integer from the index.

**`rig.Tempo`** — normalized 0–1, **not BPM**. Convert: `normalized = (BPM - 30) / 210`. Default `0.429` (≈120 BPM).

**`rig.PresetName`** — the name that will appear on the device.

**Block parameter values** — typed nodes:
- Numeric: `{"type": 0, "value": <number>}` — use display-unit values (Hz, dB, %, ms) matching the `display_format` in the block schema
- Boolean: `{"type": 1, "state": <boolean>}` — use for On/Off and toggle params
- Enum string: `{"type": 4, "string": "<option>"}` — use exact string from schema `options` list
- File ref: `{"type": 8, "string": ""}` — always empty string for LoadedClone, IR, and cab IR paths

**`effectType`** — do NOT guess. Leave as `0`; the device infers it from `moduleType` when `setModuleTypeInternal` runs during push.

**`rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`, `footswitch`** — copy from a real vault rig of the same routing type. Do not invent values for these fields.

### 6. Write and push

1. Write the RigDefinition to a temp file: `/tmp/rr_generated_rig.json`
2. Push it: `rr rig push --yes /tmp/rr_generated_rig.json`
3. Clean up: `rm /tmp/rr_generated_rig.json`

### 7. Report

Tell the user:
- The rig name
- The vault path where it was saved (reported by `rr rig push`)
- The signal chain (block list in order)
- Any notable choices or trade-offs (e.g., "used Tape Echo for the slapback since no dedicated slapback block exists")

## Constraints

- Only use blocks listed in `docs/headrush/block-schemas/index.md`
- Only use parameter values within the documented ranges for each block
- All required top-level fields (`chain`, `blocks`, `rig`, `input`, `output`, `footswitch`) must be present
- Prefer well-known, musically effective block combinations over obscure ones
- Default to S routing (0) unless the description calls for vocal or dual-path
- Default tempo to 0.429 (120 BPM) unless a specific tempo is requested

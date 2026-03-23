---
created: 2026-03-18
---

# Headrush Core — Rig Generate Skill

## Prerequisites

[[feat_headrush_rig_client]] must be merged before this CO is submitted. This skill depends on `rr rig push` being available as a CLI primitive.

## Problem

There is no way to create a Headrush rig from a natural language description. Rig construction requires knowledge of block types, signal chain ordering, parameter ranges, routing modes, and the RigDefinition serialization format — information that lives in `docs/block-schemas/`, `docs/headrush-api.md`, and the vault's backed-up rigs, but is too detailed for a user to reason about manually. This is a good fit for an agent workflow: the user describes a tone, the agent handles the technical translation.

## Intended Behavior

### Skill: `rr_rig_generate`

Create `.claude/skills/rr_rig_generate/SKILL.md` as a new project-scoped Claude skill. Its frontmatter should include a clear `description` (used by Claude to decide when to invoke it), `allowed-tools: [Bash, Read, Write]`, and any other standard skill metadata. The skill content describes the rig generation workflow below.

**Trigger:** User describes a desired tone or rig, e.g.:
- "Give me a rig for Allman Brothers Blue Sky"
- "I want a crunchy rock tone with slapback delay"
- "Clean Fender-style amp with chorus and light reverb"

**Workflow:**

1. Reason about the described tone: genre, reference artists, expected signal chain (drive pedals, amp type, cab, modulation, delay, reverb)
2. Read `docs/block-schemas/index.md` for the full block listing and per-block parameter schemas. Consult individual block JSON files under `docs/block-schemas/{Category}/` for parameter ranges, units, and enum options.
3. Look up `moduleType` integers for each chosen block in the "Block Module Type Index" section of `docs/headrush-api.md`.
4. Read one or more complete rig examples from `~/Obsidian/Music_Studio/Rigs/*.json` to understand the full `RigDefinition` structure — specifically the `rig`, `input`, `output`, `footswitch`, and `mix` fields that must be populated alongside `chain` and `blocks`.
5. Produce a complete `RigDefinition` JSON object (see format below).
6. Write the JSON to a temp file and call `rr rig push --yes <file>`.
7. Report the rig name, vault path, and any notable choices made.

### RigDefinition format

The `RigDefinition` is the **API serialization format**, not the native `.rig` file format. Key differences (documented fully in `docs/headrush-api.md` under "Key differences from RigDefinition"):

- `routing` is an **integer** (0–9), not a string name. Use the routing name map:

  | Integer | Name      | Use for |
  |---------|-----------|---------|
  | 0       | S         | Single guitar signal path (most common) |
  | 5       | Vocal     | Vocal-only or combined voice/guitar with vocal chain |
  | 9       | DualGuit  | Guitar + vocal in parallel paths |
  | 1       | SPS-1     | Series-parallel split, guitar-only |

  Default to `0` (S routing) unless the description explicitly calls for vocal or dual-path.

- `meta.tempo` is a **normalized 0–1 value**, not BPM. Convert: `normalized = (BPM - 30) / 210`. Default to `0.429` (≈120 BPM) if no tempo is specified.
- Block parameters use **display-unit values** (Hz, dB, %, ms), not normalized values. Match the `display_format` in the block schema.
- Block parameter values are typed nodes: `{"type": 0, "value": number}` for numeric, `{"type": 1, "state": boolean}` for boolean, `{"type": 4, "string": "..."}` for enum, `{"type": 8, "string": ""}` for file refs (LoadedClone, IR — always empty in the initial RigDefinition; set separately).

The `chain` array entries require both `blockName` (string) and `moduleType` (integer from the module type index). The `effectType` field is inferred automatically by the device when `setModuleTypeInternal` is called during push — do not guess it manually.

For all fields not directly determined by the user's description (`rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`, `footswitch`), copy reasonable defaults from a real vault rig of similar routing type.

**Constraints:**
- Must only use block types listed in `docs/block-schemas/index.md`
- Must only use parameter values within the documented ranges for each block
- Must produce a complete, valid `RigDefinition` — all required top-level fields present; validated by `rr rig push` before sending to device
- Should prefer well-known block combinations over obscure ones unless the description calls for it

### Skill file location

`.claude/skills/rr_rig_generate/SKILL.md` — project-scoped. Claude automatically surfaces this skill's description alongside all other project skills; no changes to `.claude/skills/riffraft/SKILL.md` are needed.

### Housekeeping

Move `docs/headrush-rig-example.json`, `docs/headrush-rig-example-2.json`, `docs/headrush-rig-example-3.json`, `docs/Wd4.rig`, and `docs/29-GTR-Metal Triple.rig` into `docs/examples/`. Update all references to these files in `docs/headrush-api.md` and `docs/headrush-api-todo.md`. Also add `docs/headrush-rig-example-3.json` to the "Complete rig examples" list in `headrush-api.md` (currently only lists examples 1 and 2).

## Out of Scope

- Editing an existing rig by description (a separate CO)
- Batch generation or variations (a separate CO)
- Auto-loading the generated rig into a song's `preferred_rig` (a separate CO)
- Preferring cataloged custom clones/IRs over built-in blocks — handled by [[feat_headrush_clone_catalog]], which extends this workflow once merged
- Converting between `RigDefinition` JSON and native `.rig` file format — handled by [[feat_headrush_rig_convert]]

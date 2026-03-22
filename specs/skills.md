# Agent Skills

Agent skills are Claude-powered workflows invoked by natural language. They orchestrate `rr`
CLI primitives to accomplish tasks that require reasoning over documentation, vault state, and
block schema knowledge.

Skills are defined under `.claude/skills/` and surfaced automatically by Claude Code.

---

## `rr_rig_generate`

**Trigger:** User describes a desired guitar tone or rig in natural language. Examples:
- "Give me a rig for Allman Brothers Blue Sky"
- "I want a crunchy rock tone with slapback delay"
- "Clean Fender-style amp with chorus and light reverb"

**Inputs:** Free-form description of a tone — genre, reference artists, effect types, or any
combination. No structured arguments required.

**Output:** A new rig pushed to the Headrush Core device and saved to the vault at
`Rigs/{name}.md` and `Rigs/{name}.json`.

**Behavior:**

1. Reasons about the described tone: genre, reference artists, expected signal chain (drive
   pedals, amp type, cab, modulation, delay, reverb).
2. Selects blocks from the documented block schemas. All chosen blocks must be from the 272
   known types listed in `docs/block-schemas/index.md`. Block parameter values must use
   display-unit values (Hz, dB, %, ms) within documented ranges.
3. Constructs a complete `RigDefinition` JSON object. All required top-level fields must be
   present: `chain`, `blocks`, `rig`, `input`, `output`, `footswitch`. Fields not directly
   determined by the description (`input`, `output`, `footswitch`, `mix`, etc.) are populated
   from defaults copied from a real vault rig of similar routing type.
4. Writes the `RigDefinition` to a temp file and calls `rr rig push --yes <file>`.
5. Reports the rig name, vault path, and any notable choices made (e.g. routing mode selected,
   amp model used, why a particular delay type was chosen).

**RigDefinition serialization conventions:**

The `RigDefinition` is the API serialization format. Its encoding differs from the Headrush
native `.rig` file format:

- `routing` is an integer (0–9), not a name string:

  | Integer | Name | Use for |
  |---------|------|---------|
  | 0 | S | Single guitar signal path (default) |
  | 1 | SPS-1 | Series-parallel split, guitar-only |
  | 5 | Vocal | Vocal-only or combined voice/guitar |
  | 9 | DualGuit | Guitar + vocal in parallel paths |

  Defaults to `0` (S routing) unless the description explicitly calls for vocal or dual-path.

- `meta.tempo` is a normalized 0–1 value, not BPM. Conversion: `(BPM - 30) / 210`. Defaults
  to `0.429` (≈120 BPM) when no tempo is specified.

- Block parameter values are typed nodes:
  - Numeric: `{"type": 0, "value": <number>}`
  - Boolean: `{"type": 1, "state": <boolean>}`
  - Enum (string): `{"type": 4, "string": "<option>"}`
  - File reference (IR, LoadedClone): `{"type": 8, "string": ""}` — always empty string in
    the initial `RigDefinition`; the device resolves the file separately

- `chain` entries include both `blockName` (string) and `moduleType` (integer from the module
  type index in `docs/headrush-api.md`).

**Constraints:**
- Only block types listed in `docs/block-schemas/index.md` may be used.
- Parameter values must be within documented ranges for each block.
- The generated `RigDefinition` must pass `rr rig push` validation (all required fields
  present; no unknown block names; no invalid enum values).
- Well-known block combinations are preferred over obscure ones unless the description
  specifically calls for them.

**Error handling:**
- If `rr rig push` exits 1 (validation failure), the skill reports the validation errors and
  does not retry automatically.
- If the device is unreachable, the skill reports the error and stops.

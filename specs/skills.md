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
2. Reads `docs/headrush/amp-models.md` to select the amp model and cab type by name. The file
   lists all 53 amp models, 15 cab types, and 8 mic types with character descriptions and raw
   `Type`/`CabType` integer values.
3. Selects blocks from the documented block schemas. All chosen blocks must be from the 272
   known types listed in `docs/block-schemas/index.md`. For each block, reads the block's
   schema file to obtain parameter ranges and the `moduleType` integer (top-level field in
   each schema file). Block parameter values are flat key/value pairs in normalized 0–1
   device-internal units — not display-unit values (Hz, dB, ms) and not typed node wrappers.
   The format in `Rigs/Wd4.json` is the canonical reference.
4. Constructs a partial `RigDefinition` JSON object with `name`, `chain`, and `blocks` only.
   Structural sections (`rig`, `input`, `inputVocal`, `output`, `outputVocal`, `mix`,
   `footswitch`) are omitted — the CLI fills them via `expandDefaults`. Footswitch assignment
   is not part of the partial definition; it is handled after push in step 6.
5. Writes the partial definition to a temp file, calls `rr rig push --yes <file>`, then
   deletes the temp file.
6. Assigns footswitches using explicit `rr rig footswitch assign <switch> <block> --rig <name>
   --yes` calls. Uses the musical context of the rig — which blocks are performance-critical
   for the tone — rather than chain order alone to determine priority. Prioritizes blocks a
   player is likely to toggle during a performance (drives, filters, modulation, delay, reverb)
   over set-and-forget blocks (gate, EQ). Amp and Cab blocks are not assigned. If any
   assignment call fails, reports the failure but does not treat it as fatal — the rig was
   already pushed successfully.
7. Reports the rig name, vault path, footswitch assignments made, and any notable choices
   (e.g. routing mode selected, amp model used, why a particular delay type was chosen).

**Partial definition format:**

The agent produces a partial definition — not a full `RigDefinition`. The CLI expands it to a
complete definition before pushing. The partial format:

```json
{
  "name": "Rig Name",
  "chain": {
    "routing": 0,
    "isStereo": true,
    "slots": [...]
  },
  "blocks": { ... }
}
```

Other conventions:

- `routing` is an integer (0–9), not a name string:

  | Integer | Name | Use for |
  |---------|------|---------|
  | 0 | S | Single guitar signal path (default) |
  | 1 | SPS-1 | Series-parallel split, guitar-only |
  | 5 | Vocal | Vocal-only or combined voice/guitar |
  | 9 | DualGuit | Guitar + vocal in parallel paths |

  Defaults to `0` (S routing) unless the description explicitly calls for vocal or dual-path.

- Block parameter values are flat key/value pairs with normalized 0–1 device-internal values.
  Do not use display-unit values (Hz, dB, ms) or typed node wrappers (`{"type", "value"}`).
  The format in `Rigs/Wd4.json` is the canonical reference; the block schema files document
  display-unit ranges for human orientation only.

- `chain` entries include both `blockName` (string) and `moduleType` (integer). Read
  `moduleType` from the top-level `moduleType` field in the block's schema file. Do not read
  `docs/headrush-api.md` for this value.

**Constraints:**
- Only block types listed in `docs/block-schemas/index.md` may be used.
- The generated partial definition must pass `rr rig push` validation after expansion (no
  unknown block names; no invalid enum values).
- Well-known block combinations are preferred over obscure ones unless the description
  specifically calls for them.
- Vault rig examples (`Rigs/*.json`) may be read for reference when matching a specific
  well-known tone — grep for a hashtag, read the matching file. These files are in the correct
  normalized format. Do not read `docs/headrush/examples/` — those files use a different
  serialization format and are not valid for push.

**Error handling:**
- If `rr rig push` exits 1 (validation failure), the skill reports the validation errors and
  does not retry automatically.
- If the device is unreachable, the skill reports the error and stops.

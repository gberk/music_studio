# Headrush API — Outstanding Experiments

Things we still need to confirm live before the CO is ready to submit to baton.
Check items off as they're captured and update `headrush-api.md` with findings.

---

## Write Workflows

- [ ] **Edit + Save (overwrite)** — tweak a parameter, hit Save. Confirm the method name and arguments (expected: `POST /object-method/Evil/API/Rigs/saveRig` with no args).
- [ ] **Edit + Save As New Rig** — tweak a parameter, hit Save As, enter a name. May be 2–3 requests. Confirm method name and argument shape (expected: `saveRigAs(name, color)`).
- [ ] **Edit + Discard** — make a rig dirty, hit Discard/Cancel. Not yet documented at all — need to find the method name.
- [ ] **Create New Rig** — hit New Rig (blank slate, not Save As). Confirm it calls `makeNewRig` with `-1` as documented.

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

## Confirmed (no longer needed)

- ~~PATCH vs PUT body shape~~ — confirmed `PUT /api/v1/object-properties/{path}` with `{ propertyName: value }`
- ~~Block name URL encoding~~ — confirmed underscores (`AIR_Reverb`, `Para_EQ`)

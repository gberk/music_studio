# Headrush Core — API Reference

Reverse-engineered from the device's built-in web UI (`AZ0X Web Server/0.5.0`). Discovered
via static analysis of the React bundle and live probing of the device at `headrushcore.local`
(192.168.1.172). All endpoints confirmed operational as of 2026-03-17.

---

## Architecture

The device exposes two complementary interfaces:

### 1. HTTP REST — read-only state

```
Base URL: http://headrushcore.local/api/v1
```

Reading object state requires no authentication. Writing (calling methods, setting properties)
requires an active WebSocket session.

### 2. WebSocket — real-time control

```
URL: ws://headrushcore.local
```

Must be opened before any method calls or property writes via HTTP. The WebSocket handshake
registers a "client" session that the HTTP method endpoints require. It also delivers
real-time push notifications when device state changes.

The initialization sequence the web UI uses:
1. `GET /api/v1/subtree` — load initial state
2. Open WebSocket — registers client session
3. HTTP `POST /api/v1/object-method/...` — now works with registered session

**WebSocket behavior confirmed via live testing (2026-03-20):**
- No `init` event is emitted. The device immediately begins pushing `propertyValueChanged`
  notifications (CPU meter, etc.) once the WebSocket upgrades.
- The device sends periodic PING frames (opcode 9); we do not send PONG and the session stays active.
- A 200–300ms sleep after WebSocket connect is sufficient before making method calls.
- The full-tree `GET /api/v1/subtree` before opening the WebSocket appears optional — the
  WebSocket alone is sufficient to register the session.

---

## HTTP Endpoints

### `GET /api/v1/subtree/{objectPath}`

Returns the full object subtree rooted at `{objectPath}`. Each object includes:
- `meta` — property schema and method signatures
- `value` — current property values

**Examples:**
```
GET /api/v1/subtree/Evil/API/Rigs
GET /api/v1/subtree/Evil/Engine/Patch/Chain
GET /api/v1/subtree/Evil/API/Blocks
```

**Response shape:**
```json
{
  "/Evil/API/Rigs": {
    "meta": {
      "type": "object",
      "properties": { "loadedName": { "type": "string", "readOnly": true }, ... },
      "x-methods": { "loadRig": { "argumentsMeta": [...], "resultMeta": {...} }, ... }
    },
    "value": { "loadedName": "40-VOX-Ambient", ... }
  }
}
```

Calling with no path (`GET /api/v1/subtree`) returns the entire tree (~1MB).

---

### `POST /api/v1/object-method/{objectPath}/{methodName}`

Calls a method on an object. Requires an active WebSocket session.

**Request body:**
```json
{ "arguments": [arg1, arg2] }
```

**Response body:**
```json
{ "methodReturnValue": <result> }
```

**Example — load a rig:**
```
POST /api/v1/object-method/Evil/API/Rigs/loadRigConfirm
{ "arguments": ["7f678788-4127-4527-a661-66c0ef83bc2a", ""] }
→ { "methodReturnValue": true }
```

**Note:** The second argument must be an **empty string** `""`, not the rig name. Passing the
rig name causes a 504 Gateway Timeout from the device.

---

### `PUT /api/v1/object-properties/{objectPath}`

Sets one or more properties on an object. Requires an active WebSocket session.

**Request body:** plain object of `{ propertyName: value }` pairs. Multiple properties can be
set in a single PUT, but if **any** property in the body is unknown to the device, the entire
request returns `404 Not Found`. Only include properties confirmed to exist on the object.

**Response:** `200 OK` with **empty body** on success. Do not attempt to JSON-parse the response.

**Object path:** block names use underscores for spaces in the URL (e.g., `AIR_Reverb`, `Para_EQ`).

**Confirmed example:**
```
PUT /api/v1/object-properties/Evil/Engine/Patch/AIR_Reverb
{ "Time": 0.31, "On": true }
→ 200 OK  (empty body)
```

---

## Object Model

### `/Evil/API/Setlists`

Setlist management — groups of rigs organized by the user.

**Key properties (read-only):**

| Property | Type | Description |
|---|---|---|
| `SetlistIds` | `string[]` | UUIDs for all setlists |
| `SetlistNames` | `string[]` | Display names, parallel to `SetlistIds` |
| `SetlistCounts` | `integer[]` | Number of rigs in each setlist, parallel to `SetlistIds` |
| `loadedID` | `string` | UUID of the currently active setlist (empty if none) |
| `loadedName` | `string` | Name of the currently active setlist |

**Methods:**

| Method | Arguments | Returns | Notes |
|---|---|---|---|
| `loadSetlist` | `id: string, confirm: boolean` | `boolean` | Load a setlist (confirm=true for dirty-check) |
| `saveSetlist` | `id: string, name: string` | `string` | Save/update a setlist |
| `getSetlist` | `id: string` | `string` | Get setlist data by ID |
| `deleteSetlist` | `id: string` | `boolean` | Delete a setlist |
| `renameSetlist` | `id: string, name: string` | `boolean` | Rename a setlist |
| `deleteSetlistRig` | `id: string` | `boolean` | Remove a rig from the current setlist |
| `numSetlistsContainingRig` | `id: string` | `integer` | How many setlists contain a given rig |
| `deleteRigFromCloudSetlist` | `id: string` | `boolean` | Remove a rig from the cloud setlist |

---

### `/Evil/API/Rigs`

Rig list management and the currently loaded rig.

**Key properties (read-only):**

| Property | Type | Description |
|---|---|---|
| `AllRigIds` | `string[]` | UUIDs for all rigs on the device |
| `AllRigNames` | `string[]` | Display names, parallel to `AllRigIds` |
| `AllRigColors` | `integer[]` | Color codes, parallel to `AllRigIds` |
| `RigIds` | `string[]` | Filtered/sorted view (reflects current sort/filter) |
| `RigNames` | `string[]` | Filtered/sorted names |
| `loadedID` | `string` | UUID of the currently active rig |
| `loadedName` | `string` | Name of the currently active rig |
| `dirty` | `boolean` | Whether the loaded rig has unsaved changes |

**Methods:**

| Method | Arguments | Returns | Notes |
|---|---|---|---|
| `loadRig` | _(unknown)_ | _(unknown)_ | **Not the rig-switching method.** In the web UI, `loadRig` calls `downloadRig` — a cloud download operation. Always 504s when called directly. |
| `loadRigConfirm` | `id: string, ""` | `boolean` | **Correct method to switch active rig.** Second argument must be empty string. If current rig is dirty, triggers `RigSaveDialog` (see below). |
| `makeNewRig` | _(none — pass `-1`)_ | `boolean` | Create blank rig |
| `makeNewRigConfirm` | _(none — pass `-1`)_ | `boolean` | Create with dirty-check confirm |
| `saveRig` | _(none)_ | `boolean` | Save changes to current rig |
| `saveRigAs` | `name: string, color: integer` | `boolean` | Save as new rig (color: -1 = default) |
| `renameLoadedRig` | `name: string` | `boolean` | Rename the loaded rig |
| `renameRig` | `id: string, name: string` | `boolean` | Rename any rig by ID |
| `deleteRig` | `id: string` | `boolean` | Delete a rig by ID |
| `canSaveNewRig` | _(none)_ | `boolean` | Whether a new rig can be saved |
| `setNameFilter` | `filter: string` | `boolean` | Filter the `RigNames`/`RigIds` view |
| `sortName` | `ascending: boolean` | `boolean` | Sort by name |
| `sortDate` | `ascending: boolean` | `boolean` | Sort by date |

---

### `/Evil/API/RigSaveDialog`

Dirty-rig confirmation dialog. When `loadRigConfirm` (or `makeNewRigConfirm`) is called while the
current rig has unsaved changes, the device sets `displayDialog: true` and waits for resolution.
A client that does not handle this will leave the device stuck on the confirmation screen.

**Properties:**

| Property | Type | Description |
|---|---|---|
| `displayDialog` | `boolean` | `true` when the dialog is open and waiting |

**Methods:**

| Method | Arguments | Notes |
|---|---|---|
| `save` | _(none)_ | Save the current rig, then proceed with the pending load |
| `saveRigAs` | `name: string` | Save as a new name, then proceed |
| `discard` | _(none)_ | Discard unsaved changes and proceed with the load |
| `cancel` | _(none)_ | Cancel the pending load, keep editing the current rig |

**Programmatic usage:** Before calling `loadRigConfirm`, read `dirty` from `/Evil/API/Rigs`.
If `true`, call `discard()` first. Then call `loadRigConfirm`.

---

### `/Evil/API/Blocks`

Block type catalog and per-block serialization.

**Key properties:**

| Property | Type | Description |
|---|---|---|
| `ModuleTypes` | `string[]` | 272-entry list; index = `ModuleType` integer used in the chain |
| `BlockSelectorCategories` | `string[]` | Internal category names |
| `BlockSelectorCategoriesForDisplay` | `string[]` | Display names for UI |

**Methods:**

| Method | Arguments | Returns | Notes |
|---|---|---|---|
| `categoryBlocks` | `category: string, showUnreleased: boolean` | `string[]` | Block names in a category |
| `blockPresets` | `blockName: string` | `string[]` | Available presets for a block |
| `categoryOfBlock` | `blockName: string` | `string` | Which category a block belongs to |
| `serializeBlock` | `blockName: string, slot: integer` | `string` | Serialize a block's current state to a string |
| `deserializeBlock` | `blockName: string, slot: integer, data: string` | `null` | Restore a block from a serialized string |
| `loadBlockPreset` | `blockName: string, preset: string, slot: integer` | `boolean` | Load a named preset into a slot |
| `createPreset` | `blockName: string, slot: integer, name: string, overwrite: boolean` | `boolean` | Save current block state as a preset |
| `deletePreset` | `blockName: string, name: string` | `boolean` | Delete a preset |
| `renamePreset` | `blockName: string, oldName: string, newName: string` | `boolean` | Rename a preset |

> **`serializeBlock`/`deserializeBlock` are the key to atomic rig construction.** The serialized
> format is TBD — call `serializeBlock` on a live block to capture an example.

---

### `/Evil/Engine/Patch/Chain`

The signal chain. 14 slots, numbered 1–14.

**Per-slot properties** (replace `N` with slot number 1–14):

| Property | Type | Description |
|---|---|---|
| `ModuleType{N}` | `integer` (0–271) | Block type ID; 0 = empty slot. See Module Type Index below. |
| `EffectType{N}` | `integer` (0–5) | Slot function: `0`=Normal, `1`=Pedal, `2`=Amp, `3`=Cab, `4`=External, `5`=Looper |
| `CanDouble{N}` | `boolean` (read-only) | Whether this slot supports A/B doubling |

**Important:** There is **no `On{N}` property on the Chain object.** Block on/off state is a
property of the block object itself — set `On` via `PUT /object-properties/Evil/Engine/Patch/{BlockName}`.
Attempting to PUT `On{N}` to the Chain will cause a `404` for the entire request.

**Chain-level properties:**

| Property | Type | Description |
|---|---|---|
| `Routing` | `integer` (0–9) | Signal routing mode: `S`, `SPS-1`, `SPS-2`, `SPS-3`, `PS-1`, `Vocal`, `Dual`, `Dual Vox-4`, `Dual Vox-2`, `DualGuit` |
| `RigIsStereo` | `boolean` | Main chain stereo mode |
| `VoxIsStereo` | `boolean` | Vocal chain stereo mode |
| `Tails` | `boolean` | Effect tails on rig switch |
| `DoubleSwitch` | `boolean` | A/B chain switch state |
| `Lock` / `LockVox` | `boolean` | Lock main / vocal chain from accidental changes |

**Methods:**

| Method | Arguments | Notes |
|---|---|---|
| `setModuleTypeInternal` | `slot: integer, moduleType: integer` | Set which block type occupies a slot. **Slot argument is 0-indexed** (0–13), even though chain properties (`ModuleType{N}`) use 1-indexed names. To place a block in chain slot N, pass `N-1`. |

---

### `/Evil/Engine/Patch/Rig`

Current rig global settings.

**Properties:**

| Property | Type | Description |
|---|---|---|
| `PresetName` | `string` | Display name of the loaded rig |
| `Tempo` | `number` (30–240) | BPM |
| `TempoFromMaster` | `boolean` | Fixed tempo vs. inherit from master |
| `MIDIOut` | `string` | MIDI out program string |
| `ExtAmp` | `integer` (0–3) | External amp switching: None, Tip, Ring, Both |
| `RigCurPedalAB` | `boolean` | Current A/B pedal state |
| `order` | `string[]` (read-only) | Display order of settings in the UI |
| `labels` | `string[]` (read-only) | Footswitch label strings |
| `disabled` | `string[]` (read-only) | List of disabled settings |

---

### `/Evil/Engine/FootSwitch`

Footswitch assignments, modes, and scene snapshots. This is rig-specific state that must be
included in `RigDefinition` and captured during `exportRig()`.

**Device note:** The Headrush Core has 5 physical footswitches; the Prime has 10. The API exposes
10 switch slots in both cases.

**Physical bank layout (Headrush Core, confirmed via live testing 2026-03-20):**

| API slot | Bank | Physical position |
|----------|------|-------------------|
| SW1–SW5  | B bank | B1=SW1, B2=SW2, B3=SW3, B4=SW4, B5=SW5 |
| SW6–SW10 | A bank (default) | Active on power-on; A1=SW6, A2=SW7, A3=SW8, A4=SW9, A5=SW10 |

A bank is active by default. This is the inverse of the API numbering — SW1 is not the first
switch the user sees. When interpreting natural-language footswitch references (e.g. "put X on
switch 2"), clarify A or B bank, then convert: A{N} = SW(N+5), B{N} = SW(N).

**Scene ↔ switch mapping:** Scene N corresponds directly to Switch N. The scene label is stored
in `FootSwitchText{N}` (read-only, device-generated) and `UserFootSwitchText{N}` (user-settable).
All 10 scene slots are always populated by the device regardless of whether the corresponding
switch is in Scene mode — inactive switches just have all slot modes at 0.

**Per-switch properties** (replace `N` with switch number 1–10):

| Property | Type | Description |
|---|---|---|
| `ModeNew{N}` | `integer` (0–2) | Switch mode: `0`=Toggle (stomp), `1`=Hold, `2`=Scene |
| `Module{N}` | `string` | Block name this switch controls (e.g. `"SuperClone"`, `"Unassigned"`) |
| `Operation{N}` | `string` | What the switch does: `"On"` (toggle block), `"Tap"` (tap tempo) |
| `FootSwitchText{N}` | `string` | Display label — **device-generated**, reflects block name or scene label. Do not set via PUT; use `UserFootSwitchText{N}` instead. |
| `UserFootSwitchText{N}` | `string` | User-editable label. Set this to override the auto-generated display label. |
| `FootSwitchColour{N}` | `integer` (-1–13) | LED color index |
| `FootSwitchOn{N}` | `boolean` | Current on/off state |
| `FootSwitchTextEditable{N}` | `boolean` | Whether the label can be edited |
| `ModeSkipHold{N}` | `boolean` | Skip the hold action for this switch |
| `ModuleList{N}` | `string[]` (read-only) | Available blocks for assignment |

**Scene properties** (up to 10 scenes, 14 slots each):

| Property | Type | Description |
|---|---|---|
| `Scene{S}_{slot}_Effect` | `string` | Block name occupying that slot in scene S |
| `Scene{S}_{slot}_Mode` | `integer` | Target state for that block when scene S activates: `0`=not controlled by this scene, `1`=turn ON, `2`=turn OFF |
| `Scene{S}Slot{slot}Preset` | `string` | Block preset for that slot (`"No Preset"` or preset name) |
| `SceneActive{S}` | `boolean` | Whether scene S is currently active |
| `SceneState{S}` | `integer` | Current state index within scene S |
| `SceneNumberOfStates{S}` | `integer` | Number of states this scene cycles through |
| `SceneDoubleSwitch{S}` | `integer` | A/B chain state when scene S is active |
| `SceneExtAmp{S}` | `integer` | External amp state when scene S is active |
| `ScenePathSwitch{S}` | `integer` | Path switch state when scene S is active |
| `LastScene` | `integer` | Index of the last active scene (-1 = none) |
| `LastSceneState` | `integer` | State of the last active scene |
| `AnySwitchDoubling` | `boolean` | Whether any switch uses A/B doubling |

**Read from:** `GET /api/v1/subtree/Evil/Engine/FootSwitch`

**Write via:** `PUT /api/v1/object-properties/Evil/Engine/FootSwitch` with `{ propertyName: value }`

**PUT ordering matters for switch configuration.** When changing a switch mode and label in the
same operation, the device resets `FootSwitchText{N}` and `FootSwitchColour{N}` after a mode
change if they are set in the same PUT. Always use three separate PUTs in order:

```
1. PUT { ModeNew{N}: <mode> }                          — set mode first
2. PUT { UserFootSwitchText{N}: "...", FootSwitchColour{N}: <int> }  — then label/colour
3. PUT { Scene{N}_{slot}_Mode: <0|1|2>, ... }          — then scene slot modes
```

After all PUTs, call `POST /object-method/Evil/API/Rigs/saveRig` (no arguments) to persist
changes to the currently loaded rig in-place. This is distinct from `saveRigAs` which creates
a new rig.

**Non-settable properties (must exclude from PUT):** The subtree value includes entries that are
not valid PUT targets — sending any of them causes a `404` for the entire request:

| Key pattern | Description |
|---|---|
| `Scene{N}` | Aggregate node — always an empty string in the API value. Individual per-slot data lives in `Scene{N}_{slot}_Mode`, `Scene{N}_{slot}_Effect`, etc. |
| `State2Scene{N}` | Same as above for the B-bank scene state. |
| `ColourBlue`, `ColourGreen`, `ColourPink`, `SystemColour`, `TapTempoColour` | Colour constants present in native `.rig` files but absent from the API property model. Injected if footswitch data is sourced from a `.rig` export. |

---

### `/Evil/Engine/Patch/Input`

Per-rig guitar input settings. Rig-scoped — must be included in `RigDefinition`.

| Property | Type | Description |
|---|---|---|
| `InputGain` | `number` (0–1) | Input gain level |
| `GateThresh` | `number` (0–1) | Built-in noise gate threshold |
| `GateRelease` | `number` (0–1) | Noise gate release time |
| `FilterThreshold` | `number` (0–1) | Noise filter threshold |
| `RigInput` | `boolean` | Input source: `false`=Guitar (instrument in), `true`=FX Ret L (FX loop return) |
| `PPTInGain` | `number` (0–1) | Poly pitch tracking input gain |
| `PPTMono` | `boolean` | Pitch tracking mode: `false`=Poly, `true`=Mono |
| `PPTRange` | `integer` (0–2) | Tracking range: `0`=Low/Slow, `1`=Normal, `2`=High/Fast |
| `PPTTrigThresh` | `number` (0–1) | Pitch tracking trigger threshold |
| `PPTEndThresh` | `number` (0–1) | Pitch tracking end threshold |
| `PPTRetrigger` | `boolean` | Pitch tracking retrigger |
| `PresetName` | `string` | Input preset name |

---

### `/Evil/Engine/Patch/Input_Vocal`

Per-rig vocal input settings. Rig-scoped.

| Property | Type | Description |
|---|---|---|
| `GateThresh` | `number` (0–1) | Noise gate threshold |
| `GateRelease` | `number` (0–1) | Noise gate release time |
| `FilterThreshold` | `number` (0–1) | Noise filter threshold |
| `EQHigh` / `EQHighF` | `number` (0–1) | High shelf gain / frequency |
| `EQMid` / `EQMidF` | `number` (0–1) | Mid gain / frequency |
| `EQLow` / `EQLowF` | `number` (0–1) | Low shelf gain / frequency |
| `HP` | `number` (0–1) | High-pass filter cutoff |

---

### `/Evil/Engine/Patch/Output`

Per-rig guitar output settings. Rig-scoped.

| Property | Type | Description |
|---|---|---|
| `RigVolume` | `number` (0–1) | Overall rig output volume |
| `RigWidth` | `number` (0–1) | Stereo width |
| `ToAmpGain` | `number` (0–1) | Alt Out gain — secondary output (1/4" amp out vs XLR main) |

---

### `/Evil/Engine/Patch/Output_Vocal`

Per-rig vocal output settings. Rig-scoped.

| Property | Type | Description |
|---|---|---|
| `RigVolume` | `number` (0–1) | Vocal chain output volume |
| `RigWidth` | `number` (0–1) | Vocal chain stereo width |

---

### `/Evil/Engine/Patch/Mix`

Parallel path mix settings. Only meaningful for parallel routing modes (SPS-*, Dual, etc.) but still rig-scoped.

| Property | Type | Description |
|---|---|---|
| `Para1Level` | `number` (0–1) | Path A level |
| `Para2Level` | `number` (0–1) | Path B level |
| `Para1Pan` | `number` (0–1) | Path A pan |
| `Para2Pan` | `number` (0–1) | Path B pan |
| `ParaDelay` | `number` (0–1) | Delay between parallel paths |
| `ParaXFade` | `number` (0–1) | Crossfade between paths |

---

### `/Evil/Engine/Tempo`

Master clock. Device-global, not per-rig. Rigs with `TempoFromMaster=true` sync to this.

| Property | Type | Description |
|---|---|---|
| `Tempo` | `number` (0–1) | Master tempo, normalized. Convert: `BPM = Tempo × 210 + 30` (range 30–240 BPM) |
| `TempoMaj` | `number` (0–1) | Major subdivision tempo |
| `TempoSub` | `number` (0–1) | Sub-division tempo |

**RiffRaft integration:** `rr play <song>` should set `Tempo` here to the song's BPM so the device
syncs automatically. Conversion: `normalizedTempo = (BPM - 30) / 210`.

Write via: `PUT /api/v1/object-properties/Evil/Engine/Tempo` with `{"Tempo": <normalized>}`

---

### Individual Block Objects

Each block in the chain has its own object at `/Evil/Engine/Patch/{BlockName}`. The `BlockName`
corresponds to the module name used in `serializeBlock`/`deserializeBlock`.

Block objects expose their parameters as settable properties. Example for a Ring Mod block:

```
/Evil/Engine/Patch/Ring_Mod  →  properties: On, Mix, Rate, PreGain, PostGain, ...
```

> Full parameter schemas are available via `GET /api/v1/subtree/Evil/Engine/Patch/{BlockName}`.
> There are 272 possible block types; query the device at runtime for specific parameter schemas.

**Block param value format (confirmed via live testing 2026-03-20):**

Values returned by `GET subtree/Evil/Engine/Patch/{BlockName}` are in **device-internal units**,
which often differ from the UI display units documented in `headrush-block-schemas.json`:

- **Numeric params:** Stored in device-native format. Parameters shown in Hz, ms, or dB in the
  UI may be stored as normalized 0–1 values or other internal representations. The schema ranges
  reflect UI display ranges, not the API storage ranges. Round-tripped values should be sent
  back to the device unchanged — do not clamp to schema ranges.

- **`SltEQ*` params** (`SltEQF`, `SltEQHP`, `SltEQLP`, `SltEQQ`): Present on every block.
  These are device-internal slot-level EQ parameters. Their values are in a device-native unit
  that does not correspond to Hz or any schema range. Skip these params during validation;
  pass through unchanged during round-trips.

- **Integer-indexed enum params** (`type=integer` with `options`): Stored as an integer index
  into the options array (0 = first option, 1 = second, etc.). Example: `In-Bus: 0` means `"Both"`.

- **Boolean enum params** (`type=boolean` with `options`): Stored as `true`/`false`. Example:
  `CabOff: false` means `"On"` (not bypassed). The options array is display-only.

- **String enum params** (`type=string` with `options`): Stored as the string value directly.

**`On` property:** Each block has an `On` boolean property (bypass state). This is settable via
`PUT /object-properties/Evil/Engine/Patch/{BlockName}` along with other block params. When backing
up a rig, read `On` from the block's own subtree
(`GET /api/v1/subtree/Evil/Engine/Patch/{BlockName}`) — do **not** rely on `On{N}` from the Chain
subtree, which does not exist and will always return undefined.

**Computed/read-only properties:** Some block properties are generated by the device for UI display
and should be excluded from exports and pushes. Known computed properties:

| Block | Property | Notes |
|-------|----------|-------|
| `Para_EQ` | `Curve` | 400-element frequency-response array generated by the device. Read-only; always omit from `PUT` and from `RigDefinition`. |

If a backed-up block property contains a large array that was not set during push, it is likely
a computed property — investigate and add to this list.

---

## Block Module Type Index

The `ModuleType` integer in each chain slot maps to:

```
  0: Empty Slot        1: Amp               2: Amp 2             3: ReValver Amp
  4: ReValver Amp 2    5: ReValver Cab       6: ReValver Cab 2    7: Cab
  8: Cab 2             9: IR               10: IR 2             11: IR (1024)
 12: IR (1024) 2      13: Amp Clone        14: Amp Clone 2      15: Pedal Clone
 16: Pedal Clone 2    17: SuperClone       18: SuperClone 2     19: Gray Comp
 20: Gray Comp 2      21: DynIII Comp      22: DynIII Comp 2    23: Green JRC-OD
 24: Green JRC-OD 2   25: White Boost      26: White Boost 2    27: Jimmy OD
 28: Jimmy OD 2       29: Palace OD        30: Palace OD 2      31: Tri Fuzz
 32: Tri Fuzz 2       33: B Dist 7000      34: B Dist 7000 2    35: Glorious Drive
 36: Glorious Drive 2 37: B2 Drive         38: B2 Drive 2       39: D250 Drive
 40: D250 Drive 2     41: Round Fuzz       42: Round Fuzz 2     43: K Drive
 44: K Drive 2        45: Black Op         46: Black Op 2       47: Bass EQ
 48: Bass EQ 2        49: Graphic EQ       50: Graphic EQ 2     51: Ten Freq EQ
 52: Ten Freq EQ 2    53: Para EQ          54: Para EQ 2        55: AIR Reverb
 56: AIR Reverb 2     57: Eleven Reverb    58: Eleven Reverb 2  59: Spring Reverb
 60: Spring Reverb 2  61: Volume           62: Volume 2         63: Side Comp
 64: Side Comp 2      65: Noise Filter     66: Noise Filter 2   67: Gate
 68: Gate 2           69: Stereo Doubler   70: Stereo Doubler 2 71: Oct Fuzz
 72: Oct Fuzz 2       73: Anxiety OD       74: Anxiety OD 2     75: Anxiety OD V2
 76: Anxiety OD V2 2  77: D1 Dist          78: D1 Dist 2        79: S1 Drive
 80: S1 Drive 2       81: MX Dist          82: MX Dist 2        83: Acoust Sim
 84: Acoust Sim 2     85: DC Distort       86: DC Distort 2     87: 8-Bit Crush
 88: 8-Bit Crush 2    89: Acoustic Pre     90: Acoustic Pre 2   91: AIR Filter
 92: AIR Filter 2     93: Chorus           94: Chorus 2         95: Multi Chorus
 96: Multi Chorus 2   97: Dim Chorus       98: Dim Chorus 2     99: Flanger
100: Flanger 2       101: AIR Flanger     102: AIR Flanger 2   103: Vibe Phaser
104: Vibe Phaser 2   105: Orange Phaser   106: Orange Phaser 2 107: Tron Phaser
108: Tron Phaser 2   109: Stone Phaser    110: Stone Phaser 2  111: Vibrato
112: Vibrato 2       113: Rotary          114: Rotary 2        115: Tremolo
116: Tremolo 2       117: AIR Vibrato     118: AIR Vibrato 2   119: Tape Echo
120: Tape Echo 2     121: Time Warp       122: Time Warp 2     123: Reverse Delay
124: Reverse Delay 2 125: BBD Delay       126: BBD Delay 2     127: Dyn Delay
128: Dyn Delay 2     129: Spring Guru     130: Spring Guru 2   131: Shine Wah
132: Shine Wah 2     133: Black Wah       134: Black Wah 2     135: More Wah
136: More Wah 2      137: White Bass Wah  138: White Bass Wah 2 139: Wham
140: Wham 2          141: Harm            142: Harm 2          143: Panner
144: Panner 2        145: Octaves         146: Octaves 2       147: Octaves Up
148: Octaves Up 2    149: Tron Filter     150: Tron Filter 2   151: Smart Harm
152: Smart Harm 2    153: Env Filter      154: Env Filter 2    155: Reso Delay
156: Reso Delay 2    157: Auto Swell      158: Auto Swell 2    159: Ring Mod
160: Ring Mod 2      161: AIR Delay       162: AIR Delay 2     163: Shimmer
164: Shimmer 2       165: Chord Wham      166: Chord Wham 2    167: Drop Tune
168: Drop Tune 2     169: Up Tune         170: Up Tune 2       171: Feedback
172: Feedback 2      173: Pitch Delay     174: Pitch Delay 2   175: Detune
176: Detune 2        177: 12 String       178: 12 String 2     179: Sustain
180: Sustain 2       181: Hold            182: Hold 2          183: Ambi Verb
184: Ambi Verb 2     185: Party Verb      186: Party Verb 2    187: Kill Seq
188: Kill Seq 2      189: Splicer         190: Splicer 2       191: Multi Delay
192: Multi Delay 2   193: Grain Delay     194: Grain Delay 2   195: Pressor
196: Pressor 2       197: Slammer         198: Slammer 2       199: Budda Comp
200: Budda Comp 2    201: Slab O Meat     202: Slab O Meat 2   203: Black Death
204: Black Death 2   205: Grinder Bass OD 206: Grinder Bass OD 2 207: Budda OM OD
208: Budda OM OD 2   209: Greener         210: Greener 2       211: Greener Lite
212: Greener Lite 2  213: Sher'ff         214: Sher'ff 2       215: Promise EQ
216: Promise EQ 2    217: G EQ            218: G EQ 2          219: Treble Booster
220: Treble Booster 2 221: Analog Flanger 222: Analog Flanger 2 223: Digital Flanger
224: Digital Flanger 2 225: Square-Phase  226: Square-Phase 2  227: Again Delay
228: Again Delay 2   229: Bud Wah         230: Bud Wah 2       231: Budda Karma Chorus
232: Budda Karma Chorus 2 233: Budda Samsara Delay 234: Budda Samsara Delay 2 235: Budda ZenMan
236: Budda ZenMan 2  237: C2 Bass Chorus  238: C2 Bass Chorus 2 239: Tube Tremolo
240: Tube Tremolo 2  241: C2 Chorus       242: C2 Chorus 2     243: M104 Analog Delay
244: M104 Analog Delay 2 245: Auto Q 8 Band EQ 246: Auto Q 8 Band EQ 2 247: Kaften Gate
248: Kaften Gate 2   249: C-Verb          250: C-Verb 2        251: Hybrid
252: Hybrid 2        253: DB-33           254: DB-33 2         255: Electric
256: Electric 2      257: Vocal Harmony   258: Vocal Harmony 2 259: Auto-Tune
260: Auto-Tune 2     261: Vocal Doubler   262: Vocal Doubler 2 263: Vocal Stutter
264: Vocal Stutter 2 265: Vocal Distortion 266: Vocal Distortion 2 267: Vocoder
268: Vocoder 2       269: De-Esser        270: De-Esser 2      271: FX-Loop
```

The `" 2"` suffix variants are for dual-chain rigs (e.g., the second chain in a `Dual` routing).

---

## Block Serialization Format

`serializeBlock(blockName, dualSlot)` returns a JSON string. `dualSlot` is **1** for the primary
chain, **2** for the secondary chain in a Dual routing — it is **not** the position in the signal
chain.

```json
{
  "data": {
    "Para EQ": {
      "childorder": ["Type1", "Gain1", "Freq1", "Q1", ...],
      "children": {
        "Gain1":  { "type": 0, "value": -9 },
        "SltEQOn":{ "type": 1, "state": false },
        "Type1":  { "type": 4, "string": "Shelf" }
      }
    }
  },
  "info": { "version": "1.0.9" }
}
```

**Child value types:**
- `type: 0` — numeric (`value` field). Units match the `display_format` in the schema (Hz, dB, %, ms, etc.). Use actual display-unit values, not normalized 0..1.
- `type: 1` — boolean (`state` field: `true`/`false`)
- `type: 4` — enum string (`string` field). Must be one of the `options` values from the schema.

A complete rig document is in `docs/headrush/examples/headrush-rig-example.json`. All 136 primary block type
schemas (with parameter ranges, units, and enum options) are in `docs/headrush/headrush-block-schemas.json`.

## Block Schema Accuracy

`docs/headrush/headrush-block-schemas.json` was originally generated from the Headrush product
documentation (owner's manual and supplementary guides), not from live device introspection.
This had two consequences that were discovered during live probing in March 2026:

### Parameter naming divergence

The internal API parameter names do not always match the documentation names. In some blocks,
the documentation describes the knob by its **UI display label** rather than the underlying API
property name — and those names differ. Examples confirmed by live probe:

| Block | Schema name (from docs) | Actual API name | Device label |
|---|---|---|---|
| `AIR Reverb` | `Damp`, `Gain`, `PreDelay`, `Width` | `Time`, `Color`, `Mode`, `Size` | "Time", "Color", "Mode", "Size" |
| `Auto Q 8 Band EQ` | `Gain1`–`Gain8` | `LowGain`, `HighMidGain`, etc. | Fully descriptive names |
| `Vocal Harmony` | `EQLowG`, `EQMidG`, `EQHighG` | `EQLow`, `EQMid`, `EQHigh` | "EQ Low", "EQ Mid", "EQ High" |

The inverse is also true: blocks with purely continuous knobs (most drives, compressors,
simple EQs) had correct API names in the original schema.

### Missing parameters

Complex blocks — particularly the vocal processing chain (`Auto-Tune`, `Vocal Harmony`) and
synthesizer blocks (`DB-33`, `Hybrid`, `Electric`) — had undocumented parameters that only
appear when reading live object-properties from the device. For example, `Auto-Tune` has a
full vibrato/tremolo section (`VibTremOn`, `VibRate`, `VibDelay`, `VibDepth`, `TremDepth`)
and `Tracking`, `Reference`, `FlexTune`, `Humanize` that are absent from the manual entirely.
`Vocal Harmony` has `Mode1`–`Mode4` and five sub-parameters per voice (`Pitch`, `PitchAuto`,
`PitchScale`, `PitchChroma`, `PitchFixed`) that were wholly undocumented.

### Value encoding — confirmed correct

Despite the naming issues, the **value encoding** described in the documentation is accurate:
- Continuous (`number`) parameters: stored as **0–1 normalized floats** in the API
- Discrete (`integer`) parameters: stored as **0-based integer indices** (not string enums)
- Boolean parameters: `true` / `false` directly
- The `_Synced` sentinel (`-1`) for time parameters when `Sync: true` is as documented

The `min`/`max` ranges and `default` values in the schema are in normalized (0–1) space and
are reliable for blocks whose param names are correct.

### Reconciliation process (2026-03-20)

All 97 rigs on the device were backed up and parsed to extract ground-truth parameter names,
types, and labels for 106 unique block types. A probe script (`scripts/probe-blocks.ts`) then
placed each of the remaining ~40 unrepresented primary block types on a scratch rig and read
their `object-properties` response directly, extending coverage to 144 blocks. The schema was
then reconciled against this log (`scripts/reconcile-schemas.py`), and each parameter entry
now carries a `"verified": true/false` field.

**Reading the `verified` field:**
- `"verified": true` — param name and type confirmed against live device data
- `"verified": false` — param is documented but has not been confirmed by live probing; treat with caution
- `"schema_only": true` — param appeared in documentation but was **not present** on the device; do not use

### Ongoing accumulation

`docs/headrush/block-probe-log.json` is a living document. Each entry records a `values_seen` array for
every integer (enum) parameter, tracking which option indices have been observed on real rigs.
`rr rig backup` silently appends any newly-seen integer values to this array as a background
side effect — no output, no failure modes. Over time, `values_seen` converges toward the full
valid range for each enum, giving increasing confidence that the schema's `options` arrays are
complete and correctly ordered. To re-run a full reconciliation pass after accumulating new
data, run `python3 scripts/reconcile-schemas.py`.

## Rig Construction Workflow

The correct approach for programmatic rig construction (e.g., from `rr rig generate`).
Confirmed working via live testing 2026-03-20:

1. If current rig is dirty, call `POST /object-method/Evil/API/RigSaveDialog/discard` first.
2. `POST /object-method/Evil/API/Rigs/makeNewRig` `{"arguments": [-1]}` — create a new blank rig.
3. For each block slot: `POST /object-method/Evil/Engine/Patch/Chain/setModuleTypeInternal` `{"arguments": [slotNumber - 1, moduleTypeId]}` — **slot is 0-indexed here**, despite chain properties using 1-indexed names (`ModuleType1`–`ModuleType14`). Pass the chain slot number minus 1. The device automatically infers and sets `EffectType{N}` correctly when this is called (Cab=3, Amp=2, etc.) — do **not** set `EffectType{N}` manually in the subsequent Chain PUT.
4. For each block's parameters: `PUT /object-properties/Evil/Engine/Patch/{BlockObjectName}` with the parameter values, **including `On` (boolean) to set bypass state**. Response is `200 OK` with empty body.
5. Set chain-level properties: `PUT /object-properties/Evil/Engine/Patch/Chain` with `Routing`, `RigIsStereo`, `VoxIsStereo`, `Tails`, `DoubleSwitch`. **Do NOT include `On{N}` — it does not exist on the Chain object.**
6. Set rig-level properties (name, tempo): `PUT /object-properties/Evil/Engine/Patch/Rig`
7. Set input/output/mix/footswitch via their respective paths.
8. `POST /object-method/Evil/API/Rigs/saveRigAs` `{"arguments": ["Rig Name", -1]}`

To switch to an existing rig:
```
POST /object-method/Evil/API/Rigs/loadRigConfirm
{"arguments": ["<uuid>", ""]}   ← second arg must be empty string
```

**Round-trip fidelity (confirmed 2026-03-20):** A backup→push→backup cycle produces byte-identical
`RigDefinition` JSON when all of the above is followed correctly. Key requirements for fidelity:
- Do NOT clamp numeric block params to schema ranges — the device stores values in internal units
  that may fall outside the UI-facing ranges documented in `headrush-block-schemas.json`.
- `SltEQ*` params (`SltEQF`, `SltEQHP`, `SltEQLP`, `SltEQQ`) are device-internal; pass through
  unchanged, skip schema validation.
- Use `slot - 1` for `setModuleTypeInternal` to preserve original slot positions.
- Exclude computed block properties (`Curve` on Para EQ, and any similar device-generated arrays)
  from exports — they will differ on each read and cannot be meaningfully round-tripped.
- Read block `On` (bypass state) from each block's own subtree during export. `On{N}` on the Chain
  does not exist; reading it always returns undefined.

Block object names use underscores for spaces (e.g., "Para EQ" → `Para_EQ`). The block name in
`serializeBlock` uses spaces (the original name from the `ModuleTypes` list).

**Note on `deserializeBlock`:** This restores a single block from a previously serialized string
and requires the block to be the currently active/selected block on the device screen. It is
not suitable for batch rig construction — use the `PATCH object-properties` approach instead.

## Clone and IR Blocks

Clone blocks (`Amp_Clone`, `Pedal_Clone`, `SuperClone`) and IR blocks (`IR`, `IR_(1024)`) reference
external files via string properties:

- **Clone blocks:** `LoadedClone` (string) — path to the `.hrac` or similar clone file
- **IR blocks:** `IR` (string) — path to the `.wav` IR file

USB storage mount point: observed as `/media/External/` on the test device (not `/media/FILES/` as
originally documented). The mount point may vary by device or firmware version — confirm by reading
a live rig that has USB files loaded.

**File path formats confirmed from live rig capture (2026-03-20):**
- USB SuperClone: `/media/External/Tone Junkie/AC80 KOT SuperClone.sc` — absolute path, `.sc` extension
- USB IR: `/media/External/IR/IR/RJ Electric IR Pack/Fender Pro Reverb/SM7B/JensenC12N_SM7B_EDGE1_dc.wav` — absolute path, `.wav`
- Built-in IR: `Impulse Responses/HeadRush/Tangerine412/Tangerine412_141_Balanced.wav` — relative path (no leading `/`), internal device storage
- USB Amp Clone: `.ac` extension (path format unconfirmed from live capture)
- Amp/Cab/ReValver presets: just the display name string (e.g. `"+1x15 Open Back"`) set via `PresetName`

Example file tree (captured from live device):
```
/media/External/
  Tone Junkie/
    AC80 KOT SuperClone.sc
    ...
  IR/IR/
    RJ Electric IR Pack/
      Fender Pro Reverb/SM7B/JensenC12N_SM7B_EDGE1_dc.wav
      ...
```

**Critical:** file paths are **not included in `serializeBlock` output** — `LoadedClone` and
`IR` appear as `{"type": 8, "string": ""}` in serialized data regardless of what is loaded.
They must be set as a separate step via `PATCH object-properties` after placing the block.

**`type: 8`** — file path / device display string. Cannot be set via `deserializeBlock`.
Use `PUT /api/v1/object-properties/Evil/Engine/Patch/{BlockObjectName}` with
`{"LoadedClone": "/media/External/..."}` or `{"IR": "Impulse Responses/..."}`.
(Use whatever absolute path the device reports for the USB mount — see Clone and IR Blocks section.)

Complete rig examples with file references:
- `docs/headrush/examples/headrush-rig-example.json` — vocal/ambient rig ("40-VOX-Ambient"), Vocal routing
- `docs/headrush/examples/headrush-rig-example-2.json` — guitar rig ("Wd4"), SPS-1 routing, SuperClone + IR
- `docs/headrush/examples/headrush-rig-example-3.json` — guitar rig, S routing (routing=0), single series path

---

## Native `.rig` File Format

The Headrush Core can export and import rigs directly via USB storage as `.rig` files. These are
JSON files with a specific envelope and internal structure. This provides an alternative to the
HTTP write API for rig deployment: generate a `.rig` file, copy to USB, load from the device.

Confirmed by comparing `docs/headrush/examples/Wd4.rig` (device USB export) against `docs/headrush/examples/headrush-rig-example-2.json`
(API-captured version of the same rig).

### Outer envelope

```json
{
  "id":       "6f020675-ef93-4f0b-b0c9-e461b4dc6087",
  "author":   "",
  "color":    9,
  "order":    98,
  "prog_num": -1,
  "readonly": false,
  "content":  "<JSON string — see below>"
}
```

- `id` — UUID, unique per rig. Generate a new UUID when creating a rig programmatically.
- `color` — integer 0–15, maps to the color dot shown in the rig list UI.
- `order` — integer position in the rig list. Set to a high number (e.g., 9999) to append.
- `prog_num` — MIDI program number, -1 for none.
- `content` — the full rig state, JSON-encoded as a **string** (not an inline object).

### Content structure

`content` (parsed) contains:

```
{
  FootSwitch: { data: { FootSwitch: { childorder, children } }, info }
  Pedal1:     { data: { Pedal1: { childorder, children } }, info }
  Pedal2:     { data: { Pedal2: { childorder, children } }, info }
  data: {
    Patch: {
      childorder: [...],
      children: {
        Chain, Rig, Input, "Input Vocal", Output, "Output Vocal", Mix,
        "<BlockName>", ...   ← one entry per occupied slot
      }
    }
  }
  info: { version: "1.0.9" }
}
```

### Node format

Every property in `children` is a typed value node:

| `type` | Shape | Meaning |
|--------|-------|---------|
| `0` | `{ type: 0, value: number }` | Numeric — display-unit values (Hz, dB, %, ms), not normalized |
| `1` | `{ type: 1, state: boolean }` | Boolean |
| `4` | `{ type: 4, string: string }` | Enum — must match a documented `options` value |
| `8` | `{ type: 8, string: string }` | File path / display name — set to `""` for file-ref blocks (LoadedClone, IR); these must be set separately via `PUT object-properties` after loading |

Each object node also has a `childorder` array listing its children in display order, and a `type`
field indicating the node kind (typically `"object"` at the block level).

### Chain children

`Patch.children.Chain.children` describes the full 14-slot chain:

```
ModuleType{1..14}: { type: 4, string: "Block Name" | "Empty Slot" }
Routing:           { type: 4, string: "S" | "SPS-1" | "Vocal" | ... }
Tails:             { type: 1, state: boolean }
DoubleSwitch:      { type: 1, state: boolean }
Para1Level:        { type: 0, value: dB }
Para1Pan:          { type: 0, value: 1..5 }
Para2Level:        { type: 0, value: dB }
Para2Pan:          { type: 0, value: 1..5 }
ParaDelay:         { type: 0, value: ms }
ParaXFade:         { type: 0, value: 0..100 }
```

Note: routing is a **string name** here (`"SPS-1"`), not the integer used by the API (`1`). See the
routing name map in the Object Model section.

### Rig metadata (`Patch.children.Rig.children`)

```
PresetName:      { type: 8, string: "Rig Name" }
Tempo:           { type: 0, value: BPM }          ← direct BPM, not normalized
TempoFromMaster: { type: 1, state: boolean }
MIDIOut:         { type: 8, string: "" }
ExtAmp:          { type: 4, string: "None" }
RigCurPedalAB:   { type: 1, state: false }
```

Tempo is in **BPM** directly (e.g., `119.9`). The API uses a normalized 0–1 value; convert with
`BPM = normalizedTempo × 210 + 30`.

### Block nodes

Each occupied slot has a block node at `Patch.children["Block Name"]`:

```json
{
  "childorder": ["Gain", "Tone", "Level", "On", ...],
  "children": {
    "Gain":  { "type": 0, "value": 30 },
    "On":    { "type": 1, "state": true },
    "Tone":  { "type": 0, "value": 67 }
  },
  "type": "object"
}
```

Dual-capable blocks (Amp, Cab, SuperClone, IR, ReValver Amp) include full `{Param}2` variants for
the second channel even when `DoubleMode` is off. This is why `.rig` files are ~60KB while
API-captured `RigDefinition` JSON is ~9KB.

Additional fields present in `.rig` but absent from API-captured block data:
- `Colour` — block color dot in the UI (enum string)
- `PresetName` / `PresetName2` — last-loaded preset name (display only)
- `On` — block bypass state (boolean); included in `.rig`, must be set separately via API

### FootSwitch

At 460 properties and ~38KB, FootSwitch dominates the file size. It stores:
- `ModeNew{1..10}` — switch mode per switch (0=Toggle, 1=Hold, 2=Scene)
- `Module{N}` / `Slot{N}` — block assignment per switch
- `Label{N}` / `Colour{N}` — display label and color per switch
- `Scene{N}_Mode{S}` (×10 switches × 10 scenes) — 0=not controlled, 1=turn on, 2=turn off
- Scene metadata: `SceneActive{N}`, `SceneDoubleSwitch{N}`, `SceneExtAmp{N}`, `ScenePathSwitch{N}`
- Global: `LastScene`, `LastSceneState`, `MetronomeColour`, `MicOutColour`, various `MacroColour{N}`

### Key differences from `RigDefinition` (API format)

| Aspect | `.rig` file | `RigDefinition` (API) |
|--------|-------------|----------------------|
| Routing | String (`"SPS-1"`) | Integer (`1`) |
| Tempo | BPM (`119.9`) | Normalized 0–1 (`0.428`) |
| Chain slots | `ModuleType{N}: string` | Array of slot objects with `moduleType: integer` |
| File refs (LoadedClone, IR) | `""` in block; set via API after load | Documented separately in `fileRefs` |
| Dual-channel params | Always present (`Param2` variants) | Only active params captured |
| `On`, `Colour`, `PresetName` | Present in every block | Not in API-captured blocks |
| Pedal1/Pedal2 | Present | Not captured |

---

## Open Questions

1. **Routing type slot layouts** — Only `Vocal` (routing=5) and `SPS-1` (routing=1) have been
   captured as examples. The remaining routing types need live rig captures to document which
   slots belong to which signal path branch:

   | Value | Name      | Status |
   |-------|-----------|--------|
   | 0     | S         | ✓ captured (`docs/headrush/examples/headrush-rig-example-3.json`) — all blocks in single series path, gaps in slot numbering are just empty slots |
   | 1     | SPS-1     | ✓ captured (`docs/headrush/examples/headrush-rig-example-2.json`) |
   | 2     | SPS-2     | not captured |
   | 3     | SPS-3     | not captured |
   | 4     | PS-1      | not captured |
   | 5     | Vocal     | ✓ captured (`docs/headrush/examples/headrush-rig-example.json`) |
   | 6     | Dual      | not captured — priority: useful for stereo/dual-amp rigs |
   | 7     | Dual Vox-4| not captured |
   | 8     | Dual Vox-2| not captured |
   | 9     | DualGuit  | not captured — priority: common guitar+vocal path |

   For each uncaptured routing: load a rig using it, then run
   `GET /api/v1/subtree/Evil/Engine/Patch/Chain` and record which `ModuleType{N}` slots are
   occupied and what their `EffectType{N}` values are. Add a rig example JSON to `docs/headrush/examples/`.

2. **Pedal Clone file extension** — SuperClone uses `.sc`, Amp Clone uses `.ac`. Pedal Clone
   extension not yet confirmed. Load a rig with a Pedal Clone from USB to capture the
   `LoadedClone` path format.

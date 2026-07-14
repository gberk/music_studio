import net from 'net';
import crypto from 'crypto';
import dns from 'dns';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs-extra';
import { loadConfig } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DeviceInfo {
  address: string;
  loadedRig?: string;
}

export interface RigSummary {
  id: string;
  name: string;
  index: number;
}

export interface ChainSlot {
  slot: number;       // 1–14
  moduleType: number; // 0–271
  blockName: string;  // display name, e.g. "Para EQ"
  effectType: number; // 0–5
  on: boolean;
}

export interface RigDefinition {
  // Patch/Chain — signal chain layout and routing
  chain: {
    routing: number;       // 0–9
    isStereo: boolean;
    voxIsStereo: boolean;
    tails: boolean;
    doubleSwitch?: boolean;
    lock?: boolean;
    lockVox?: boolean;
    slots: ChainSlot[];
  };
  // Patch/{BlockName} — flat property values per block, keyed by display name
  blocks: Record<string, Record<string, unknown>>;
  // Patch/Rig
  rig: Record<string, unknown>;
  // Patch/Input
  input: Record<string, unknown>;
  // Patch/Input_Vocal
  inputVocal: Record<string, unknown>;
  // Patch/Output
  output: Record<string, unknown>;
  // Patch/Output_Vocal
  outputVocal: Record<string, unknown>;
  // Patch/Mix
  mix: Record<string, unknown>;
  // FootSwitch
  footswitch: Record<string, unknown>;
  // Optional — setlist name to assign after push (not stored from exportRig)
  setlist?: string;
}

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

export const ROUTING_NAMES: Record<number, string> = {
  0: 'S',
  1: 'SPS-1',
  2: 'SPS-2',
  3: 'SPS-3',
  4: 'PS-1',
  5: 'Vocal',
  6: 'Dual',
  7: 'Dual Vox-4',
  8: 'Dual Vox-2',
  9: 'DualGuit',
};

// 272-entry array; index = module type integer
export const MODULE_TYPE_NAMES: ReadonlyArray<string> = [
  'Empty Slot',           //   0
  'Amp',                  //   1
  'Amp 2',                //   2
  'ReValver Amp',         //   3
  'ReValver Amp 2',       //   4
  'ReValver Cab',         //   5
  'ReValver Cab 2',       //   6
  'Cab',                  //   7
  'Cab 2',                //   8
  'IR',                   //   9
  'IR 2',                 //  10
  'IR (1024)',             //  11
  'IR (1024) 2',           //  12
  'Amp Clone',            //  13
  'Amp Clone 2',          //  14
  'Pedal Clone',          //  15
  'Pedal Clone 2',        //  16
  'SuperClone',           //  17
  'SuperClone 2',         //  18
  'Gray Comp',            //  19
  'Gray Comp 2',          //  20
  'DynIII Comp',          //  21
  'DynIII Comp 2',        //  22
  'Green JRC-OD',         //  23
  'Green JRC-OD 2',       //  24
  'White Boost',          //  25
  'White Boost 2',        //  26
  'Jimmy OD',             //  27
  'Jimmy OD 2',           //  28
  'Palace OD',            //  29
  'Palace OD 2',          //  30
  'Tri Fuzz',             //  31
  'Tri Fuzz 2',           //  32
  'B Dist 7000',          //  33
  'B Dist 7000 2',        //  34
  'Glorious Drive',       //  35
  'Glorious Drive 2',     //  36
  'B2 Drive',             //  37
  'B2 Drive 2',           //  38
  'D250 Drive',           //  39
  'D250 Drive 2',         //  40
  'Round Fuzz',           //  41
  'Round Fuzz 2',         //  42
  'K Drive',              //  43
  'K Drive 2',            //  44
  'Black Op',             //  45
  'Black Op 2',           //  46
  'Bass EQ',              //  47
  'Bass EQ 2',            //  48
  'Graphic EQ',           //  49
  'Graphic EQ 2',         //  50
  'Ten Freq EQ',          //  51
  'Ten Freq EQ 2',        //  52
  'Para EQ',              //  53
  'Para EQ 2',            //  54
  'AIR Reverb',           //  55
  'AIR Reverb 2',         //  56
  'Eleven Reverb',        //  57
  'Eleven Reverb 2',      //  58
  'Spring Reverb',        //  59
  'Spring Reverb 2',      //  60
  'Volume',               //  61
  'Volume 2',             //  62
  'Side Comp',            //  63
  'Side Comp 2',          //  64
  'Noise Filter',         //  65
  'Noise Filter 2',       //  66
  'Gate',                 //  67
  'Gate 2',               //  68
  'Stereo Doubler',       //  69
  'Stereo Doubler 2',     //  70
  'Oct Fuzz',             //  71
  'Oct Fuzz 2',           //  72
  'Anxiety OD',           //  73
  'Anxiety OD 2',         //  74
  'Anxiety OD V2',        //  75
  'Anxiety OD V2 2',      //  76
  'D1 Dist',              //  77
  'D1 Dist 2',            //  78
  'S1 Drive',             //  79
  'S1 Drive 2',           //  80
  'MX Dist',              //  81
  'MX Dist 2',            //  82
  'Acoust Sim',           //  83
  'Acoust Sim 2',         //  84
  'DC Distort',           //  85
  'DC Distort 2',         //  86
  '8-Bit Crush',          //  87
  '8-Bit Crush 2',        //  88
  'Acoustic Pre',         //  89
  'Acoustic Pre 2',       //  90
  'AIR Filter',           //  91
  'AIR Filter 2',         //  92
  'Chorus',               //  93
  'Chorus 2',             //  94
  'Multi Chorus',         //  95
  'Multi Chorus 2',       //  96
  'Dim Chorus',           //  97
  'Dim Chorus 2',         //  98
  'Flanger',              //  99
  'Flanger 2',            // 100
  'AIR Flanger',          // 101
  'AIR Flanger 2',        // 102
  'Vibe Phaser',          // 103
  'Vibe Phaser 2',        // 104
  'Orange Phaser',        // 105
  'Orange Phaser 2',      // 106
  'Tron Phaser',          // 107
  'Tron Phaser 2',        // 108
  'Stone Phaser',         // 109
  'Stone Phaser 2',       // 110
  'Vibrato',              // 111
  'Vibrato 2',            // 112
  'Rotary',               // 113
  'Rotary 2',             // 114
  'Tremolo',              // 115
  'Tremolo 2',            // 116
  'AIR Vibrato',          // 117
  'AIR Vibrato 2',        // 118
  'Tape Echo',            // 119
  'Tape Echo 2',          // 120
  'Time Warp',            // 121
  'Time Warp 2',          // 122
  'Reverse Delay',        // 123
  'Reverse Delay 2',      // 124
  'BBD Delay',            // 125
  'BBD Delay 2',          // 126
  'Dyn Delay',            // 127
  'Dyn Delay 2',          // 128
  'Spring Guru',          // 129
  'Spring Guru 2',        // 130
  'Shine Wah',            // 131
  'Shine Wah 2',          // 132
  'Black Wah',            // 133
  'Black Wah 2',          // 134
  'More Wah',             // 135
  'More Wah 2',           // 136
  'White Bass Wah',       // 137
  'White Bass Wah 2',     // 138
  'Wham',                 // 139
  'Wham 2',               // 140
  'Harm',                 // 141
  'Harm 2',               // 142
  'Panner',               // 143
  'Panner 2',             // 144
  'Octaves',              // 145
  'Octaves 2',            // 146
  'Octaves Up',           // 147
  'Octaves Up 2',         // 148
  'Tron Filter',          // 149
  'Tron Filter 2',        // 150
  'Smart Harm',           // 151
  'Smart Harm 2',         // 152
  'Env Filter',           // 153
  'Env Filter 2',         // 154
  'Reso Delay',           // 155
  'Reso Delay 2',         // 156
  'Auto Swell',           // 157
  'Auto Swell 2',         // 158
  'Ring Mod',             // 159
  'Ring Mod 2',           // 160
  'AIR Delay',            // 161
  'AIR Delay 2',          // 162
  'Shimmer',              // 163
  'Shimmer 2',            // 164
  'Chord Wham',           // 165
  'Chord Wham 2',         // 166
  'Drop Tune',            // 167
  'Drop Tune 2',          // 168
  'Up Tune',              // 169
  'Up Tune 2',            // 170
  'Feedback',             // 171
  'Feedback 2',           // 172
  'Pitch Delay',          // 173
  'Pitch Delay 2',        // 174
  'Detune',               // 175
  'Detune 2',             // 176
  '12 String',            // 177
  '12 String 2',          // 178
  'Sustain',              // 179
  'Sustain 2',            // 180
  'Hold',                 // 181
  'Hold 2',               // 182
  'Ambi Verb',            // 183
  'Ambi Verb 2',          // 184
  'Party Verb',           // 185
  'Party Verb 2',         // 186
  'Kill Seq',             // 187
  'Kill Seq 2',           // 188
  'Splicer',              // 189
  'Splicer 2',            // 190
  'Multi Delay',          // 191
  'Multi Delay 2',        // 192
  'Grain Delay',          // 193
  'Grain Delay 2',        // 194
  'Pressor',              // 195
  'Pressor 2',            // 196
  'Slammer',              // 197
  'Slammer 2',            // 198
  'Budda Comp',           // 199
  'Budda Comp 2',         // 200
  'Slab O Meat',          // 201
  'Slab O Meat 2',        // 202
  'Black Death',          // 203
  'Black Death 2',        // 204
  'Grinder Bass OD',      // 205
  'Grinder Bass OD 2',    // 206
  'Budda OM OD',          // 207
  'Budda OM OD 2',        // 208
  'Greener',              // 209
  'Greener 2',            // 210
  'Greener Lite',         // 211
  'Greener Lite 2',       // 212
  "Sher'ff",              // 213
  "Sher'ff 2",            // 214
  'Promise EQ',           // 215
  'Promise EQ 2',         // 216
  'G EQ',                 // 217
  'G EQ 2',               // 218
  'Treble Booster',       // 219
  'Treble Booster 2',     // 220
  'Analog Flanger',       // 221
  'Analog Flanger 2',     // 222
  'Digital Flanger',      // 223
  'Digital Flanger 2',    // 224
  'Square-Phase',         // 225
  'Square-Phase 2',       // 226
  'Again Delay',          // 227
  'Again Delay 2',        // 228
  'Bud Wah',              // 229
  'Bud Wah 2',            // 230
  'Budda Karma Chorus',   // 231
  'Budda Karma Chorus 2', // 232
  'Budda Samsara Delay',  // 233
  'Budda Samsara Delay 2',// 234
  'Budda ZenMan',         // 235
  'Budda ZenMan 2',       // 236
  'C2 Bass Chorus',       // 237
  'C2 Bass Chorus 2',     // 238
  'Tube Tremolo',         // 239
  'Tube Tremolo 2',       // 240
  'C2 Chorus',            // 241
  'C2 Chorus 2',          // 242
  'M104 Analog Delay',    // 243
  'M104 Analog Delay 2',  // 244
  'Auto Q 8 Band EQ',     // 245
  'Auto Q 8 Band EQ 2',   // 246
  'Kaften Gate',          // 247
  'Kaften Gate 2',        // 248
  'C-Verb',               // 249
  'C-Verb 2',             // 250
  'Hybrid',               // 251
  'Hybrid 2',             // 252
  'DB-33',                // 253
  'DB-33 2',              // 254
  'Electric',             // 255
  'Electric 2',           // 256
  'Vocal Harmony',        // 257
  'Vocal Harmony 2',      // 258
  'Auto-Tune',            // 259
  'Auto-Tune 2',          // 260
  'Vocal Doubler',        // 261
  'Vocal Doubler 2',      // 262
  'Vocal Stutter',        // 263
  'Vocal Stutter 2',      // 264
  'Vocal Distortion',     // 265
  'Vocal Distortion 2',   // 266
  'Vocoder',              // 267
  'Vocoder 2',            // 268
  'De-Esser',             // 269
  'De-Esser 2',           // 270
  'FX-Loop',              // 271
];

// ─── Block schema loader ──────────────────────────────────────────────────────

type ParamSchema = {
  type: string;
  min?: number;
  max?: number;
  options?: string[];
};
type BlockSchema = Record<string, ParamSchema>;
type AllSchemas = Record<string, BlockSchema>;

let _blockSchemas: AllSchemas | null = null;

async function getBlockSchemas(): Promise<AllSchemas> {
  if (_blockSchemas) return _blockSchemas;
  const schemasPath = path.resolve(__dirname, '../../docs/headrush/headrush-block-schemas.json');
  _blockSchemas = (await fs.readJSON(schemasPath)) as AllSchemas;
  return _blockSchemas;
}

// Normalize block name to schema key: spaces → underscores, strip " 2" suffix
function blockNameToSchemaKey(blockName: string): string {
  return blockName.replace(/ 2$/, '').replace(/ /g, '_');
}

// ─── Minimal WebSocket client ─────────────────────────────────────────────────

class MinimalWebSocket {
  private socket: net.Socket | null = null;
  private _connected = false;

  get connected(): boolean {
    return this._connected && this.socket !== null && !this.socket.destroyed;
  }

  connect(host: string, port = 80): Promise<void> {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const socket = net.createConnection(port, host);
      this.socket = socket;

      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error('WebSocket connection timeout'));
      }, 10000);

      socket.on('connect', () => {
        const handshake = [
          `GET / HTTP/1.1`,
          `Host: ${host}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '',
          '',
        ].join('\r\n');
        socket.write(handshake);
      });

      let headerBuf = '';
      let upgraded = false;
      socket.on('data', (data) => {
        if (!upgraded) {
          headerBuf += data.toString('binary');
          const headerEnd = headerBuf.indexOf('\r\n\r\n');
          if (headerEnd !== -1) {
            const header = headerBuf.slice(0, headerEnd);
            if (header.includes('101 Switching Protocols')) {
              upgraded = true;
              this._connected = true;
              clearTimeout(timer);
              resolve();
            } else {
              clearTimeout(timer);
              socket.destroy();
              reject(new Error(`WebSocket upgrade failed: ${header.split('\r\n')[0]}`));
            }
          }
        }
        // Incoming WebSocket frames are intentionally not parsed —
        // we only need the connection to be registered.
      });

      socket.on('error', (err) => {
        clearTimeout(timer);
        this._connected = false;
        reject(err);
      });

      socket.on('close', () => {
        this._connected = false;
      });
    });
  }

  close(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this._connected = false;
  }
}

// ─── Module-level constants ───────────────────────────────────────────────────

const COMPUTED_BLOCK_PROPS = new Set(['Curve']);

// ─── HeadrushCoreClient ───────────────────────────────────────────────────────

export class HeadrushCoreClient {
  private readonly address: string;
  private readonly baseUrl: string;
  private ws: MinimalWebSocket | null = null;

  constructor(address: string) {
    this.address = address;
    this.baseUrl = `http://${address}/api/v1`;
  }

  /**
   * Resolve device address: try mDNS headrushcore.local first,
   * fall back to configured headrushIp.
   */
  static async create(): Promise<HeadrushCoreClient> {
    let address: string;

    try {
      await dns.promises.lookup('headrushcore.local');
      address = 'headrushcore.local';
    } catch {
      const config = await loadConfig();
      if (!config?.headrushIp) {
        throw new Error(
          'Headrush Core not found via mDNS and no headrushIp configured.\n' +
          'Set it with: rr config set headrushIp <ip-address>',
        );
      }
      address = config.headrushIp;
    }

    return new HeadrushCoreClient(address);
  }

  /** Verify device is reachable and return basic info. */
  async discover(): Promise<DeviceInfo> {
    const result = await this.request<Record<string, { value: Record<string, unknown> }>>(
      'GET', 'subtree/Evil/API/Rigs',
    );
    const loadedName = result['/Evil/API/Rigs']?.value?.loadedName as string | undefined;
    return { address: this.address, loadedRig: loadedName };
  }

  /** List all rigs stored on the device. */
  async listRigs(): Promise<RigSummary[]> {
    const result = await this.request<Record<string, { value: Record<string, unknown> }>>(
      'GET', 'subtree/Evil/API/Rigs',
    );
    const rigsValue = result['/Evil/API/Rigs']?.value ?? {};
    const ids = (rigsValue.AllRigIds as string[]) ?? [];
    const names = (rigsValue.AllRigNames as string[]) ?? [];
    return ids.map((id, i) => ({ id, name: names[i] ?? '', index: i + 1 }));
  }

  /**
   * Switch the active rig on the device.
   * NOTE: this changes what the user sees on the device display.
   *
   * Uses `loadRigConfirm` (the method the web UI uses) with an empty second arg.
   * If the current rig is dirty, discards unsaved changes before loading.
   */
  async loadRig(id: string): Promise<void> {
    await this.ensureWebSocket();

    // If current rig has unsaved changes, discard them so loadRigConfirm doesn't block.
    const rigsState = await this.request<Record<string, { value: Record<string, unknown> }>>(
      'GET', 'subtree/Evil/API/Rigs',
    );
    const dirty = rigsState['/Evil/API/Rigs']?.value?.dirty as boolean | undefined;
    if (dirty) {
      await this.methodCall<void>('Evil/API/RigSaveDialog', 'discard', []);
    }

    await this.methodCall<boolean>('Evil/API/Rigs', 'loadRigConfirm', [id, '']);
  }

  /**
   * Export the complete state of a rig by ID.
   * Side effect: loads the rig on the device (changes the active rig).
   */
  async exportRig(id: string): Promise<RigDefinition> {
    // loadRig requires WebSocket
    await this.ensureWebSocket();
    await this.loadRig(id);

    // Brief pause for the device to settle after load
    await sleep(300);

    const [chainResp, rigResp, inputResp, inputVocalResp, outputResp, outputVocalResp, mixResp, fsResp] =
      await Promise.all([
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Chain'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Rig'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Input'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Input_Vocal'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Output'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Output_Vocal'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Mix'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/FootSwitch'),
      ]);

    const chainValue = chainResp['/Evil/Engine/Patch/Chain']?.value ?? {};

    // Parse occupied chain slots
    const slots: ChainSlot[] = [];
    for (let n = 1; n <= 14; n++) {
      const moduleType = chainValue[`ModuleType${n}`] as number | undefined;
      if (moduleType && moduleType !== 0) {
        const blockName = MODULE_TYPE_NAMES[moduleType] ?? `Unknown(${moduleType})`;
        slots.push({
          slot: n,
          moduleType,
          blockName,
          effectType: (chainValue[`EffectType${n}`] as number) ?? 0,
          on: (chainValue[`On${n}`] as boolean) ?? true,
        });
      }
    }

    // Fetch per-block properties for each occupied slot.
    // Computed/read-only properties (e.g. Curve on Para EQ — a 400-point frequency-response
    // array the device generates for UI display) are excluded: they are not settable via the
    // API and change whenever the device recomputes them, causing false round-trip diffs.
    const blocks: Record<string, Record<string, unknown>> = {};
    for (const slot of slots) {
      const urlName = blockName2Url(slot.blockName);
      try {
        const blockResp = await this.request<SubtreeResp>(
          'GET', `subtree/Evil/Engine/Patch/${urlName}`,
        );
        const blockPath = `/Evil/Engine/Patch/${urlName}`;
        const blockValue = blockResp[blockPath]?.value ?? {};
        // Strip computed props and back-fill slot.on from the block's own On property.
        // On{N} does not exist on the Chain object, so we read it here from the block itself.
        const filtered: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(blockValue)) {
          if (!COMPUTED_BLOCK_PROPS.has(k)) filtered[k] = v;
        }
        blocks[slot.blockName] = filtered;
        slot.on = (blockValue.On as boolean) ?? true;
      } catch (err) {
        process.stderr.write(`Warning: could not read block "${slot.blockName}": ${err}\n`);
        blocks[slot.blockName] = {};
      }
    }

    return {
      chain: {
        routing: (chainValue.Routing as number) ?? 0,
        isStereo: (chainValue.RigIsStereo as boolean) ?? false,
        voxIsStereo: (chainValue.VoxIsStereo as boolean) ?? false,
        tails: (chainValue.Tails as boolean) ?? false,
        doubleSwitch: (chainValue.DoubleSwitch as boolean) ?? false,
        lock: (chainValue.Lock as boolean) ?? false,
        lockVox: (chainValue.LockVox as boolean) ?? false,
        slots,
      },
      blocks,
      rig: rigResp['/Evil/Engine/Patch/Rig']?.value ?? {},
      input: inputResp['/Evil/Engine/Patch/Input']?.value ?? {},
      inputVocal: inputVocalResp['/Evil/Engine/Patch/Input_Vocal']?.value ?? {},
      output: outputResp['/Evil/Engine/Patch/Output']?.value ?? {},
      outputVocal: outputVocalResp['/Evil/Engine/Patch/Output_Vocal']?.value ?? {},
      mix: mixResp['/Evil/Engine/Patch/Mix']?.value ?? {},
      footswitch: filterFootswitch(fsResp['/Evil/Engine/FootSwitch']?.value ?? {}),
    };
  }

  /**
   * Push a RigDefinition to the device and save it.
   * Validates the rig before sending. Returns the new rig ID.
   */
  async pushRig(rig: RigDefinition): Promise<{ id: string }> {
    const validation = await validateRigDefinition(rig);

    for (const warn of validation.warnings) {
      process.stderr.write(`Warning: ${warn}\n`);
    }
    if (validation.errors.length > 0) {
      for (const err of validation.errors) {
        process.stderr.write(`${err}\n`);
      }
      throw new Error('RigDefinition validation failed');
    }

    await this.ensureWebSocket();

    // 1. Create a new blank rig
    await this.methodCall<boolean>('Evil/API/Rigs', 'makeNewRig', [-1]);
    await sleep(200);

    // 2. Set chain slot types (block type for each occupied slot).
    // Despite chain properties being named ModuleType1–ModuleType14 (1-indexed), the
    // setModuleTypeInternal method takes a 0-indexed slot argument. Passing slot N places
    // the block in chain position N+1. Confirmed via live round-trip testing: passing slot
    // numbers directly (without -1) caused all blocks to appear one slot higher than expected.
    for (const slot of rig.chain.slots) {
      await this.methodCall<boolean>(
        'Evil/Engine/Patch/Chain',
        'setModuleTypeInternal',
        [slot.slot - 1, slot.moduleType],
      );
    }
    await sleep(200);

    // 3. Set per-block parameters. On state is included in params (exported from the block's
    // own On property — On{N} does not exist on the Chain object).
    for (const [blockName, params] of Object.entries(rig.blocks)) {
      if (Object.keys(params).length === 0) continue;
      const urlName = blockName2Url(blockName);
      try {
        await this.request('PUT', `object-properties/Evil/Engine/Patch/${urlName}`, params);
      } catch (err) {
        process.stderr.write(`Warning: could not set params for block "${blockName}": ${err}\n`);
      }
    }

    // 4. Set chain-level properties (routing, stereo flags, tails)
    // Note: On{N} is not a chain property — it lives on each block object (set in step 3).
    await this.request('PUT', 'object-properties/Evil/Engine/Patch/Chain', {
      Routing: rig.chain.routing,
      RigIsStereo: rig.chain.isStereo,
      VoxIsStereo: rig.chain.voxIsStereo,
      Tails: rig.chain.tails,
      ...(rig.chain.doubleSwitch !== undefined && { DoubleSwitch: rig.chain.doubleSwitch }),
    });

    // 5. Set rig-level properties (name, tempo, etc.)
    if (Object.keys(rig.rig).length > 0) {
      await this.request('PUT', 'object-properties/Evil/Engine/Patch/Rig', rig.rig);
    }

    // 6. Set input/output/mix
    if (Object.keys(rig.input).length > 0) {
      await this.request('PUT', 'object-properties/Evil/Engine/Patch/Input', rig.input);
    }
    if (Object.keys(rig.inputVocal).length > 0) {
      await this.request('PUT', 'object-properties/Evil/Engine/Patch/Input_Vocal', rig.inputVocal);
    }
    if (Object.keys(rig.output).length > 0) {
      await this.request('PUT', 'object-properties/Evil/Engine/Patch/Output', rig.output);
    }
    if (Object.keys(rig.outputVocal).length > 0) {
      await this.request('PUT', 'object-properties/Evil/Engine/Patch/Output_Vocal', rig.outputVocal);
    }
    if (Object.keys(rig.mix).length > 0) {
      await this.request('PUT', 'object-properties/Evil/Engine/Patch/Mix', rig.mix);
    }

    // 7. Set footswitch data
    const fsToSet = filterFootswitch(rig.footswitch);
    if (Object.keys(fsToSet).length > 0) {
      await this.request('PUT', 'object-properties/Evil/Engine/FootSwitch', fsToSet);
    }

    // 8. Save the rig
    const rigName = (rig.rig.PresetName as string | undefined) ?? 'New Rig';
    await this.methodCall<boolean>('Evil/API/Rigs', 'saveRigAs', [rigName, -1]);
    await sleep(300);

    // 9. Find the new rig ID
    const rigs = await this.listRigs();
    const saved = rigs.find((r) => r.name === rigName);

    // 10. Assign to setlist if requested
    if (rig.setlist && saved) {
      await this.assignToSetlist(saved.id, rig.setlist).catch((err) => {
        process.stderr.write(`Warning: could not assign rig to setlist "${rig.setlist}": ${err}\n`);
      });
    }

    return { id: saved?.id ?? '' };
  }

  /** Create a new blank unsaved rig on the device. */
  async makeNewRig(): Promise<void> {
    await this.ensureWebSocket();
    await this.methodCall<boolean>('Evil/API/Rigs', 'makeNewRig', [-1]);
  }

  /** Save the currently loaded rig in place (preserves ID and position). */
  async saveRig(): Promise<void> {
    await this.ensureWebSocket();
    await this.methodCall<boolean>('Evil/API/Rigs', 'saveRig', []);
  }

  /**
   * Return the active rig's name and ID. Reads /Evil/API/Rigs in one request.
   * Returns null if no rig is currently loaded.
   */
  async getActiveRig(): Promise<{ id: string; name: string } | null> {
    const result = await this.request<Record<string, { value: Record<string, unknown> }>>(
      'GET', 'subtree/Evil/API/Rigs',
    );
    const rigsValue = result['/Evil/API/Rigs']?.value ?? {};
    const loadedName = rigsValue.loadedName as string | undefined;
    const ids = (rigsValue.AllRigIds as string[]) ?? [];
    const names = (rigsValue.AllRigNames as string[]) ?? [];
    if (!loadedName) return null;
    const idx = names.findIndex((n) => n === loadedName);
    if (idx === -1) return null;
    return { id: ids[idx], name: loadedName };
  }

  /** Read the current footswitch state (filtered, ready to inspect or diff). */
  async readFootswitch(): Promise<Record<string, unknown>> {
    const fsResp = await this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/FootSwitch');
    return filterFootswitch(fsResp['/Evil/Engine/FootSwitch']?.value ?? {});
  }

  /**
   * PUT footswitch properties. Requires an active WebSocket session.
   * For multi-step updates (mode first, then label/module) call this twice.
   */
  async putFootswitchProperties(props: Record<string, unknown>): Promise<void> {
    await this.ensureWebSocket();
    await this.request('PUT', 'object-properties/Evil/Engine/FootSwitch', props);
  }

  /** Read chain state and return occupied slots (fast — no per-block param fetch). */
  async readChainSlots(): Promise<ChainSlot[]> {
    const chainResp = await this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Chain');
    const chainValue = chainResp['/Evil/Engine/Patch/Chain']?.value ?? {};
    const slots: ChainSlot[] = [];
    for (let n = 1; n <= 14; n++) {
      const moduleType = chainValue[`ModuleType${n}`] as number | undefined;
      if (moduleType && moduleType !== 0) {
        const blockName = MODULE_TYPE_NAMES[moduleType] ?? `Unknown(${moduleType})`;
        slots.push({
          slot: n,
          moduleType,
          blockName,
          effectType: (chainValue[`EffectType${n}`] as number) ?? 0,
          on: (chainValue[`On${n}`] as boolean) ?? true,
        });
      }
    }
    return slots;
  }

  /** Apply a vault RigDefinition diff to the rig currently on the device and save in place. */
  async updateRig(id: string, vaultDef: RigDefinition): Promise<void> {
    await this.ensureWebSocket();

    // 1. Load the rig and wait for device to settle
    await this.loadRig(id);
    await sleep(300);

    // 2. Fetch all device subtrees in parallel
    const [chainResp, rigResp, inputResp, inputVocalResp, outputResp, outputVocalResp, mixResp, fsResp] =
      await Promise.all([
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Chain'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Rig'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Input'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Input_Vocal'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Output'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Output_Vocal'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Mix'),
        this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/FootSwitch'),
      ]);

    const chainValue = chainResp['/Evil/Engine/Patch/Chain']?.value ?? {};

    // 3. Parse device slots and fetch per-block properties
    const deviceSlots: ChainSlot[] = [];
    for (let n = 1; n <= 14; n++) {
      const moduleType = chainValue[`ModuleType${n}`] as number | undefined;
      if (moduleType && moduleType !== 0) {
        const blockName = MODULE_TYPE_NAMES[moduleType] ?? `Unknown(${moduleType})`;
        deviceSlots.push({
          slot: n,
          moduleType,
          blockName,
          effectType: (chainValue[`EffectType${n}`] as number) ?? 0,
          on: (chainValue[`On${n}`] as boolean) ?? true,
        });
      }
    }

    const deviceBlocks: Record<string, Record<string, unknown>> = {};
    for (const slot of deviceSlots) {
      const urlName = blockName2Url(slot.blockName);
      try {
        const blockResp = await this.request<SubtreeResp>(
          'GET', `subtree/Evil/Engine/Patch/${urlName}`,
        );
        const blockPath = `/Evil/Engine/Patch/${urlName}`;
        const blockValue = blockResp[blockPath]?.value ?? {};
        const filtered: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(blockValue)) {
          if (!COMPUTED_BLOCK_PROPS.has(k)) filtered[k] = v;
        }
        deviceBlocks[slot.blockName] = filtered;
      } catch (err) {
        process.stderr.write(`Warning: could not read block "${slot.blockName}" from device: ${err}\n`);
        deviceBlocks[slot.blockName] = {};
      }
    }

    const failures: string[] = [];

    // 4a. Chain slots: if layout differs, re-run full setModuleTypeInternal for all vault slots
    const deviceSlotKey = deviceSlots.map((s) => `${s.slot}:${s.moduleType}`).join(',');
    const vaultSlotKey = vaultDef.chain.slots.map((s) => `${s.slot}:${s.moduleType}`).join(',');
    if (deviceSlotKey !== vaultSlotKey) {
      process.stderr.write('chain: applying slot changes...\n');
      for (const slot of vaultDef.chain.slots) {
        try {
          await this.methodCall<boolean>(
            'Evil/Engine/Patch/Chain',
            'setModuleTypeInternal',
            [slot.slot - 1, slot.moduleType],
          );
        } catch (err) {
          const msg = `could not set slot ${slot.slot} to moduleType ${slot.moduleType}: ${err}`;
          process.stderr.write(`Warning: ${msg}\n`);
          failures.push(msg);
        }
      }
      await sleep(200);
    }

    // 4b. Chain properties: diff Routing, RigIsStereo, VoxIsStereo, Tails, DoubleSwitch
    const chainChanges: Record<string, unknown> = {};
    const chainMap: Array<[string, unknown]> = [
      ['Routing', vaultDef.chain.routing],
      ['RigIsStereo', vaultDef.chain.isStereo],
      ['VoxIsStereo', vaultDef.chain.voxIsStereo],
      ['Tails', vaultDef.chain.tails],
      ...(vaultDef.chain.doubleSwitch !== undefined
        ? [['DoubleSwitch', vaultDef.chain.doubleSwitch] as [string, unknown]]
        : []),
    ];
    for (const [k, v] of chainMap) {
      if (JSON.stringify(v) !== JSON.stringify(chainValue[k])) {
        chainChanges[k] = v;
      }
    }
    if (Object.keys(chainChanges).length > 0) {
      process.stderr.write('chain: applying changes...\n');
      try {
        await this.request('PUT', 'object-properties/Evil/Engine/Patch/Chain', chainChanges);
      } catch (err) {
        const msg = `could not update chain properties: ${err}`;
        process.stderr.write(`Warning: ${msg}\n`);
        failures.push(msg);
      }
    }

    // 4c. Blocks: diff vault vs device, PUT only changed blocks (skipping COMPUTED_BLOCK_PROPS)
    for (const [blockName, vaultParams] of Object.entries(vaultDef.blocks)) {
      const deviceParams = deviceBlocks[blockName] ?? {};
      const blockChanges: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(vaultParams)) {
        if (COMPUTED_BLOCK_PROPS.has(k)) continue;
        if (JSON.stringify(v) !== JSON.stringify(deviceParams[k])) {
          blockChanges[k] = v;
        }
      }
      if (Object.keys(blockChanges).length > 0) {
        process.stderr.write(`block ${blockName}: applying changes...\n`);
        const urlName = blockName2Url(blockName);
        try {
          await this.request('PUT', `object-properties/Evil/Engine/Patch/${urlName}`, blockChanges);
        } catch (err) {
          const msg = `could not update block "${blockName}": ${err}`;
          process.stderr.write(`Warning: ${msg}\n`);
          failures.push(msg);
        }
      }
    }

    // 4d. Flat sections: rig, input, inputVocal, output, outputVocal, mix
    const flatSections: Array<{
      name: string;
      vaultData: Record<string, unknown>;
      deviceData: Record<string, unknown>;
      urlPath: string;
    }> = [
      {
        name: 'rig',
        vaultData: vaultDef.rig,
        deviceData: rigResp['/Evil/Engine/Patch/Rig']?.value ?? {},
        urlPath: 'object-properties/Evil/Engine/Patch/Rig',
      },
      {
        name: 'input',
        vaultData: vaultDef.input,
        deviceData: inputResp['/Evil/Engine/Patch/Input']?.value ?? {},
        urlPath: 'object-properties/Evil/Engine/Patch/Input',
      },
      {
        name: 'inputVocal',
        vaultData: vaultDef.inputVocal,
        deviceData: inputVocalResp['/Evil/Engine/Patch/Input_Vocal']?.value ?? {},
        urlPath: 'object-properties/Evil/Engine/Patch/Input_Vocal',
      },
      {
        name: 'output',
        vaultData: vaultDef.output,
        deviceData: outputResp['/Evil/Engine/Patch/Output']?.value ?? {},
        urlPath: 'object-properties/Evil/Engine/Patch/Output',
      },
      {
        name: 'outputVocal',
        vaultData: vaultDef.outputVocal,
        deviceData: outputVocalResp['/Evil/Engine/Patch/Output_Vocal']?.value ?? {},
        urlPath: 'object-properties/Evil/Engine/Patch/Output_Vocal',
      },
      {
        name: 'mix',
        vaultData: vaultDef.mix,
        deviceData: mixResp['/Evil/Engine/Patch/Mix']?.value ?? {},
        urlPath: 'object-properties/Evil/Engine/Patch/Mix',
      },
    ];

    for (const section of flatSections) {
      const sectionChanges: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(section.vaultData)) {
        if (JSON.stringify(v) !== JSON.stringify(section.deviceData[k])) {
          sectionChanges[k] = v;
        }
      }
      if (Object.keys(sectionChanges).length > 0) {
        process.stderr.write(`${section.name}: applying changes...\n`);
        try {
          await this.request('PUT', section.urlPath, sectionChanges);
        } catch (err) {
          const msg = `could not update ${section.name}: ${err}`;
          process.stderr.write(`Warning: ${msg}\n`);
          failures.push(msg);
        }
      }
    }

    // 4e. Footswitch (3-step diff)
    const deviceFs = filterFootswitch(fsResp['/Evil/Engine/FootSwitch']?.value ?? {});
    const vaultFs = filterFootswitch(vaultDef.footswitch);

    // Step 1: ModeNew\d+ changes
    const fsModeChanges: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vaultFs)) {
      if (/^ModeNew\d+$/.test(k) && JSON.stringify(v) !== JSON.stringify(deviceFs[k])) {
        fsModeChanges[k] = v;
      }
    }
    if (Object.keys(fsModeChanges).length > 0) {
      process.stderr.write('footswitch-mode: applying changes...\n');
      try {
        await this.request('PUT', 'object-properties/Evil/Engine/FootSwitch', fsModeChanges);
      } catch (err) {
        const msg = `could not update footswitch ModeNew props: ${err}`;
        process.stderr.write(`Warning: ${msg}\n`);
        failures.push(msg);
      }
    }

    // Step 2: UserFootSwitchText\d+, FootSwitchColour\d+, and all other changed footswitch props
    const fsTextColorOtherChanges: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vaultFs)) {
      if (/^ModeNew\d+$/.test(k)) continue;
      if (/^Scene\d+_\d+_Mode$/.test(k)) continue;
      if (JSON.stringify(v) !== JSON.stringify(deviceFs[k])) {
        fsTextColorOtherChanges[k] = v;
      }
    }
    if (Object.keys(fsTextColorOtherChanges).length > 0) {
      process.stderr.write('footswitch: applying changes...\n');
      try {
        await this.request('PUT', 'object-properties/Evil/Engine/FootSwitch', fsTextColorOtherChanges);
      } catch (err) {
        const msg = `could not update footswitch text/color props: ${err}`;
        process.stderr.write(`Warning: ${msg}\n`);
        failures.push(msg);
      }
    }

    // Step 3: Scene\d+_\d+_Mode changes
    const fsSceneChanges: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(vaultFs)) {
      if (/^Scene\d+_\d+_Mode$/.test(k) && JSON.stringify(v) !== JSON.stringify(deviceFs[k])) {
        fsSceneChanges[k] = v;
      }
    }
    if (Object.keys(fsSceneChanges).length > 0) {
      process.stderr.write('footswitch-scene: applying changes...\n');
      try {
        await this.request('PUT', 'object-properties/Evil/Engine/FootSwitch', fsSceneChanges);
      } catch (err) {
        const msg = `could not update footswitch scene props: ${err}`;
        process.stderr.write(`Warning: ${msg}\n`);
        failures.push(msg);
      }
    }

    // 5. Print failures summary if any
    if (failures.length > 0) {
      process.stderr.write(`updateRig completed with ${failures.length} failure(s).\n`);
    }

    // 6. Save the rig in place — let it throw if it fails
    await this.saveRig();
    await sleep(300);
  }

  /** Place a block type in a chain slot (0-indexed). */
  async setModuleType(slot: number, moduleType: number): Promise<void> {
    await this.ensureWebSocket();
    await this.methodCall<boolean>('Evil/Engine/Patch/Chain', 'setModuleTypeInternal', [slot, moduleType]);
  }

  /** Delete a rig from the device by ID. */
  async deleteRig(id: string): Promise<void> {
    await this.ensureWebSocket();
    await this.methodCall<boolean>('Evil/API/Rigs', 'deleteRig', [id]);
  }

  /** Rename a rig on the device by ID. */
  async renameRig(id: string, name: string): Promise<void> {
    await this.ensureWebSocket();
    await this.methodCall<boolean>('Evil/API/Rigs', 'renameRig', [id, name]);
  }

  /**
   * Set the device master tempo (global metronome/tap-tempo clock).
   * Rigs with TempoFromMaster=true sync to this. BPM clamped to 30–240.
   * Returns the clamped BPM.
   */
  async setMasterTempo(bpm: number): Promise<number> {
    const clamped = Math.max(30, Math.min(240, Math.round(bpm)));
    await this.ensureWebSocket();
    await this.request('PUT', 'object-properties/Evil/Engine/Tempo', {
      Tempo: (clamped - 30) / 210,
    });
    return clamped;
  }

  /** Read the device master tempo in BPM. */
  async getMasterTempo(): Promise<number> {
    const resp = await this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Tempo');
    const normalized = (resp['/Evil/Engine/Tempo']?.value?.Tempo as number) ?? 0;
    return Math.round(normalized * 210 + 30);
  }

  /** Close the WebSocket connection. */
  close(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────────────

  private async ensureWebSocket(): Promise<void> {
    if (this.ws?.connected) return;
    this.ws = new MinimalWebSocket();
    try {
      const host = this.address;
      await this.ws.connect(host, 80);
      // Brief pause for the device to register the session
      await sleep(200);
    } catch (err) {
      this.ws = null;
      throw new Error(
        `Error: Headrush Core not reachable at ${this.address}. ` +
        `Check headrushIp config or verify the device is on the network.\n${err}`,
      );
    }
  }

  private async request<T>(
    method: string,
    pathSuffix: string,
    body?: unknown,
    timeoutMs = 15000,
  ): Promise<T> {
    const url = `${this.baseUrl}/${pathSuffix}`;
    const opts: RequestInit = {
      method,
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (body !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
    let resp: Response;
    try {
      resp = await fetch(url, opts);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('ECONNREFUSED') ||
        msg.includes('ENOTFOUND') ||
        msg.includes('timeout') ||
        msg.includes('TimeoutError')
      ) {
        throw new Error(
          `Error: Headrush Core not reachable at ${this.address}. ` +
          `Check headrushIp config or verify the device is on the network.`,
        );
      }
      throw err;
    }
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      throw new Error(`HTTP ${resp.status} ${resp.statusText} on ${method} /${pathSuffix}: ${body}`);
    }
    const text = await resp.text();
    if (!text) return undefined as unknown as T;
    return JSON.parse(text) as T;
  }

  private async methodCall<T>(objectPath: string, method: string, args: unknown[]): Promise<T> {
    const result = await this.request<{ methodReturnValue: T }>(
      'POST',
      `object-method/${objectPath}/${method}`,
      { arguments: args },
    );
    return result.methodReturnValue;
  }

  private async assignToSetlist(rigId: string, setlistName: string): Promise<void> {
    // Attempt to find the setlist by name and add the rig to it.
    // The "add rig to setlist" API is not confirmed; attempt getSetlist+saveSetlist.
    const result = await this.request<Record<string, { value: Record<string, unknown> }>>(
      'GET', 'subtree/Evil/API/Setlists',
    );
    const setlistsValue = result['/Evil/API/Setlists']?.value ?? {};
    const names = (setlistsValue.SetlistNames as string[]) ?? [];
    const ids = (setlistsValue.SetlistIds as string[]) ?? [];

    const idx = names.findIndex(
      (n) => n.toLowerCase() === setlistName.toLowerCase(),
    );
    if (idx === -1) {
      process.stderr.write(`Warning: setlist "${setlistName}" not found on device — skipping assignment.\n`);
      return;
    }

    const setlistId = ids[idx];
    // Attempt to add via saveSetlist with the rig included.
    // If this call fails, log and skip silently.
    try {
      await this.methodCall<unknown>('Evil/API/Setlists', 'saveSetlist', [setlistId, setlistName]);
    } catch {
      process.stderr.write(
        `Warning: could not assign rig "${rigId}" to setlist "${setlistName}" — no confirmed API method. Skipping.\n`,
      );
    }
  }
}

// ─── expandDefaults ───────────────────────────────────────────────────────────

/**
 * Partial rig format produced by the agent: name + chain + blocks only.
 * Detection: absence of the `footswitch` key.
 */
export interface PartialRigDefinition {
  name: string;
  chain: {
    routing: number;
    isStereo: boolean;
    slots: ChainSlot[];
    voxIsStereo?: boolean;
    tails?: boolean;
    doubleSwitch?: boolean;
    lock?: boolean;
    lockVox?: boolean;
  };
  blocks: RigDefinition['blocks'];
}

/**
 * Fill structural defaults into a partial rig definition, producing a complete
 * RigDefinition ready for pushRig / validateRigDefinition.
 *
 * Default values sourced from Wd4 (the most-practiced real-world rig in the
 * vault), except `mix` which uses neutral symmetric defaults so it doesn't
 * impose Wd4's parallel-routing levels on a fresh S-routing rig.
 *
 * footswitch is set to {} — makeNewRig initializes it on the device.
 */
export function expandDefaults(partial: PartialRigDefinition): RigDefinition {
  const chain: RigDefinition['chain'] = {
    voxIsStereo: false,
    tails: false,
    doubleSwitch: false,
    lock: false,
    lockVox: false,
    ...partial.chain,
  };

  return {
    chain,
    blocks: partial.blocks,
    rig: {
      PresetName: partial.name,
      Tempo: 0.4280952215194702,
      TempoFromMaster: true,
      MIDIOut: '',
      ExtAmp: 0,
      RigCurPedalAB: false,
    },
    input: {
      InputGain: 0.8611111044883728,
      GateThresh: 0,
      GateRelease: 0.2994985282421112,
      FilterThreshold: 0,
      Lock: false,
      RigInput: false,
      PPTInGain: 0.5,
      PPTMono: false,
      PPTRange: 1,
      PPTTrigThresh: 0,
      PPTEndThresh: 0.5,
      PPTRetrigger: true,
      PresetName: '',
    },
    inputVocal: {
      GateThresh: 0.5,
      GateRelease: 0.2994985282421112,
      FilterThreshold: 0,
      EQHigh: 0.5, EQHighF: 0.21384866535663605,
      EQMid: 0.5,  EQMidF: 0.07448714226484299,
      EQLow: 0.5,  EQLowF: 0.389192670583725,
      HP: 0,
      LockVox: false,
      PresetName: '',
    },
    output: {
      RigVolume: 0.47291669249534607,
      RigWidth: 1,
      ToAmpGain: 0.4624999761581421,
      PresetName: '',
    },
    outputVocal: {
      RigVolume: 0.625,
      RigWidth: 1,
      PresetName: '',
    },
    mix: {
      Para1Level: 0.75,
      Para1Pan: 0.5,
      Para2Level: 0.75,
      Para2Pan: 0.5,
      ParaDelay: 0.5,
      ParaXFade: 0.5,
      PresetName: '',
    },
    footswitch: {},
  };
}

// ─── Validation ───────────────────────────────────────────────────────────────

export async function validateRigDefinition(rig: RigDefinition): Promise<ValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];

  // ── Structural validation ─────────────────────────────────────────────────

  const required = ['chain', 'blocks', 'rig', 'input', 'output', 'footswitch'] as const;
  for (const field of required) {
    if (!rig[field] || typeof rig[field] !== 'object') {
      errors.push(`Error: Missing required field "${field}" in RigDefinition.`);
    }
  }

  if (errors.length > 0) return { errors, warnings }; // bail early — structure is broken

  // Slot number validation
  const seenSlots = new Set<number>();
  for (const slot of rig.chain.slots) {
    if (!Number.isInteger(slot.slot) || slot.slot < 1 || slot.slot > 14) {
      errors.push(`Error: Slot number ${slot.slot} is out of range (must be 1–14).`);
    }
    if (seenSlots.has(slot.slot)) {
      errors.push(`Error: Duplicate slot assignment for slot ${slot.slot}.`);
    }
    seenSlots.add(slot.slot);
  }

  // Routing mode validation
  if (!Number.isInteger(rig.chain.routing) || rig.chain.routing < 0 || rig.chain.routing > 9) {
    errors.push(`Error: Routing mode ${rig.chain.routing} is out of range (must be 0–9).`);
  }

  // Each block in chain must have an entry in blocks
  for (const slot of rig.chain.slots) {
    if (!(slot.blockName in rig.blocks)) {
      errors.push(
        `Error: Block "${slot.blockName}" in chain slot ${slot.slot} has no entry in blocks.`,
      );
    }
  }

  // Footswitch switch index validation (properties like ModeNew1..ModeNew10)
  for (let n = 1; n <= 10; n++) {
    const key = `ModeNew${n}`;
    const val = rig.footswitch[key];
    if (val !== undefined && (typeof val !== 'number' || val < 0 || val > 2)) {
      errors.push(`Error: FootSwitch ${key} value ${val} is invalid (must be 0–2).`);
    }
  }

  // Scene slot indices
  for (let s = 1; s <= 10; s++) {
    for (let slot = 1; slot <= 14; slot++) {
      const key = `Scene${s}_${slot}_Mode`;
      const val = rig.footswitch[key];
      if (val !== undefined && typeof val === 'number' && (val < 0 || val > 2)) {
        errors.push(`Error: FootSwitch ${key} value ${val} is invalid (must be 0–2).`);
      }
    }
  }

  // ── Semantic validation ───────────────────────────────────────────────────

  const schemas = await getBlockSchemas();
  const knownSchemaKeys = new Set(Object.keys(schemas));

  for (const [blockName, params] of Object.entries(rig.blocks)) {
    const schemaKey = blockNameToSchemaKey(blockName);

    if (!knownSchemaKeys.has(schemaKey)) {
      errors.push(
        `Error: Unknown block type "${blockName}". ` +
        `Block names must be from the 136 known types in docs/headrush/headrush-block-schemas.json.`,
      );
      continue; // skip param validation for unknown blocks
    }

    const blockSchema = schemas[schemaKey];

    for (const [paramName, paramValue] of Object.entries(params)) {
      // SltEQ* are device-internal slot-level EQ params present on every block.
      // Their values are stored in a device-internal unit that doesn't match schema ranges.
      if (paramName.startsWith('SltEQ')) continue;

      const paramSchema = blockSchema[paramName];
      if (!paramSchema) continue; // unknown param — don't validate

      if (paramSchema.options) {
        if (paramSchema.type === 'string') {
          // String enum — hard-fail on unknown value
          if (typeof paramValue !== 'string' || !paramSchema.options.includes(paramValue)) {
            errors.push(
              `Error: Block "${blockName}" param "${paramName}" value "${paramValue}" is not a valid option. ` +
              `Expected one of: ${paramSchema.options.join(', ')}.`,
            );
          }
        } else if (paramSchema.type === 'integer') {
          // Integer-indexed enum — validate it's an integer index within range
          if (typeof paramValue !== 'number' || !Number.isInteger(paramValue) ||
              paramValue < 0 || paramValue >= paramSchema.options.length) {
            errors.push(
              `Error: Block "${blockName}" param "${paramName}" value "${paramValue}" is not a valid option index. ` +
              `Expected integer 0–${paramSchema.options.length - 1} (${paramSchema.options.join(', ')}).`,
            );
          }
        } else if (paramSchema.type === 'boolean') {
          // Boolean enum (e.g. On/Off stored as true/false) — just validate it's a boolean
          if (typeof paramValue !== 'boolean') {
            errors.push(
              `Error: Block "${blockName}" param "${paramName}" value "${paramValue}" must be a boolean.`,
            );
          }
        }
      } else if (paramSchema.type === 'number' && paramSchema.min !== undefined && paramSchema.max !== undefined) {
        // Numeric param — warn if out of documented range, but do NOT clamp.
        // Block param values are stored by the device in internal units that may differ
        // from the UI-facing ranges in the schema (e.g. normalized 0–1 vs Hz).
        // Mutating backed-up values would corrupt round-trips.
        if (typeof paramValue === 'number') {
          if (paramValue < paramSchema.min || paramValue > paramSchema.max) {
            warnings.push(
              `Block "${blockName}" param "${paramName}" value ${paramValue} is outside documented range ` +
              `(${paramSchema.min}–${paramSchema.max}).`,
            );
          }
        }
      } else if (paramSchema.type === 'string') {
        // File path param — warn if suspicious but don't fail
        if (typeof paramValue === 'string' && paramValue.length > 0) {
          // USB mount point observed as /media/External/ on test device; may vary.
          if (paramValue.startsWith('/') && !paramValue.startsWith('/media/')) {
            warnings.push(
              `Block "${blockName}" param "${paramName}" path "${paramValue}" ` +
              `starts with "/" but not "/media/" — verify this file exists on the device.`,
            );
          }
        }
      }
    }
  }

  return { errors, warnings };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Convert block display name to URL path component: spaces → underscores. */
export function blockName2Url(blockName: string): string {
  return blockName.replace(/ /g, '_');
}

/** Convert A-bank position (1–5) to footswitch slot number. A1=SW6, A2=SW7, ..., A5=SW10. */
export function bankAtoSlot(position: number): number {
  return position + 5;
}

/** Convert B-bank position (1–5) to footswitch slot number. B1=SW1, B2=SW2, ..., B5=SW5. */
export function bankBtoSlot(position: number): number {
  return position;
}

/**
 * Strip non-settable properties from a footswitch value object before export or push.
 *
 * The API subtree for /Evil/Engine/FootSwitch includes a handful of aggregate or read-only
 * entries that are not valid PUT targets:
 * - Scene{N} / State2Scene{N} — empty-string aggregate nodes; the individual per-slot
 *   properties (Scene{N}_{slot}_Mode, etc.) are the actual settable properties.
 * - .rig-format colour constants (ColourBlue, ColourGreen, ColourPink, SystemColour,
 *   TapTempoColour) — present in native .rig files but not in the API property model.
 * Sending any of these in a PUT causes a 404 for the entire request.
 */
function filterFootswitch(fs: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fs)) {
    if (/^(State2)?Scene\d+$/.test(k)) continue;
    if (['ColourBlue', 'ColourGreen', 'ColourPink', 'SystemColour', 'TapTempoColour'].includes(k)) continue;
    result[k] = v;
  }
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type SubtreeResp = Record<string, { value: Record<string, unknown> } | undefined>;

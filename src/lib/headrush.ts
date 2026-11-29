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
  moduleType: number; // index into the device's ModuleTypes table (firmware-specific)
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

/** Tone 3000 gear categories. "amp" captures need an IR after them; "amp-cab"/"full-rig" do not. */
export type ToneGear = 'amp' | 'amp-cab' | 'pedal' | 'full-rig' | 'ir' | 'outboard' | 'experimental';

/** A Tone 3000 tone (a capture pack) as returned by the device's searchTones. Partial. */
export interface Tone3000Tone {
  id: number;
  title: string;
  gear: string;
  url: string;
  description?: string;
  models_count?: number;
  a1_models_count?: number;
  a2_models_count?: number;
  downloads_count?: number;
  favorites_count?: number;
  makes?: { name: string }[];
  tags?: { name: string }[];
}

/** One downloadable .nam model inside a tone. */
export interface Tone3000Model {
  id: number;
  name: string;
  url: string;
  calibrated?: boolean;
  /** "A2" is the current NAM architecture; "A1" is legacy. */
  architecture: 'A1' | 'A2';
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

/**
 * Snapshot of the device's module-type table (GET /Evil/API/Blocks → ModuleTypes),
 * captured from firmware 5.2.0. Index = module type integer.
 *
 * The numbering is NOT stable across firmware: 5.x inserted Neural Amp Modeler (19–20),
 * Graphic Bass EQ (29–30) and Flora Verb (41–42) mid-table and shifted most other IDs.
 * Code that talks to the device must use HeadrushCoreClient.getModuleTypes() instead;
 * this snapshot is only for offline use (validation, docs, scripts without a device).
 */
export const MODULE_TYPE_NAMES: ReadonlyArray<string> = [
  'Empty Slot',              //   0
  'Amp',                     //   1
  'Amp 2',                   //   2
  'ReValver Amp',            //   3
  'ReValver Amp 2',          //   4
  'ReValver Cab',            //   5
  'ReValver Cab 2',          //   6
  'Cab',                     //   7
  'Cab 2',                   //   8
  'IR',                      //   9
  'IR 2',                    //  10
  'IR (1024)',               //  11
  'IR (1024) 2',             //  12
  'Amp Clone',               //  13
  'Amp Clone 2',             //  14
  'Pedal Clone',             //  15
  'Pedal Clone 2',           //  16
  'SuperClone',              //  17
  'SuperClone 2',            //  18
  'Neural Amp Modeler',      //  19
  'Neural Amp Modeler 2',    //  20
  'Gray Comp',               //  21
  'Gray Comp 2',             //  22
  'DynIII Comp',             //  23
  'DynIII Comp 2',           //  24
  'Bass EQ',                 //  25
  'Bass EQ 2',               //  26
  'Graphic EQ',              //  27
  'Graphic EQ 2',            //  28
  'Graphic Bass EQ',         //  29
  'Graphic Bass EQ 2',       //  30
  'Ten Freq EQ',             //  31
  'Ten Freq EQ 2',           //  32
  'Para EQ',                 //  33
  'Para EQ 2',               //  34
  'AIR Reverb',              //  35
  'AIR Reverb 2',            //  36
  'Eleven Reverb',           //  37
  'Eleven Reverb 2',         //  38
  'Spring Reverb',           //  39
  'Spring Reverb 2',         //  40
  'Flora Verb',              //  41
  'Flora Verb 2',            //  42
  'AIR Delay',               //  43
  'AIR Delay 2',             //  44
  'Tape Echo',               //  45
  'Tape Echo 2',             //  46
  'BBD Delay',               //  47
  'BBD Delay 2',             //  48
  'Reverse Delay',           //  49
  'Reverse Delay 2',         //  50
  'Volume',                  //  51
  'Volume 2',                //  52
  'Noise Filter',            //  53
  'Noise Filter 2',          //  54
  'Gate',                    //  55
  'Gate 2',                  //  56
  'Stereo Doubler',          //  57
  'Stereo Doubler 2',        //  58
  'Green JRC-OD',            //  59
  'Green JRC-OD 2',          //  60
  'White Boost',             //  61
  'White Boost 2',           //  62
  'Jimmy OD',                //  63
  'Jimmy OD 2',              //  64
  'Palace OD',               //  65
  'Palace OD 2',             //  66
  'Tri Fuzz',                //  67
  'Tri Fuzz 2',              //  68
  'B Dist 7000',             //  69
  'B Dist 7000 2',           //  70
  'Glorious Drive',          //  71
  'Glorious Drive 2',        //  72
  'B2 Drive',                //  73
  'B2 Drive 2',              //  74
  'D250 Drive',              //  75
  'D250 Drive 2',            //  76
  'Round Fuzz',              //  77
  'Round Fuzz 2',            //  78
  'K Drive',                 //  79
  'K Drive 2',               //  80
  'Black Op',                //  81
  'Black Op 2',              //  82
  'Oct Fuzz',                //  83
  'Oct Fuzz 2',              //  84
  'Anxiety OD',              //  85
  'Anxiety OD 2',            //  86
  'Anxiety OD V2',           //  87
  'Anxiety OD V2 2',         //  88
  'D1 Dist',                 //  89
  'D1 Dist 2',               //  90
  'S1 Drive',                //  91
  'S1 Drive 2',              //  92
  'MX Dist',                 //  93
  'MX Dist 2',               //  94
  'Acoust Sim',              //  95
  'Acoust Sim 2',            //  96
  'DC Distort',              //  97
  'DC Distort 2',            //  98
  '8-Bit Crush',             //  99
  '8-Bit Crush 2',           // 100
  'Acoustic Pre',            // 101
  'Acoustic Pre 2',          // 102
  'AIR Filter',              // 103
  'AIR Filter 2',            // 104
  'Chorus',                  // 105
  'Chorus 2',                // 106
  'Multi Chorus',            // 107
  'Multi Chorus 2',          // 108
  'Dim Chorus',              // 109
  'Dim Chorus 2',            // 110
  'Flanger',                 // 111
  'Flanger 2',               // 112
  'AIR Flanger',             // 113
  'AIR Flanger 2',           // 114
  'Vibe Phaser',             // 115
  'Vibe Phaser 2',           // 116
  'Orange Phaser',           // 117
  'Orange Phaser 2',         // 118
  'Tron Phaser',             // 119
  'Tron Phaser 2',           // 120
  'Stone Phaser',            // 121
  'Stone Phaser 2',          // 122
  'Vibrato',                 // 123
  'Vibrato 2',               // 124
  'Rotary',                  // 125
  'Rotary 2',                // 126
  'Tremolo',                 // 127
  'Tremolo 2',               // 128
  'AIR Vibrato',             // 129
  'AIR Vibrato 2',           // 130
  'Time Warp',               // 131
  'Time Warp 2',             // 132
  'Dyn Delay',               // 133
  'Dyn Delay 2',             // 134
  'Spring Guru',             // 135
  'Spring Guru 2',           // 136
  'Shine Wah',               // 137
  'Shine Wah 2',             // 138
  'Black Wah',               // 139
  'Black Wah 2',             // 140
  'More Wah',                // 141
  'More Wah 2',              // 142
  'White Bass Wah',          // 143
  'White Bass Wah 2',        // 144
  'Wham',                    // 145
  'Wham 2',                  // 146
  'Harm',                    // 147
  'Harm 2',                  // 148
  'Panner',                  // 149
  'Panner 2',                // 150
  'Octaves',                 // 151
  'Octaves 2',               // 152
  'Octaves Up',              // 153
  'Octaves Up 2',            // 154
  'Tron Filter',             // 155
  'Tron Filter 2',           // 156
  'Smart Harm',              // 157
  'Smart Harm 2',            // 158
  'Env Filter',              // 159
  'Env Filter 2',            // 160
  'Reso Delay',              // 161
  'Reso Delay 2',            // 162
  'Auto Swell',              // 163
  'Auto Swell 2',            // 164
  'Ring Mod',                // 165
  'Ring Mod 2',              // 166
  'Shimmer',                 // 167
  'Shimmer 2',               // 168
  'Chord Wham',              // 169
  'Chord Wham 2',            // 170
  'Drop Tune',               // 171
  'Drop Tune 2',             // 172
  'Up Tune',                 // 173
  'Up Tune 2',               // 174
  'Feedback',                // 175
  'Feedback 2',              // 176
  'Pitch Delay',             // 177
  'Pitch Delay 2',           // 178
  'Detune',                  // 179
  'Detune 2',                // 180
  '12 String',               // 181
  '12 String 2',             // 182
  'Sustain',                 // 183
  'Sustain 2',               // 184
  'Hold',                    // 185
  'Hold 2',                  // 186
  'Ambi Verb',               // 187
  'Ambi Verb 2',             // 188
  'Party Verb',              // 189
  'Party Verb 2',            // 190
  'Kill Seq',                // 191
  'Kill Seq 2',              // 192
  'Splicer',                 // 193
  'Splicer 2',               // 194
  'Multi Delay',             // 195
  'Multi Delay 2',           // 196
  'Grain Delay',             // 197
  'Grain Delay 2',           // 198
  'Pressor',                 // 199
  'Pressor 2',               // 200
  'Slammer',                 // 201
  'Slammer 2',               // 202
  'Budda Comp',              // 203
  'Budda Comp 2',            // 204
  'Slab O Meat',             // 205
  'Slab O Meat 2',           // 206
  'Black Death',             // 207
  'Black Death 2',           // 208
  'Grinder Bass OD',         // 209
  'Grinder Bass OD 2',       // 210
  'Budda OM OD',             // 211
  'Budda OM OD 2',           // 212
  'Greener',                 // 213
  'Greener 2',               // 214
  'Greener Lite',            // 215
  'Greener Lite 2',          // 216
  "Sher'ff",                 // 217
  "Sher'ff 2",               // 218
  'Promise EQ',              // 219
  'Promise EQ 2',            // 220
  'G EQ',                    // 221
  'G EQ 2',                  // 222
  'Treble Booster',          // 223
  'Treble Booster 2',        // 224
  'Analog Flanger',          // 225
  'Analog Flanger 2',        // 226
  'Digital Flanger',         // 227
  'Digital Flanger 2',       // 228
  'Square-Phase',            // 229
  'Square-Phase 2',          // 230
  'Again Delay',             // 231
  'Again Delay 2',           // 232
  'Bud Wah',                 // 233
  'Bud Wah 2',               // 234
  'Budda Karma Chorus',      // 235
  'Budda Karma Chorus 2',    // 236
  'Budda Samsara Delay',     // 237
  'Budda Samsara Delay 2',   // 238
  'Budda ZenMan',            // 239
  'Budda ZenMan 2',          // 240
  'C2 Bass Chorus',          // 241
  'C2 Bass Chorus 2',        // 242
  'Tube Tremolo',            // 243
  'Tube Tremolo 2',          // 244
  'C2 Chorus',               // 245
  'C2 Chorus 2',             // 246
  'M104 Analog Delay',       // 247
  'M104 Analog Delay 2',     // 248
  'Auto Q 8 Band EQ',        // 249
  'Auto Q 8 Band EQ 2',      // 250
  'Kaften Gate',             // 251
  'Kaften Gate 2',           // 252
  'C-Verb',                  // 253
  'C-Verb 2',                // 254
  'Side Comp',               // 255
  'Side Comp 2',             // 256
  'Hybrid',                  // 257
  'Hybrid 2',                // 258
  'DB-33',                   // 259
  'DB-33 2',                 // 260
  'Electric',                // 261
  'Electric 2',              // 262
  'Vocal Harmony',           // 263
  'Vocal Harmony 2',         // 264
  'Auto-Tune',               // 265
  'Auto-Tune 2',             // 266
  'Vocal Doubler',           // 267
  'Vocal Doubler 2',         // 268
  'Vocal Stutter',           // 269
  'Vocal Stutter 2',         // 270
  'Vocal Distortion',        // 271
  'Vocal Distortion 2',      // 272
  'Vocoder',                 // 273
  'Vocoder 2',               // 274
  'De-Esser',                // 275
  'De-Esser 2',              // 276
  'FX-Loop',                 // 277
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

// Device file browser (FileAccess.ls) file-type codes, from the web UI bundle.
const FILE_TYPE_FOLDER = 0;
const FILE_TYPE_NAM = 9;
const NAM_ROOT = 'Neural Amp Modeler';
const TONE3000_FOLDER = 'Tone 3000';

/**
 * Make a name safe as a device file name (same rule as the web UI: strip <>:"/\|?*,
 * cap at 200 chars). The device appends ".nam" itself, so strip a trailing one.
 */
export function sanitizeNamFileName(name: string): string {
  const cleaned = name.replace(/\.nam$/i, '').replace(/[<>:"/\\|?*]/g, '').trim().slice(0, 200);
  if (!cleaned) throw new Error(`"${name}" is not a usable model file name.`);
  return cleaned;
}

// ─── HeadrushCoreClient ───────────────────────────────────────────────────────

export class HeadrushCoreClient {
  private readonly address: string;
  private readonly baseUrl: string;
  private ws: MinimalWebSocket | null = null;
  private moduleTypes: string[] | null = null;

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

    const { chainValue, slots } = await this.readChain();
    const blocks = await this.readBlocks(slots, { backfillOn: true });
    const sections = await this.readSections();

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
      rig: sections.rig,
      input: sections.input,
      inputVocal: sections.inputVocal,
      output: sections.output,
      outputVocal: sections.outputVocal,
      mix: sections.mix,
      footswitch: filterFootswitch(sections.footswitch),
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

    // Module-type numbers are firmware-specific, so resolve each slot by block name
    // against the device's own table rather than trusting the stored number.
    const slotsToSet = await this.resolveSlots(rig.chain.slots);

    // 1. Create a new blank rig
    await this.methodCall<boolean>('Evil/API/Rigs', 'makeNewRig', [-1]);
    await sleep(200);

    // 2. Set chain slot types (block type for each occupied slot).
    // Despite chain properties being named ModuleType1–ModuleType14 (1-indexed), the
    // setModuleTypeInternal method takes a 0-indexed slot argument. Passing slot N places
    // the block in chain position N+1. Confirmed via live round-trip testing: passing slot
    // numbers directly (without -1) caused all blocks to appear one slot higher than expected.
    for (const slot of slotsToSet) {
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
        await this.putBlockParams(urlName, params);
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
    return (await this.readChain()).slots;
  }

  /** Apply a vault RigDefinition diff to the rig currently on the device and save in place. */
  async updateRig(id: string, vaultDef: RigDefinition): Promise<void> {
    await this.ensureWebSocket();

    // 1. Load the rig and wait for device to settle
    await this.loadRig(id);
    await sleep(300);

    // 2. Read the device's current state
    const { chainValue, slots: deviceSlots } = await this.readChain();
    const deviceBlocks = await this.readBlocks(deviceSlots, { backfillOn: false });
    const sections = await this.readSections();
    const vaultSlots = await this.resolveSlots(vaultDef.chain.slots);

    const failures: string[] = [];

    // 4a. Chain slots: if layout differs, re-run full setModuleTypeInternal for all vault slots
    const deviceSlotKey = deviceSlots.map((s) => `${s.slot}:${s.moduleType}`).join(',');
    const vaultSlotKey = vaultSlots.map((s) => `${s.slot}:${s.moduleType}`).join(',');
    if (deviceSlotKey !== vaultSlotKey) {
      process.stderr.write('chain: applying slot changes...\n');
      for (const slot of vaultSlots) {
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
          await this.putBlockParams(urlName, blockChanges);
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
        deviceData: sections.rig,
        urlPath: 'object-properties/Evil/Engine/Patch/Rig',
      },
      {
        name: 'input',
        vaultData: vaultDef.input,
        deviceData: sections.input,
        urlPath: 'object-properties/Evil/Engine/Patch/Input',
      },
      {
        name: 'inputVocal',
        vaultData: vaultDef.inputVocal,
        deviceData: sections.inputVocal,
        urlPath: 'object-properties/Evil/Engine/Patch/Input_Vocal',
      },
      {
        name: 'output',
        vaultData: vaultDef.output,
        deviceData: sections.output,
        urlPath: 'object-properties/Evil/Engine/Patch/Output',
      },
      {
        name: 'outputVocal',
        vaultData: vaultDef.outputVocal,
        deviceData: sections.outputVocal,
        urlPath: 'object-properties/Evil/Engine/Patch/Output_Vocal',
      },
      {
        name: 'mix',
        vaultData: vaultDef.mix,
        deviceData: sections.mix,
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
    const deviceFs = filterFootswitch(sections.footswitch);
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

  /**
   * The device's module-type table (index = module type integer), from /Evil/API/Blocks.
   * Fetched once per client. Numbering changes between firmware versions, so always use
   * this — not MODULE_TYPE_NAMES — when reading or writing chain slots on a live device.
   */
  async getModuleTypes(): Promise<ReadonlyArray<string>> {
    if (this.moduleTypes) return this.moduleTypes;
    const resp = await this.request<SubtreeResp>('GET', 'subtree/Evil/API/Blocks');
    const types = resp['/Evil/API/Blocks']?.value?.ModuleTypes;
    if (!Array.isArray(types) || types.length === 0) {
      throw new Error('Device did not return a ModuleTypes table from /Evil/API/Blocks.');
    }
    this.moduleTypes = types.map(String);
    return this.moduleTypes;
  }

  // ── Files & NAM models ──────────────────────────────────────────────────────

  /** List file or folder names in a device directory (FileAccess.ls). fileType 0 = folders. */
  async listFiles(dir: string, fileType: number): Promise<string[]> {
    await this.ensureWebSocket();
    const result = await this.methodCall<unknown>('Evil/API/FileAccess', 'ls', [dir, fileType]);
    return Array.isArray(result) ? result.map(String) : [];
  }

  /**
   * NAM model files on the device, as LoadedClone-ready paths
   * (e.g. "Neural Amp Modeler/Tone 3000/Deluxe Reverb.nam").
   */
  async listNamModels(): Promise<string[]> {
    const folders = await this.listFiles(NAM_ROOT, FILE_TYPE_FOLDER);
    const out: string[] = [];
    for (const folder of folders) {
      const dir = `${NAM_ROOT}/${folder}`;
      for (const file of await this.listFiles(dir, FILE_TYPE_NAM)) out.push(`${dir}/${file}`);
    }
    return out;
  }

  /** Whether the device is signed in to Tone 3000 (needed for search and download). */
  async tone3000LoggedIn(): Promise<boolean> {
    const resp = await this.request<SubtreeResp>('GET', 'subtree/Evil/API/Tone3000');
    return (resp['/Evil/API/Tone3000']?.value?.isLoggedIn as boolean) ?? false;
  }

  /** Search Tone 3000 through the device's built-in client. */
  async searchTones(
    query: string,
    opts: { gear?: ToneGear[]; page?: number; pageSize?: number } = {},
  ): Promise<{ total: number; tones: Tone3000Tone[] }> {
    const result = await this.tone3000<{ total: number; tones: Tone3000Tone[] }>('searchTones', [
      JSON.stringify({
        query,
        page: opts.page ?? 1,
        pageSize: opts.pageSize ?? 25,
        filters: { gear: opts.gear ?? [], sizes: [] },
      }),
    ]);
    return { total: result?.total ?? 0, tones: result?.tones ?? [] };
  }

  /** List the downloadable .nam models in a Tone 3000 tone (A2 first, then legacy A1). */
  async fetchToneModels(toneId: number): Promise<Tone3000Model[]> {
    const [a2, a1] = await Promise.all(
      [2, 1].map((architecture) =>
        this.tone3000<Omit<Tone3000Model, 'architecture'>[]>('fetchModels', [
          JSON.stringify({ toneId, architecture }),
        ])),
    );
    return [
      ...(a2 ?? []).map((m) => ({ ...m, architecture: 'A2' as const })),
      ...(a1 ?? []).map((m) => ({ ...m, architecture: 'A1' as const })),
    ];
  }

  /**
   * Download a Tone 3000 model onto the device as "Neural Amp Modeler/Tone 3000/<name>.nam".
   * The device downloads asynchronously; this polls until the file appears.
   * Returns the LoadedClone-ready path.
   */
  async downloadNamModel(model: { id: number; url: string }, name: string, timeoutMs = 60000): Promise<string> {
    const fileName = sanitizeNamFileName(name);
    const devicePath = `${NAM_ROOT}/${TONE3000_FOLDER}/${fileName}.nam`;
    await this.tone3000<unknown>('downloadModelToDevice', [model.id, model.url, fileName], false);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if ((await this.listNamModels()).includes(devicePath)) return devicePath;
      await sleep(1000);
    }
    throw new Error(`Timed out waiting for "${devicePath}" to appear on the device.`);
  }

  /** Close the WebSocket connection. */
  close(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────────────

  /**
   * Call a /Evil/API/Tone3000 method. Results come back as a JSON string wrapping
   * { success, result?, errorMessage? }; throw on success=false.
   */
  private async tone3000<T>(method: string, args: unknown[], expectResult = true): Promise<T> {
    await this.ensureWebSocket();
    const raw = await this.methodCall<string>('Evil/API/Tone3000', method, args);
    const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as
      { success?: boolean; result?: T; errorMessage?: string } | undefined;
    if (!parsed?.success) {
      throw new Error(`Tone 3000 ${method} failed: ${parsed?.errorMessage || 'unknown error'}`);
    }
    return (expectResult ? parsed.result : undefined) as T;
  }

  /**
   * PUT a block's params. File references (LoadedClone, IR) go first in their own request:
   * loading a file resets some of the block's other params (observed on NAM: OutputMode
   * reverted to Raw when sent together with LoadedClone), so those are applied after.
   */
  private async putBlockParams(urlName: string, params: Record<string, unknown>): Promise<void> {
    const { files, rest } = splitFileParams(params);
    const path = `object-properties/Evil/Engine/Patch/${urlName}`;
    if (Object.keys(files).length > 0) {
      await this.request('PUT', path, files);
      if (Object.keys(rest).length > 0) await sleep(300);
    }
    if (Object.keys(rest).length > 0) await this.request('PUT', path, rest);
  }

  /** Read Patch/Chain and decode occupied slots using the device's module-type table. */
  private async readChain(): Promise<{ chainValue: Record<string, unknown>; slots: ChainSlot[] }> {
    const [moduleTypes, chainResp] = await Promise.all([
      this.getModuleTypes(),
      this.request<SubtreeResp>('GET', 'subtree/Evil/Engine/Patch/Chain'),
    ]);
    const chainValue = chainResp['/Evil/Engine/Patch/Chain']?.value ?? {};
    return { chainValue, slots: parseChainSlots(chainValue, moduleTypes) };
  }

  /**
   * Fetch per-block properties for each occupied slot.
   * Computed/read-only properties (e.g. Curve on Para EQ — a 400-point frequency-response
   * array the device generates for UI display) are excluded: they are not settable via the
   * API and change whenever the device recomputes them, causing false round-trip diffs.
   * With backfillOn, slot.on is set from the block's own On property (On{N} does not exist
   * on the Chain object).
   */
  private async readBlocks(
    slots: ChainSlot[],
    opts: { backfillOn: boolean },
  ): Promise<Record<string, Record<string, unknown>>> {
    const blocks: Record<string, Record<string, unknown>> = {};
    for (const slot of slots) {
      const urlName = blockName2Url(slot.blockName);
      try {
        const blockResp = await this.request<SubtreeResp>(
          'GET', `subtree/Evil/Engine/Patch/${urlName}`,
        );
        const blockValue = blockResp[`/Evil/Engine/Patch/${urlName}`]?.value ?? {};
        const filtered: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(blockValue)) {
          if (!COMPUTED_BLOCK_PROPS.has(k)) filtered[k] = v;
        }
        blocks[slot.blockName] = filtered;
        if (opts.backfillOn) slot.on = (blockValue.On as boolean) ?? true;
      } catch (err) {
        process.stderr.write(`Warning: could not read block "${slot.blockName}": ${err}\n`);
        blocks[slot.blockName] = {};
      }
    }
    return blocks;
  }

  /** Fetch the flat rig-level sections (Rig, Input, Output, Mix, FootSwitch…) in parallel. */
  private async readSections(): Promise<Record<
    'rig' | 'input' | 'inputVocal' | 'output' | 'outputVocal' | 'mix' | 'footswitch',
    Record<string, unknown>
  >> {
    const paths = {
      rig: 'Evil/Engine/Patch/Rig',
      input: 'Evil/Engine/Patch/Input',
      inputVocal: 'Evil/Engine/Patch/Input_Vocal',
      output: 'Evil/Engine/Patch/Output',
      outputVocal: 'Evil/Engine/Patch/Output_Vocal',
      mix: 'Evil/Engine/Patch/Mix',
      footswitch: 'Evil/Engine/FootSwitch',
    } as const;
    const entries = await Promise.all(
      Object.entries(paths).map(async ([key, p]) => {
        const resp = await this.request<SubtreeResp>('GET', `subtree/${p}`);
        return [key, resp[`/${p}`]?.value ?? {}] as const;
      }),
    );
    return Object.fromEntries(entries) as Record<keyof typeof paths, Record<string, unknown>>;
  }

  /** Resolve slot module types by block name against the device table; throws on unknown names. */
  private async resolveSlots(slots: ChainSlot[]): Promise<ChainSlot[]> {
    const { slots: resolved, warnings, errors } = resolveSlotModuleTypes(
      slots, await this.getModuleTypes(),
    );
    for (const w of warnings) process.stderr.write(`Warning: ${w}\n`);
    if (errors.length > 0) {
      for (const e of errors) process.stderr.write(`Error: ${e}\n`);
      throw new Error('Rig contains blocks this device does not support');
    }
    return resolved;
  }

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
        `Block names must have a schema in docs/headrush/headrush-block-schemas.json ` +
        `(import new firmware blocks with scripts/import-device-schemas.py).`,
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

/** Block params that reference a file on the device (clone/NAM model, IR). */
const FILE_PARAM_RE = /^(LoadedClone|IR)2?$/;

/** Split block params into file references and everything else (see putBlockParams). */
export function splitFileParams(params: Record<string, unknown>): {
  files: Record<string, unknown>;
  rest: Record<string, unknown>;
} {
  const files: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) (FILE_PARAM_RE.test(k) ? files : rest)[k] = v;
  return { files, rest };
}

/** Decode occupied chain slots (1–14) from a Patch/Chain value object. */
export function parseChainSlots(
  chainValue: Record<string, unknown>,
  moduleTypes: ReadonlyArray<string>,
): ChainSlot[] {
  const slots: ChainSlot[] = [];
  for (let n = 1; n <= 14; n++) {
    const moduleType = chainValue[`ModuleType${n}`] as number | undefined;
    if (moduleType && moduleType !== 0) {
      slots.push({
        slot: n,
        moduleType,
        blockName: moduleTypes[moduleType] ?? `Unknown(${moduleType})`,
        effectType: (chainValue[`EffectType${n}`] as number) ?? 0,
        on: (chainValue[`On${n}`] as boolean) ?? true,
      });
    }
  }
  return slots;
}

/**
 * Re-derive each slot's moduleType from its blockName using the given module-type table.
 * blockName is the source of truth: stored numbers go stale when firmware renumbers blocks.
 * A mismatch is a warning (the number is corrected); an unknown block name is an error.
 */
export function resolveSlotModuleTypes(
  slots: ChainSlot[],
  moduleTypes: ReadonlyArray<string>,
): { slots: ChainSlot[]; warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];
  const resolved = slots.map((slot) => {
    const idx = moduleTypes.indexOf(slot.blockName);
    if (idx <= 0) {
      errors.push(`slot ${slot.slot}: block "${slot.blockName}" is not in the device's module-type table.`);
      return slot;
    }
    if (idx !== slot.moduleType) {
      const was = moduleTypes[slot.moduleType] ?? 'out of range';
      warnings.push(
        `slot ${slot.slot}: moduleType ${slot.moduleType} is "${was}" on this firmware; ` +
        `using ${idx} for "${slot.blockName}".`,
      );
    }
    return { ...slot, moduleType: idx };
  });
  return { slots: resolved, warnings, errors };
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

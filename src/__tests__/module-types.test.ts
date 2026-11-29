import { describe, it, expect } from 'vitest';
import {
  MODULE_TYPE_NAMES,
  parseChainSlots,
  resolveSlotModuleTypes,
  sanitizeNamFileName,
  splitFileParams,
} from '../lib/headrush.js';
import type { ChainSlot } from '../lib/headrush.js';

const slot = (n: number, moduleType: number, blockName: string): ChainSlot =>
  ({ slot: n, moduleType, blockName, effectType: 0, on: true });

describe('MODULE_TYPE_NAMES snapshot (firmware 5.2.0)', () => {
  it('has the 5.x insertions at their device positions', () => {
    expect(MODULE_TYPE_NAMES).toHaveLength(278);
    expect(MODULE_TYPE_NAMES[0]).toBe('Empty Slot');
    expect(MODULE_TYPE_NAMES[19]).toBe('Neural Amp Modeler');
    expect(MODULE_TYPE_NAMES[20]).toBe('Neural Amp Modeler 2');
    expect(MODULE_TYPE_NAMES[29]).toBe('Graphic Bass EQ');
    expect(MODULE_TYPE_NAMES[41]).toBe('Flora Verb');
    expect(MODULE_TYPE_NAMES[277]).toBe('FX-Loop');
  });

  it('has no duplicate names', () => {
    expect(new Set(MODULE_TYPE_NAMES).size).toBe(MODULE_TYPE_NAMES.length);
  });
});

describe('parseChainSlots', () => {
  it('decodes occupied slots with the supplied table and skips empties', () => {
    // Garcia Trio Wolf, slots 11–12 (NAM → IR) plus an empty slot 10
    const chain = { ModuleType10: 0, ModuleType11: 19, EffectType11: 2, ModuleType12: 11 };
    const slots = parseChainSlots(chain, MODULE_TYPE_NAMES);
    expect(slots.map((s) => [s.slot, s.blockName, s.effectType])).toEqual([
      [11, 'Neural Amp Modeler', 2],
      [12, 'IR (1024)', 0],
    ]);
  });

  it('names out-of-range types instead of throwing', () => {
    expect(parseChainSlots({ ModuleType1: 999 }, MODULE_TYPE_NAMES)[0].blockName).toBe('Unknown(999)');
  });
});

describe('resolveSlotModuleTypes', () => {
  it('re-derives numbers from block names and warns when a stored number is stale', () => {
    // Pre-5.x vault rig: Gray Comp was 19, Chorus was 93
    const { slots, warnings, errors } = resolveSlotModuleTypes(
      [slot(1, 19, 'Gray Comp'), slot(2, 1, 'Amp'), slot(3, 93, 'Chorus')],
      MODULE_TYPE_NAMES,
    );
    expect(errors).toEqual([]);
    expect(slots.map((s) => MODULE_TYPE_NAMES[s.moduleType])).toEqual(['Gray Comp', 'Amp', 'Chorus']);
    expect(slots[1].moduleType).toBe(1);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('"Neural Amp Modeler"');
  });

  it('errors on block names the device does not know', () => {
    const { errors } = resolveSlotModuleTypes([slot(1, 5, 'Klon Centaur')], MODULE_TYPE_NAMES);
    expect(errors).toHaveLength(1);
  });

  it('rejects Empty Slot as a block name', () => {
    const { errors } = resolveSlotModuleTypes([slot(1, 0, 'Empty Slot')], MODULE_TYPE_NAMES);
    expect(errors).toHaveLength(1);
  });

  it('does not mutate the input slots', () => {
    const input = [slot(1, 93, 'Chorus')];
    resolveSlotModuleTypes(input, MODULE_TYPE_NAMES);
    expect(input[0].moduleType).toBe(93);
  });
});

describe('splitFileParams', () => {
  it('separates clone/NAM model and IR file refs from other params', () => {
    const { files, rest } = splitFileParams({
      LoadedClone: 'Neural Amp Modeler/Tone 3000/x.nam', LoadedClone2: '', IR: 'a.wav', IR2: 'b.wav',
      IRName: 'a', OutputMode: 2, On: true,
    });
    expect(Object.keys(files).sort()).toEqual(['IR', 'IR2', 'LoadedClone', 'LoadedClone2']);
    expect(rest).toEqual({ IRName: 'a', OutputMode: 2, On: true });
  });
});

describe('sanitizeNamFileName', () => {
  it('strips characters the device rejects and a trailing .nam', () => {
    expect(sanitizeNamFileName('JCM800 2203: Crunch.nam')).toBe('JCM800 2203 Crunch');
    expect(sanitizeNamFileName('a/b\\c?*"<>|')).toBe('abc');
  });

  it('rejects names that sanitize to nothing', () => {
    expect(() => sanitizeNamFileName('???')).toThrow();
  });
});

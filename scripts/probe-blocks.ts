#!/usr/bin/env -S npx tsx
/**
 * scripts/probe-blocks.ts
 *
 * Probes Headrush Core block types by placing each in slot 1 of a temporary
 * rig, reading object-properties, and appending to docs/block-probe-log.json.
 *
 * Resumable: blocks already present in the log are skipped.
 * By default, " 2" secondary-chain variants are also skipped (assumed identical
 * to their primary). Pass --include-variants to probe them explicitly.
 *
 * Run:  npx tsx scripts/probe-blocks.ts
 */

import dns from 'dns';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs-extra';

import {
  HeadrushCoreClient,
  blockName2Url,
} from '../src/lib/headrush.js';
import { loadConfig } from '../src/lib/config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_PATH = path.join(__dirname, '../docs/block-probe-log.json');
const TODAY = new Date().toISOString().slice(0, 10);
const SETTLE_MS = 400;

const UNIVERSAL = new Set([
  'PostGain', 'PreGain', 'SltEQF', 'SltEQG', 'SltEQHP', 'SltEQLP',
  'SltEQOn', 'SltEQQ', 'SltMix', 'Colour', 'PresetName', 'On',
  'In-Bus', 'disabled', 'labels', 'order',
]);

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

async function resolveAddress(): Promise<string> {
  try {
    await dns.promises.lookup('headrushcore.local');
    return 'headrushcore.local';
  } catch {
    const config = await loadConfig();
    if (!config?.headrushIp) {
      throw new Error(
        'Headrush Core not found via mDNS and no headrushIp configured.',
      );
    }
    return config.headrushIp;
  }
}

async function getProps(
  address: string,
  blockName: string,
): Promise<Record<string, unknown>> {
  const url = `http://${address}/api/v1/object-properties/Evil/Engine/Patch/${blockName2Url(blockName)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<Record<string, unknown>>;
}

function buildEntry(props: Record<string, unknown>): Record<string, { type: string; label: string; values_seen: unknown[] }> {
  const order = (props['order'] as string[] | undefined) ?? [];
  const labels = (props['labels'] as string[] | undefined) ?? [];
  const labelMap = Object.fromEntries(order.map((p, i) => [p, labels[i] ?? '']));

  const entry: Record<string, { type: string; label: string; values_seen: unknown[] }> = {};
  for (const [param, val] of Object.entries(props)) {
    if (UNIVERSAL.has(param)) continue;
    const type =
      typeof val === 'boolean' ? 'boolean' :
      typeof val === 'string'  ? 'string'  :
      typeof val === 'number' && Number.isInteger(val) ? 'integer' : 'number';
    entry[param] = { type, label: labelMap[param] ?? '', values_seen: [val] };
  }
  return entry;
}

async function main() {
  const includeVariants = process.argv.includes('--include-variants');

  const log: Record<string, unknown> = await fs.readJson(LOG_PATH).catch(() => ({}));
  const alreadyProbed = new Set(Object.keys(log));

  const address = await resolveAddress();
  const client = new HeadrushCoreClient(address);

  // Remember the current rig so we can restore it at the end.
  const device = await client.discover();
  const originalRigName = device.loadedRig;
  let originalRigId: string | undefined;
  if (originalRigName) {
    const rigs = await client.listRigs();
    originalRigId = rigs.find(r => r.name === originalRigName)?.id;
  }

  console.log(`Device: ${address}  |  current rig: ${originalRigName ?? '(none)'}`);
  console.log(`Log has ${alreadyProbed.size} blocks. Starting probe...\n`);

  await client.makeNewRig();
  await sleep(300);

  let probed = 0;
  let skipped = 0;
  let errors = 0;

  // Use the device's own table — module-type numbers are firmware-specific.
  const moduleTypes = await client.getModuleTypes();
  for (let moduleType = 0; moduleType < moduleTypes.length; moduleType++) {
    const blockName = moduleTypes[moduleType];

    if (blockName === 'Empty Slot') { skipped++; continue; }

    // Skip " 2" secondary-chain variants unless explicitly requested.
    if (!includeVariants && blockName.endsWith(' 2')) {
      skipped++;
      continue;
    }

    if (alreadyProbed.has(blockName)) {
      skipped++;
      continue;
    }

    try {
      await client.setModuleType(0, moduleType);
      await sleep(SETTLE_MS);

      const props = await getProps(address, blockName);
      const entry = buildEntry(props);

      (log as Record<string, unknown>)[blockName] = entry;
      await fs.writeJson(LOG_PATH, log, { spaces: 2 });

      alreadyProbed.add(blockName);
      probed++;
      console.log(`  [${moduleType.toString().padStart(3)}] ${blockName} — ${Object.keys(entry).length} params`);
    } catch (err) {
      errors++;
      console.error(`  [${moduleType.toString().padStart(3)}] ${blockName} — ERROR: ${err}`);
    }
  }

  // Restore the original rig (this discards the unsaved scratch rig).
  if (originalRigId) {
    try {
      await client.loadRig(originalRigId);
      console.log(`\nRestored rig: ${originalRigName}`);
    } catch (err) {
      console.error(`\nCould not restore original rig: ${err}`);
    }
  }

  client.close();
  console.log(`\nDone. Probed: ${probed}  Skipped: ${skipped}  Errors: ${errors}`);
  console.log(`Log written to ${LOG_PATH}`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});

import readline from 'readline';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs-extra';
import matter from 'gray-matter';
import { loadConfig } from './config.js';
import { HeadrushCoreClient, ROUTING_NAMES, expandDefaults } from './headrush.js';
import type { RigDefinition, ChainSlot } from './headrush.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROBE_LOG_PATH = path.join(__dirname, '../../docs/headrush/block-probe-log.json');

// ─── Probe log ─────────────────────────────────────────────────────────────────

// Silently merge integer param values observed in a backed-up rig into the
// probe log. No-ops if the log doesn't exist. Called only from cmdRigBackup
// so values are always guaranteed to come from the device.
async function updateProbeLog(rigDef: RigDefinition): Promise<void> {
  type ProbeParam = { type: string; values_seen: unknown[] };
  type ProbeLog = Record<string, Record<string, ProbeParam>>;

  let log: ProbeLog;
  try {
    log = await fs.readJson(PROBE_LOG_PATH);
  } catch {
    return;
  }

  let changed = false;
  for (const [blockName, params] of Object.entries(rigDef.blocks)) {
    const logBlock = log[blockName];
    if (!logBlock) continue;
    for (const [param, val] of Object.entries(params)) {
      const logParam = logBlock[param];
      if (!logParam || logParam.type !== 'integer') continue;
      if (typeof val !== 'number' || !Number.isInteger(val)) continue;
      if (!logParam.values_seen.includes(val)) {
        logParam.values_seen.push(val);
        changed = true;
      }
    }
  }

  if (changed) {
    await fs.writeJson(PROBE_LOG_PATH, log, { spaces: 2 });
  }
}

// ─── Vault helpers ─────────────────────────────────────────────────────────────

async function saveRigToVault(
  vaultPath: string,
  rigDef: RigDefinition,
): Promise<{ notePath: string; jsonPath: string }> {
  const rigName = (rigDef.rig.PresetName as string | undefined) ?? 'Unknown Rig';
  const rigsDir = path.join(vaultPath, 'Rigs');
  await fs.ensureDir(rigsDir);

  const notePath = path.join(rigsDir, `${rigName}.md`);
  const jsonPath = path.join(rigsDir, `${rigName}.json`);
  const routingNum = rigDef.chain.routing ?? 0;
  const routingName = ROUTING_NAMES[routingNum] ?? String(routingNum);
  const today = new Date().toISOString().split('T')[0];
  const dataRelPath = `Rigs/${rigName}.json`;

  // Update or create the rig note (preserve existing body)
  let existingBody = '';
  if (await fs.pathExists(notePath)) {
    const raw = await fs.readFile(notePath, 'utf-8');
    const parsed = matter(raw);
    existingBody = parsed.content;
  }

  const frontmatter = {
    type: 'rig',
    name: rigName,
    device: 'Headrush Core',
    routing: routingName,
    backed_up: today,
    data: dataRelPath,
  };

  const noteContent = matter.stringify(existingBody, frontmatter);
  await fs.writeFile(notePath, noteContent);

  // Write the RigDefinition JSON (always overwrite)
  const rigDefForVault = { ...rigDef };
  delete rigDefForVault.setlist; // setlist is push-time only, not stored
  await fs.writeJSON(jsonPath, rigDefForVault, { spaces: 2 });

  return { notePath, jsonPath };
}

async function resolveRigByNameOrIndex(
  client: HeadrushCoreClient,
  nameOrIndex: string,
): Promise<{ id: string; name: string }> {
  const rigs = await client.listRigs();

  // Try numeric index first
  const idx = parseInt(nameOrIndex, 10);
  if (!isNaN(idx)) {
    const rig = rigs.find((r) => r.index === idx);
    if (rig) return { id: rig.id, name: rig.name };
  }

  // Try case-insensitive name match
  const lower = nameOrIndex.toLowerCase();
  const byName = rigs.find((r) => r.name.toLowerCase() === lower);
  if (byName) return { id: byName.id, name: byName.name };

  throw new Error(
    `Error: No rig named "${nameOrIndex}". Run 'rr rig list' to see available rigs.`,
  );
}

async function confirmPrompt(message: string): Promise<boolean> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`${message} `, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'y');
    });
  });
}

async function getClient(): Promise<HeadrushCoreClient> {
  try {
    return await HeadrushCoreClient.create();
  } catch (err) {
    // Rethrow with stderr message matching error handling spec
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${msg}\n`);
    process.exit(1);
  }
}

// ─── Commands ─────────────────────────────────────────────────────────────────

/** rr rig list — print numbered list of rigs. */
export async function cmdRigList(): Promise<void> {
  const client = await getClient();
  try {
    const rigs = await client.listRigs();
    if (rigs.length === 0) {
      process.stdout.write('No rigs found on device.\n');
      return;
    }
    for (const rig of rigs) {
      process.stdout.write(`${rig.index}. ${rig.name}\n`);
    }
  } finally {
    client.close();
  }
}

/** rr rig load <name|index> — switch active rig on device. */
export async function cmdRigLoad(nameOrIndex: string): Promise<void> {
  const client = await getClient();
  try {
    const resolved = await resolveRigByNameOrIndex(client, nameOrIndex).catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exit(1);
    });
    await client.loadRig(resolved.id);
    process.stdout.write(`Loaded: ${resolved.name}\n`);
  } finally {
    client.close();
  }
}

/** rr rig backup [name] — export rigs to vault. */
export async function cmdRigBackup(name?: string): Promise<void> {
  const config = await loadConfig();
  if (!config?.vaultPath) {
    process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
    process.exit(1);
  }

  const client = await getClient();
  try {
    const rigs = await client.listRigs();

    let targets = rigs;
    if (name) {
      const lower = name.toLowerCase();
      targets = rigs.filter((r) => r.name.toLowerCase() === lower);
      if (targets.length === 0) {
        process.stderr.write(
          `Error: No rig named "${name}". Run 'rr rig list' to see available rigs.\n`,
        );
        process.exit(1);
      }
    }

    for (const rig of targets) {
      try {
        process.stderr.write(`Exporting "${rig.name}"...\n`);
        const rigDef = await client.exportRig(rig.id);
        const { notePath } = await saveRigToVault(config.vaultPath, rigDef);
        void updateProbeLog(rigDef);
        const vaultRel = path.relative(config.vaultPath, notePath);
        process.stdout.write(`  ✓ ${rig.name} → ${vaultRel}\n`);
      } catch (err) {
        process.stderr.write(
          `  ✗ ${rig.name}: ${err instanceof Error ? err.message : err}\n`,
        );
      }
    }
  } finally {
    client.close();
  }
}

/** rr rig push <file> — validate and push a RigDefinition JSON to device. */
export async function cmdRigPush(filePath: string): Promise<void> {
  const config = await loadConfig();
  if (!config?.vaultPath) {
    process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
    process.exit(1);
  }

  const absPath = path.resolve(filePath);
  if (!(await fs.pathExists(absPath))) {
    process.stderr.write(`Error: File not found: ${absPath}\n`);
    process.exit(1);
  }

  let rigDef: RigDefinition;
  try {
    const parsed = (await fs.readJSON(absPath)) as Record<string, unknown>;
    // Detect partial definition by absence of the `footswitch` key.
    // If partial, fill structural defaults before validation and push.
    if (!('footswitch' in parsed)) {
      process.stderr.write('Partial rig detected (no footswitch key) — expanding defaults.\n');
      rigDef = expandDefaults(parsed as unknown as Parameters<typeof expandDefaults>[0]);
    } else {
      rigDef = parsed as unknown as RigDefinition;
    }
  } catch {
    process.stderr.write(`Error: Could not parse JSON from ${absPath}\n`);
    process.exit(1);
  }

  const client = await getClient();
  try {
    const { id } = await client.pushRig(rigDef);
    const { notePath } = await saveRigToVault(config.vaultPath, rigDef);
    const rigName = (rigDef.rig.PresetName as string | undefined) ?? 'Unknown Rig';
    const vaultRel = path.relative(config.vaultPath, notePath);
    process.stdout.write(`Pushed: ${rigName} → ${vaultRel} (id: ${id})\n`);
  } finally {
    client.close();
  }
}

/** rr rig delete <name|index> [--yes] — delete a rig from the device. */
export async function cmdRigDelete(nameOrIndex: string, yes: boolean): Promise<void> {
  const client = await getClient();
  try {
    const resolved = await resolveRigByNameOrIndex(client, nameOrIndex).catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exit(1);
    });

    if (!yes) {
      const ok = await confirmPrompt(
        `Delete "${resolved.name}" from device? This cannot be undone. [y/N]`,
      );
      if (!ok) {
        process.stderr.write('Aborted.\n');
        return;
      }
    }

    await client.deleteRig(resolved.id);
    process.stdout.write(`Deleted: ${resolved.name}\n`);
  } finally {
    client.close();
  }
}

/** rr rig update <name|index> — apply vault backup diff to the rig on device and save in place. */
export async function cmdRigUpdate(nameOrIndex: string): Promise<void> {
  const config = await loadConfig();
  if (!config?.vaultPath) {
    process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
    process.exit(1);
  }

  const client = await getClient();
  try {
    const resolved = await resolveRigByNameOrIndex(client, nameOrIndex).catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exit(1);
    });

    const jsonPath = path.join(config.vaultPath, 'Rigs', `${resolved.name}.json`);
    if (!(await fs.pathExists(jsonPath))) {
      process.stderr.write(
        `Error: No vault backup found for "${resolved.name}". Run 'rr rig backup ${resolved.name}' first.\n`,
      );
      process.exit(1);
    }

    let vaultDef: RigDefinition;
    try {
      vaultDef = (await fs.readJSON(jsonPath)) as RigDefinition;
    } catch {
      process.stderr.write(`Error: Could not parse vault JSON from ${jsonPath}\n`);
      process.exit(1);
    }

    try {
      await client.updateRig(resolved.id, vaultDef);
    } catch (err) {
      process.stderr.write(`Error: ${err instanceof Error ? err.message : err}\n`);
      process.exit(1);
    }

    // Re-export and overwrite vault backup
    const rigDef = await client.exportRig(resolved.id);
    await saveRigToVault(config.vaultPath, rigDef);

    process.stdout.write(`Updated: ${resolved.name}\n`);
  } finally {
    client.close();
  }
}

// ─── Footswitch helpers ───────────────────────────────────────────────────────

/**
 * Parse a switch address string (e.g. "a1", "B3") into an API slot number (1–10).
 * A bank: a1=slot 6, a2=7, ..., a5=10.
 * B bank: b1=slot 1, b2=2, ..., b5=5.
 * Returns null if the address is invalid.
 */
function parseSwitchAddress(addr: string): number | null {
  const match = /^([ab])([1-5])$/i.exec(addr.trim());
  if (!match) return null;
  const bank = match[1].toLowerCase();
  const pos = parseInt(match[2], 10);
  return bank === 'a' ? pos + 5 : pos;
}

/** Convert API slot number (1–10) back to switch address string ("a1"–"b5"). */
function switchAddrFromSlot(slot: number): string {
  return slot >= 6 ? `a${slot - 5}` : `b${slot}`;
}

/**
 * Return true if this block should be excluded from --auto footswitch assignment.
 * Excluded categories: Amp (effectType 2), Cab (effectType 3),
 * Clone (Amp Clone, Pedal Clone, SuperClone, Neural Amp Modeler — matched by name, since
 * module-type numbers shift between firmware versions).
 */
const CLONE_BLOCK_RE = /^(Amp Clone|Pedal Clone|SuperClone|Neural Amp Modeler)( 2)?$/;
function isExcludedFromAuto(slot: ChainSlot): boolean {
  return slot.effectType === 2 || slot.effectType === 3 || CLONE_BLOCK_RE.test(slot.blockName);
}

/** Return the block name assigned to a footswitch slot, or null if unassigned. */
function getAssignedModule(fs: Record<string, unknown>, slot: number): string | null {
  const module = fs[`Module${slot}`];
  return (typeof module === 'string' && module !== 'Unassigned' && module !== '')
    ? module
    : null;
}

/**
 * Resolve target rig by name/index, or fall back to the active rig on the device.
 * If nameOrIndex is provided: resolve by name/index and load.
 * If omitted: return the currently active rig without reloading.
 */
async function resolveRigOrActive(
  client: HeadrushCoreClient,
  nameOrIndex?: string,
): Promise<{ id: string; name: string }> {
  if (nameOrIndex) {
    const resolved = await resolveRigByNameOrIndex(client, nameOrIndex).catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exit(1);
    });
    await client.loadRig(resolved.id);
    return resolved;
  }
  const active = await client.getActiveRig();
  if (!active) {
    process.stderr.write('Error: No rig is currently active on the device.\n');
    process.exit(1);
  }
  return active;
}

// Fixed priority order for --auto: a1, a2, a3, b1, b2, b3, a4, a5, b4, b5
const AUTO_PRIORITY_SLOTS = [6, 7, 8, 1, 2, 3, 9, 10, 4, 5];

// ─── Footswitch commands ──────────────────────────────────────────────────────

/** rr rig footswitch show [--rig <name|index>] */
export async function cmdRigFootswitchShow(opts: { rig?: string }): Promise<void> {
  const client = await getClient();
  try {
    const resolved = await resolveRigOrActive(client, opts.rig);
    const [fs, slots] = await Promise.all([
      client.readFootswitch(),
      client.readChainSlots(),
    ]);

    // Build set of assigned block names (case-sensitive, as stored on device)
    const assignedBlocks = new Set<string>();
    for (let n = 1; n <= 10; n++) {
      const mod = getAssignedModule(fs, n);
      if (mod) assignedBlocks.add(mod);
    }

    // Print switch table: a1..a5, b1..b5
    const switchOrder = [
      { addr: 'a1', slot: 6 }, { addr: 'a2', slot: 7 }, { addr: 'a3', slot: 8 },
      { addr: 'a4', slot: 9 }, { addr: 'a5', slot: 10 },
      { addr: 'b1', slot: 1 }, { addr: 'b2', slot: 2 }, { addr: 'b3', slot: 3 },
      { addr: 'b4', slot: 4 }, { addr: 'b5', slot: 5 },
    ];

    const modeLabel: Record<number, string> = { 0: 'toggle', 1: 'hold', 2: 'scene' };

    for (const { addr, slot } of switchOrder) {
      const mod = getAssignedModule(fs, slot);
      if (mod) {
        const mode = (fs[`ModeNew${slot}`] as number) ?? 0;
        const label = modeLabel[mode] ?? 'toggle';
        process.stdout.write(`${addr.padEnd(3)} ${mod.padEnd(14)} [${label}]\n`);
      } else {
        process.stdout.write(`${addr.padEnd(3)} —\n`);
      }
    }

    // Print unassigned blocks
    const unassigned = slots
      .filter((s) => !assignedBlocks.has(s.blockName))
      .map((s) => s.blockName);
    process.stdout.write(`\nUnassigned blocks: ${unassigned.length > 0 ? unassigned.join(', ') : '(none)'}\n`);

    void resolved; // used above for side effect (loadRig)
  } finally {
    client.close();
  }
}

/** rr rig footswitch assign <switch> <block> [--rig] [--label] [--yes] */
export async function cmdRigFootswitchAssign(
  switchAddr: string,
  blockArg: string,
  opts: { rig?: string; label?: string; yes?: boolean },
): Promise<void> {
  const config = await loadConfig();
  if (!config?.vaultPath) {
    process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
    process.exit(1);
  }

  const slot = parseSwitchAddress(switchAddr);
  if (slot === null) {
    process.stderr.write(`Error: Invalid switch address "${switchAddr}". Use a1–a5 or b1–b5.\n`);
    process.exit(1);
  }

  const client = await getClient();
  try {
    const resolved = await resolveRigOrActive(client, opts.rig);

    // Find the block in the rig's chain (case-insensitive)
    const chainSlots = await client.readChainSlots();
    const lower = blockArg.toLowerCase();
    const matched = chainSlots.find((s) => s.blockName.toLowerCase() === lower);
    if (!matched) {
      process.stderr.write(`Error: No block named "${blockArg}" in rig "${resolved.name}".\n`);
      process.exit(1);
    }
    const blockName = matched.blockName;

    // Check if switch is already occupied
    const fsState = await client.readFootswitch();
    const existing = getAssignedModule(fsState, slot);
    if (existing && !opts.yes) {
      const ok = await confirmPrompt(
        `Switch ${switchAddr} is already assigned to "${existing}". Overwrite? [y/N]`,
      );
      if (!ok) {
        process.stderr.write('Aborted.\n');
        return;
      }
    }

    const label = opts.label ?? blockName;

    // Step 1: set mode to Toggle (0)
    await client.putFootswitchProperties({ [`ModeNew${slot}`]: 0 });
    // Step 2: assign block, operation, label
    await client.putFootswitchProperties({
      [`Module${slot}`]: blockName,
      [`Operation${slot}`]: 'On',
      [`UserFootSwitchText${slot}`]: label,
    });

    // Persist and update vault
    await client.saveRig();
    const rigDef = await client.exportRig(resolved.id);
    await saveRigToVault(config.vaultPath, rigDef);

    process.stderr.write(`Assigned ${switchAddr} → ${blockName} (${resolved.name})\n`);
  } finally {
    client.close();
  }
}

/** rr rig footswitch assign --auto [--force] [--rig] [--yes] */
export async function cmdRigFootswitchAssignAuto(opts: {
  rig?: string;
  force?: boolean;
  yes?: boolean;
}): Promise<void> {
  const config = await loadConfig();
  if (!config?.vaultPath) {
    process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
    process.exit(1);
  }

  const client = await getClient();
  try {
    const resolved = await resolveRigOrActive(client, opts.rig);

    const [chainSlots, fsState] = await Promise.all([
      client.readChainSlots(),
      client.readFootswitch(),
    ]);

    // If --force, prompt and clear all existing assignments
    if (opts.force) {
      if (!opts.yes) {
        const ok = await confirmPrompt(
          `Clear all footswitch assignments on "${resolved.name}" and reassign? [y/N]`,
        );
        if (!ok) {
          process.stderr.write('Aborted.\n');
          return;
        }
      }
      // Clear all 10 switches
      const clearStep1: Record<string, unknown> = {};
      const clearStep2: Record<string, unknown> = {};
      for (let n = 1; n <= 10; n++) {
        clearStep1[`ModeNew${n}`] = 0;
        clearStep2[`Module${n}`] = 'Unassigned';
        clearStep2[`UserFootSwitchText${n}`] = '';
      }
      await client.putFootswitchProperties(clearStep1);
      await client.putFootswitchProperties(clearStep2);
      // Reset local state
      for (let n = 1; n <= 10; n++) {
        delete fsState[`Module${n}`];
      }
    }

    // Assignable blocks: non-excluded, in chain slot order
    const assignable = chainSlots
      .filter((s) => !isExcludedFromAuto(s))
      .sort((a, b) => a.slot - b.slot);

    // Find empty switches in priority order
    const emptyPrioritySlots = AUTO_PRIORITY_SLOTS.filter(
      (n) => !getAssignedModule(fsState, n),
    );

    if (emptyPrioritySlots.length === 0 && !opts.force) {
      process.stderr.write(
        `Auto-assigned 0 switches (all occupied — use --force to reassign)\n`,
      );
      return;
    }

    // Assign blocks to empty slots
    let count = 0;
    const step1: Record<string, unknown> = {};
    const step2: Record<string, unknown> = {};

    for (let i = 0; i < Math.min(assignable.length, emptyPrioritySlots.length); i++) {
      const slot = emptyPrioritySlots[i];
      const block = assignable[i];
      step1[`ModeNew${slot}`] = 0;
      step2[`Module${slot}`] = block.blockName;
      step2[`Operation${slot}`] = 'On';
      step2[`UserFootSwitchText${slot}`] = block.blockName;
      process.stderr.write(`Assigned ${switchAddrFromSlot(slot)} → ${block.blockName}\n`);
      count++;
    }

    if (count > 0) {
      await client.putFootswitchProperties(step1);
      await client.putFootswitchProperties(step2);
      await client.saveRig();
      const rigDef = await client.exportRig(resolved.id);
      await saveRigToVault(config.vaultPath, rigDef);
    }

    process.stderr.write(`Auto-assigned ${count} switches (${resolved.name})\n`);
  } finally {
    client.close();
  }
}

/** rr rig footswitch clear <switch> [--rig] [--yes] */
export async function cmdRigFootswitchClear(
  switchAddr: string,
  opts: { rig?: string; yes?: boolean },
): Promise<void> {
  const config = await loadConfig();
  if (!config?.vaultPath) {
    process.stderr.write('No configuration found. Run "rr vault init <path>" first.\n');
    process.exit(1);
  }

  const slot = parseSwitchAddress(switchAddr);
  if (slot === null) {
    process.stderr.write(`Error: Invalid switch address "${switchAddr}". Use a1–a5 or b1–b5.\n`);
    process.exit(1);
  }

  const client = await getClient();
  try {
    const resolved = await resolveRigOrActive(client, opts.rig);

    const fsState = await client.readFootswitch();
    const existing = getAssignedModule(fsState, slot);

    if (!existing) {
      // No-op
      return;
    }

    if (!opts.yes) {
      const ok = await confirmPrompt(
        `Clear ${switchAddr} (currently "${existing}") on "${resolved.name}"? [y/N]`,
      );
      if (!ok) {
        process.stderr.write('Aborted.\n');
        return;
      }
    }

    // Step 1: reset mode
    await client.putFootswitchProperties({ [`ModeNew${slot}`]: 0 });
    // Step 2: unassign
    await client.putFootswitchProperties({
      [`Module${slot}`]: 'Unassigned',
      [`UserFootSwitchText${slot}`]: '',
    });

    await client.saveRig();
    const rigDef = await client.exportRig(resolved.id);
    await saveRigToVault(config.vaultPath, rigDef);

    process.stderr.write(`Cleared ${switchAddr} (${resolved.name})\n`);
  } finally {
    client.close();
  }
}

/** rr rig footswitch scene <scene-num> <switch> — not yet implemented. */
export async function cmdRigFootswitchScene(): Promise<void> {
  process.stderr.write('Error: scene assignment is not yet implemented.\n');
  process.exit(1);
}

/** rr rig rename <name> <new-name> [--yes] — rename a rig on device and in vault. */
export async function cmdRigRename(
  nameOrIndex: string,
  newName: string,
  yes: boolean,
): Promise<void> {
  const config = await loadConfig();
  const client = await getClient();
  try {
    const resolved = await resolveRigByNameOrIndex(client, nameOrIndex).catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
      process.exit(1);
    });

    // Check for name collision
    const rigs = await client.listRigs();
    const collision = rigs.find(
      (r) => r.name.toLowerCase() === newName.toLowerCase() && r.id !== resolved.id,
    );
    if (collision) {
      process.stderr.write(`Error: A rig named "${newName}" already exists.\n`);
      process.exit(1);
    }

    if (!yes) {
      const ok = await confirmPrompt(`Rename "${resolved.name}" to "${newName}"? [y/N]`);
      if (!ok) {
        process.stderr.write('Aborted.\n');
        return;
      }
    }

    await client.renameRig(resolved.id, newName);

    // Rename vault files if they exist
    if (config?.vaultPath) {
      const rigsDir = path.join(config.vaultPath, 'Rigs');
      const oldNote = path.join(rigsDir, `${resolved.name}.md`);
      const oldJson = path.join(rigsDir, `${resolved.name}.json`);
      const newNote = path.join(rigsDir, `${newName}.md`);
      const newJson = path.join(rigsDir, `${newName}.json`);

      if (await fs.pathExists(oldNote)) {
        // Update frontmatter in the note
        const raw = await fs.readFile(oldNote, 'utf-8');
        const parsed = matter(raw);
        parsed.data.name = newName;
        parsed.data.data = `Rigs/${newName}.json`;
        const updated = matter.stringify(parsed.content, parsed.data);
        await fs.writeFile(newNote, updated);
        if (oldNote !== newNote) {
          await fs.remove(oldNote);
        }
      }

      if (await fs.pathExists(oldJson) && oldJson !== newJson) {
        // Update PresetName inside the JSON
        const rigDef = (await fs.readJSON(oldJson)) as RigDefinition;
        rigDef.rig = { ...rigDef.rig, PresetName: newName };
        await fs.writeJSON(newJson, rigDef, { spaces: 2 });
        await fs.remove(oldJson);
      }
    }

    process.stdout.write(`Renamed: ${resolved.name} → ${newName}\n`);
  } finally {
    client.close();
  }
}

import readline from 'readline';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs-extra';
import matter from 'gray-matter';
import { loadConfig } from './config.js';
import { HeadrushCoreClient, ROUTING_NAMES, expandDefaults } from './headrush.js';
import type { RigDefinition } from './headrush.js';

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

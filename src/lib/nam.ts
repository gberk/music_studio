import { HeadrushCoreClient, sanitizeNamFileName } from './headrush.js';
import type { ToneGear, Tone3000Tone } from './headrush.js';

/**
 * rr nam — Neural Amp Modeler captures: list what's on the device, search Tone 3000
 * through the device's built-in client, and download models onto the device.
 *
 * Everything goes through the Headrush (it holds the Tone 3000 login); rr never talks
 * to tone3000.com directly.
 */

const GEAR_VALUES: ToneGear[] = ['amp', 'amp-cab', 'pedal', 'full-rig', 'ir', 'outboard', 'experimental'];

/** Gear that already includes a cabinet — no IR block needed after the NAM block. */
const INCLUDES_CAB = new Set(['amp-cab', 'full-rig']);

function out(line = ''): void {
  process.stdout.write(`${line}\n`);
}

async function withClient<T>(fn: (c: HeadrushCoreClient) => Promise<T>): Promise<T> {
  const client = await HeadrushCoreClient.create();
  try {
    return await fn(client);
  } finally {
    client.close();
  }
}

async function requireLogin(client: HeadrushCoreClient): Promise<void> {
  if (!(await client.tone3000LoggedIn())) {
    throw new Error(
      'The Headrush is not signed in to Tone 3000. Sign in from the device (or its web UI) first.',
    );
  }
}

function cabNote(gear: string): string {
  if (gear === 'amp') return 'amp only — put an IR after it';
  if (INCLUDES_CAB.has(gear)) return 'includes cab — no IR needed';
  return gear;
}

/** rr nam list — NAM model files on the device, as LoadedClone paths. */
export async function cmdNamList(opts: { json?: boolean }): Promise<void> {
  const models = await withClient((c) => c.listNamModels());
  if (opts.json) {
    out(JSON.stringify(models, null, 2));
    return;
  }
  if (models.length === 0) {
    out('No NAM models on the device.');
    return;
  }
  for (const m of models) out(m);
}

/** rr nam search <query> — search Tone 3000 for NAM captures. */
export async function cmdNamSearch(
  query: string,
  opts: { gear?: string; limit?: string; json?: boolean },
): Promise<void> {
  let gear: ToneGear[] | undefined;
  if (opts.gear) {
    gear = opts.gear.split(',').map((g) => g.trim()) as ToneGear[];
    const bad = gear.filter((g) => !GEAR_VALUES.includes(g));
    if (bad.length) throw new Error(`Unknown gear "${bad.join(', ')}". Use: ${GEAR_VALUES.join(', ')}.`);
  }
  const limit = opts.limit ? parseInt(opts.limit, 10) : 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('--limit must be 1–100.');

  const { total, tones } = await withClient(async (c) => {
    await requireLogin(c);
    return c.searchTones(query, { gear, pageSize: limit });
  });
  const shown = tones.slice(0, limit).filter((t) => (t.models_count ?? 1) > 0);

  if (opts.json) {
    out(JSON.stringify({ total, tones: shown.map(summarizeTone) }, null, 2));
    return;
  }
  if (shown.length === 0) {
    out(`No Tone 3000 results for "${query}".`);
    return;
  }
  out(`${total} result(s) for "${query}"${gear ? ` (gear: ${gear.join(', ')})` : ''}; showing ${shown.length}:`);
  out();
  for (const t of shown) {
    out(`${t.id}  ${t.title}`);
    out(`        ${cabNote(t.gear)} · ${t.a2_models_count ?? 0} A2 / ${t.a1_models_count ?? 0} A1 models · ` +
      `${t.downloads_count ?? 0} downloads`);
    out(`        ${t.url}`);
  }
  out();
  out('Next: rr nam models <toneId>');
}

function summarizeTone(t: Tone3000Tone) {
  return {
    id: t.id,
    title: t.title,
    gear: t.gear,
    needsIR: t.gear === 'amp',
    a2Models: t.a2_models_count ?? 0,
    a1Models: t.a1_models_count ?? 0,
    downloads: t.downloads_count ?? 0,
    makes: (t.makes ?? []).map((m) => m.name),
    tags: (t.tags ?? []).map((m) => m.name),
    url: t.url,
  };
}

/** rr nam models <toneId> — list the downloadable models in a tone. */
export async function cmdNamModels(toneIdArg: string, opts: { json?: boolean }): Promise<void> {
  const toneId = parseId(toneIdArg, 'toneId');
  const models = await withClient(async (c) => {
    await requireLogin(c);
    return c.fetchToneModels(toneId);
  });
  if (opts.json) {
    out(JSON.stringify(models.map(({ id, name, architecture, calibrated }) =>
      ({ id, name, architecture, calibrated })), null, 2));
    return;
  }
  if (models.length === 0) {
    out(`Tone ${toneId} has no downloadable NAM models.`);
    return;
  }
  for (const m of models) {
    out(`${m.id}  [${m.architecture}${m.architecture === 'A1' ? ' legacy' : ''}] ${m.name}`);
  }
  out();
  out(`Next: rr nam pull ${toneId} <modelId>`);
}

/** rr nam pull <toneId> <modelId> — download a model onto the device. */
export async function cmdNamPull(
  toneIdArg: string,
  modelIdArg: string,
  opts: { name?: string },
): Promise<void> {
  const toneId = parseId(toneIdArg, 'toneId');
  const modelId = parseId(modelIdArg, 'modelId');

  await withClient(async (c) => {
    await requireLogin(c);
    const model = (await c.fetchToneModels(toneId)).find((m) => m.id === modelId);
    if (!model) throw new Error(`Model ${modelId} is not in tone ${toneId}. See: rr nam models ${toneId}`);

    const fileName = sanitizeNamFileName(opts.name ?? model.name);
    const existing = (await c.listNamModels())
      .find((p) => p.toLowerCase().endsWith(`/${fileName.toLowerCase()}.nam`));
    if (existing) {
      out(`Already on device: ${existing}`);
      return;
    }

    process.stderr.write(`Downloading "${model.name}" to the device...\n`);
    const devicePath = await c.downloadNamModel(model, fileName);
    out(devicePath);
    process.stderr.write(`Use it in a rig as Neural Amp Modeler → LoadedClone: "${devicePath}"\n`);
  });
}

function parseId(value: string, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${label} must be a positive integer, got "${value}".`);
  return n;
}

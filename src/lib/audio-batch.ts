import { spawn } from 'child_process';

export interface AudioBatchOptions {
  model: '4-stem' | '6-stem';
  mute: string;
  force: boolean;
}

export interface AudioBatchResult {
  url: string;
  title: string;
  status: 'succeeded' | 'failed';
  stemsDir?: string;
  backingPath?: string;
  error?: string;
}

export interface AudioBatchSummary {
  processed: number;
  succeeded: number;
  failed: number;
  results: AudioBatchResult[];
}

export interface AudioBatchDeps {
  runAudioProcess?: (
    title: string | undefined,
    url: string,
    options: AudioBatchOptions,
  ) => Promise<{ title?: string; stemsDir: string; backingPath: string }>;
}

export async function processAudioBatch(
  items: string[],
  options: AudioBatchOptions,
  deps: AudioBatchDeps = {},
): Promise<AudioBatchSummary> {
  const runProcess = deps.runAudioProcess ?? runAudioProcessCommand;
  const results: AudioBatchResult[] = [];

  for (const item of items) {
    const parsed = parseBatchItem(item);
    let title = parsed.title ?? '';
    try {
      process.stderr.write(`Batch processing ${parsed.title ? `${parsed.title} = ` : ''}${parsed.url}...\n`);
      const processed = await runProcess(parsed.title, parsed.url, options);
      title = processed.title ?? parsed.title ?? '';
      results.push({ url: parsed.url, title, status: 'succeeded', ...processed });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      process.stderr.write(`Batch failed for ${parsed.url}: ${error}\n`);
      results.push({ url: parsed.url, title, status: 'failed', error });
    }
  }

  const failed = results.filter((result) => result.status === 'failed').length;
  return {
    processed: items.length,
    succeeded: items.length - failed,
    failed,
    results,
  };
}

export function parseBatchItem(item: string): { title?: string; url: string } {
  const idx = item.indexOf('=');
  if (idx <= 0) {
    return { url: item };
  }

  const title = item.slice(0, idx).trim();
  const url = item.slice(idx + 1).trim();
  if (!title || !url || title.startsWith('http') || !url.startsWith('http')) {
    return { url: item };
  }
  return { title, url };
}

export function getRemoteTitle(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const args = ['--print', '%(title)s', '--no-playlist', url];
    process.stderr.write(`Running: yt-dlp ${args.join(' ')}\n`);
    const proc = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      const title = stdout.trim();
      if (code === 0 && title) {
        resolve(title);
        return;
      }
      reject(new Error(`yt-dlp title lookup failed${stderr.trim() ? `: ${stderr.trim()}` : ''}`));
    });
  });
}

function runAudioProcessCommand(
  title: string | undefined,
  url: string,
  options: AudioBatchOptions,
): Promise<{ title?: string; stemsDir: string; backingPath: string }> {
  return new Promise((resolve, reject) => {
    const rrPath = process.argv[1];
    const args = [
      rrPath,
      'audio',
      'process',
    ];
    if (title) {
      args.push(title);
    }
    args.push('--file', url, '--model', options.model, '--mute', options.mute);
    if (options.force) {
      args.push('--force');
    }

    process.stderr.write(`Running: ${process.execPath} ${args.join(' ')}\n`);
    const proc = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      process.stderr.write(text);
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`rr audio process exited with code ${code}${stderr.trim() ? `: ${stderr.trim()}` : ''}`));
        return;
      }

      const jsonText = extractLastJsonObject(stdout);
      if (!jsonText) {
        reject(new Error(`Could not parse rr audio process output: ${stdout.trim()}`));
        return;
      }

      try {
        resolve(JSON.parse(jsonText) as { title?: string; stemsDir: string; backingPath: string });
      } catch {
        reject(new Error(`Could not parse rr audio process output: ${stdout.trim()}`));
      }
    });
  });
}

function extractLastJsonObject(text: string): string | null {
  const end = text.lastIndexOf('}');
  if (end === -1) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = end; i >= 0; i--) {
    const char = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === '}') {
      depth++;
    } else if (char === '{') {
      depth--;
      if (depth === 0) {
        return text.slice(i, end + 1);
      }
    }
  }

  return null;
}

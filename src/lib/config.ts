import fs from 'fs-extra';
import path from 'path';
import os from 'os';

export interface Config {
  vaultPath: string;
  headrushIp?: string;
  openaiApiKey?: string;
  demucsPath?: string;
  ffmpegPath?: string;
  pythonPath?: string;
}

const GLOBAL_CONFIG_DIR = path.join(os.homedir(), '.config', 'riffraft');
const GLOBAL_CONFIG_PATH = path.join(GLOBAL_CONFIG_DIR, 'config.json');

export async function loadConfig(): Promise<Config | null> {
  if (await fs.pathExists(GLOBAL_CONFIG_PATH)) {
    return fs.readJSON(GLOBAL_CONFIG_PATH);
  }
  return null;
}

export async function saveConfig(config: Config): Promise<void> {
  await fs.ensureDir(GLOBAL_CONFIG_DIR);
  await fs.writeJSON(GLOBAL_CONFIG_PATH, config, { spaces: 2 });
}

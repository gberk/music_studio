import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import Handlebars from 'handlebars';
import yaml from 'js-yaml';

export class VaultManager {
  private vaultPath: string;

  constructor(vaultPath: string) {
    this.vaultPath = vaultPath;
  }

  async initialize() {
    const dirs = [
      '.riffraft/templates',
      'Inbox',
      'Notes',
      'Songs',
      'Sessions',
      'Rigs',
      'Assets/Audio',
      'Assets/Visuals',
      'Assets/Recordings',
    ];

    for (const dir of dirs) {
      await fs.ensureDir(path.join(this.vaultPath, dir));
    }

    // Create default templates if they don't exist
    await this.ensureTemplates();
  }

  private async ensureTemplates() {
    const templateDir = path.join(this.vaultPath, '.riffraft/templates');
    
    const songTemplate = `---
type: song
id: "{{uuid}}"
title: "{{title}}"
artist: "{{artist}}"
meta:
  bpm: {{bpm}}
  key: "{{key}}"
  tuning: "{{tuning}}"
files:
  full_mix: ""
  backing: ""
  stems_dir: ""
defaults:
  preferred_rig: ""
  speed: 1.0
  transpose: 0
state:
  last_practiced: {{date}}
  mastery: 1
---

# {{title}}
`;

    const sessionTemplate = `---
type: session
date: {{date}}
status: active
snapshot:
  active_song: ""
  playback_pos: 0
  speed_percent: 100
  transpose_semitones: 0
  loop_points: []
  active_rig: ""
---

# Practice Log - {{date}}
`;

    const songTemplatePath = path.join(templateDir, 'song.md');
    if (!(await fs.pathExists(songTemplatePath))) {
      await fs.writeFile(songTemplatePath, songTemplate);
    }

    const sessionTemplatePath = path.join(templateDir, 'session.md');
    if (!(await fs.pathExists(sessionTemplatePath))) {
      await fs.writeFile(sessionTemplatePath, sessionTemplate);
    }
  }

  async createSong(data: any) {
    const templatePath = path.join(this.vaultPath, '.riffraft/templates/song.md');
    const templateContent = await fs.readFile(templatePath, 'utf-8');
    const template = Handlebars.compile(templateContent);
    const content = template({
      ...data,
      date: new Date().toISOString().split('T')[0],
      uuid: crypto.randomUUID(),
    });

    const fileName = `${data.title.replace(/[^a-z0-9]/gi, '_')}.md`;
    const filePath = path.join(this.vaultPath, 'Songs', fileName);
    await fs.writeFile(filePath, content);
    return filePath;
  }

  async listSongs(): Promise<{ path: string, data: any }[]> {
    const songsDir = path.join(this.vaultPath, 'Songs');
    const files = await fs.readdir(songsDir);
    const songs = [];

    for (const file of files) {
      if (file.endsWith('.md')) {
          const filePath = path.join(songsDir, file);
          const data = await this.getSongFrontmatter(filePath);
          songs.push({ path: filePath, data });
      }
    }
    return songs;
  }

  async getSongPath(title: string): Promise<string | null> {
    const fileName = `${title.replace(/[^a-z0-9]/gi, '_')}.md`;
    const filePath = path.join(this.vaultPath, 'Songs', fileName);
    if (await fs.pathExists(filePath)) {
      return filePath;
    }
    return null;
  }

  async getSongFrontmatter(filePath: string): Promise<any> {
    const content = await fs.readFile(filePath, 'utf-8');
    const { data } = matter(content);
    return data;
  }

  async updateSongFrontmatter(filePath: string, updates: Record<string, unknown>) {
    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(content);
    const newData: Record<string, unknown> = { ...parsed.data, ...updates };

    // Deep-merge nested meta object
    if (updates.meta && typeof updates.meta === 'object') {
      newData.meta = {
        ...(typeof parsed.data.meta === 'object' ? parsed.data.meta : {}),
        ...updates.meta,
      };
    }

    // If flat audio keys are being written, remove the old nested files object
    const flatAudioKeys = ['full_mix', 'backing', 'stems_dir'];
    if (flatAudioKeys.some((k) => k in updates)) {
      delete newData.files;
    }

    const newFileContent = matter.stringify(parsed.content, newData);
    await fs.writeFile(filePath, newFileContent);
  }

  async createSession() {
    const date = new Date().toISOString().split('T')[0];
    const templatePath = path.join(this.vaultPath, '.riffraft/templates/session.md');
    const templateContent = await fs.readFile(templatePath, 'utf-8');
    const template = Handlebars.compile(templateContent);
    const content = template({ date });

    const filePath = path.join(this.vaultPath, 'Sessions', `${date}.md`);
    if (await fs.pathExists(filePath)) {
        return filePath; // Already exists for today
    }
    await fs.writeFile(filePath, content);
    return filePath;
  }
}

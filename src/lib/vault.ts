import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import Handlebars from 'handlebars';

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

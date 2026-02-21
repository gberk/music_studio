
# Project RiffRaft: Specification v4.0

**Status:** Draft Specification **Target Platform:** Linux (Mini PC), Node.js (TypeScript) **Architecture:** Functional Modules (Audio Files, Vault, Playback, Guitar Tech, Teacher)

## 1. Project Overview (AI Agent Context)

**The Goal:** RiffRaft is a headless, CLI-first music practice tool designed primarily for guitarists. The core objective is to allow a player to manage their practice sessions, create backing tracks, control audio playback, and interface with physical guitar hardware (specifically the Headrush Core pedal) with minimal friction. By building a robust CLI foundation, the system is designed to eventually be driven by voice commands (via Whisper), physical foot switches, or simple terminal UIs, allowing the user to keep their hands on the instrument.

**The Database (Obsidian):** Instead of a traditional database (like SQLite or Postgres), RiffRaft uses a local **Obsidian Vault** as its core data store. All entities—Songs, Practice Sessions, and hardware Rigs—are stored as Markdown files. Application state and metadata (BPM, key, loop points, playback speed, stem paths) are strictly managed via standard **YAML Frontmatter**. This "semantic" approach allows the user to seamlessly mix technical application state with personal practice notes and music theory documentation in a unified "Second Brain."

**The Toolchain:** The project is built in **Node.js using TypeScript** (`commander` for the CLI). It acts as an orchestrator for several powerful underlying binary tools via `child_process`:

- **yt-dlp**: For downloading source audio from YouTube and the web directly into the Inbox.
    
- **Demucs (htdemucs / htdemucs_6s)**: A local AI model used to split audio into distinct stems (e.g., isolating drums and bass while removing the original guitar).
    
- **FFmpeg & FFprobe**: For dynamically mixing stems back together into custom backing tracks and managing MP3 ID3 metadata.
    
- **MPV**: A highly configurable media player controlled via JSON IPC sockets to handle variable-speed playback, transposition (pitch shifting), and A-B looping.
    
- **Headrush HTTP API**: For network-based control, editing, and generation of guitar tones (Rigs) directly on the hardware pedal.
    

## 2. Data Schema & Vault Organization

RiffRaft relies on a specific folder structure within an Obsidian Vault. This ensures that assets are easy to browse manually while being machine-readable by the CLI.

### 2.1 Folder Structure

```
RiffRaft/
├── .riffraft/              # Application Config & Local State
│   ├── templates/          # Handlebars templates for Notes/Sessions
│   └── config.json         # Main configuration (Vault path, API keys)
├── Inbox/                  # Temporary downloads before processing
├── Notes/                  # Music theory, learning resources, and general notes
├── Songs/                  # Markdown files for each Song
├── Sessions/               # Daily Practice Logs
├── Rigs/                   # Rig snapshots (JSON/Markdown)
└── Assets/                 # Heavy binary files
    ├── Audio/              # MP3/WAV/FLAC
    │   └── {SongName}/     # Container for stems
    │       ├── original.mp3
    │       ├── drums.mp3
    │       ├── bass.mp3
    │       ├── vocals.mp3
    │       ├── guitar.mp3  # (From 6-stem model)
    │       ├── piano.mp3   # (From 6-stem model)
    │       ├── other.mp3   # (Synths/Strings or catch-all)
    │       └── backing.mp3 # Rendered mix
    ├── Visuals/            # Chord diagrams, scale charts, fretboard maps
    └── Recordings/         # User practice clips
```

### 2.2 Entity Schemas (Frontmatter)

#### **The Song Entity** (`Songs/{SongName}.md`)

The master record for a piece of music.

```
---
type: song
id: "uuid"
title: "Neon"
artist: "John Mayer"
meta:
  bpm: 102
  key: "Eb Minor"
  tuning: "Db Gb Db Gb Bb Eb"
files:
  full_mix: "Assets/Audio/Neon/original.mp3"
  backing: "Assets/Audio/Neon/backing.mp3"
  stems_dir: "Assets/Audio/Neon/"
defaults:
  preferred_rig: "[[Mayer Clean]]"
  speed: 1.0
  transpose: 0
state:
  last_practiced: 2023-10-27
  mastery: 2 # 1-5
---
```

#### **The Session Entity** (`Sessions/YYYY-MM-DD.md`)

Captures a practice instance and saves environmental state for resumption.

```
---
type: session
date: 2023-10-27
status: active
snapshot:
  active_song: "[[Neon]]"
  playback_pos: 145.5 # Seconds
  speed_percent: 80
  transpose_semitones: +1
  loop_points: [30.0, 45.0] # [A, B]
  active_rig: "[[Mayer Clean]]"
---

# Log
- Started practice. 
- Working on the bridge transition.
```

## 3. Audio File Manager

**Responsibility:** Manipulation of audio files on disk using `yt-dlp`, `demucs`, and `ffmpeg`.

### 3.1 Capabilities

- **Ingestion:** Download audio via `yt-dlp` to the `Inbox/`.
    
- **Splitting:** * **4-Stem:** Drums, Bass, Vocals, Other.
    
    - **6-Stem (`htdemucs_6s`):** Adds separate Guitar and Piano stems.
        
- **Mixing:** Summing stems into `backing.mp3` with specific mutes (e.g., `--mute guitar,vocals`).
    
- **Analysis:** Extraction of BPM and Key via `librosa` or external web search agents.
    

## 4. Obsidian Vault Manager

**Responsibility:** Data persistence and Markdown generation.

### 4.1 Capabilities

- **Templating:** Uses Handlebars to generate new Song and Session files.
    
- **Frontmatter CRUD:** Reads and updates YAML metadata using `gray-matter`.
    
- **State Persistence:** On session exit, serializes the current `Playback Manager` and `Guitar Tech` state into the Session snapshot.
    
- **Linking:** Automates the creation of Obsidian wiki-links between Songs, Rigs, and Sessions.
    

## 5. Playback Manager

**Responsibility:** Real-time audio output via `mpv`.

### 5.1 Capabilities

- **Remote Control:** Communicates with `mpv` via a JSON IPC socket.
    
- **Time-Stretching:** Speed adjustment without pitch shift.
    
- **Transposition:** Real-time pitch shifting (semitone-based).
    
- **Looping:** A-B repeat logic with the ability to "save" loops to the Song metadata.
    

## 6. Guitar Tech (Tone Manager)

**Responsibility:** Hardware integration with the Headrush Core.

### 6.1 Capabilities

- **Network API Integration:** Communicates via the Headrush local JSON HTTP API.
    
- **Rig Management:**
    
    - `load`: Switch presets.
        
    - `edit`: Update block parameters (Gain, Delay time, etc.).
        
    - `generate`: Build new signal chains from LLM descriptions.
        
- **Sync:** Backup `.rig` files to the Vault for versioning and sharing.
    

## 7. Music Teacher

**Responsibility:** Pedagogy and Practice Routine Management.

### 7.1 Capabilities

- **Routine Generator:** Creates timestamped practice plans (e.g., "5m Scales, 10m Ear Training, 15m Song Practice").
    
- **Theory Assistant:** An LLM-powered RAG system that uses the `Notes/` folder and current Song metadata to answer theory questions.
    
- **Progress Insights:** Analyzes Session logs to visualize mastery trends over time.
    

## 8. Server Management & Long-Running Jobs

**Responsibility:** Ensuring stability for CPU-heavy tasks on headless hardware.

### 8.1 Multiplexer Integration

- **Recommendation:** Use `tmux` for all `audio split` and `audio download` commands.
    
- **Benefit:** Decouples the heavy CPU process from the SSH network state.
    

### 8.2 Job Orchestration & Scheduling

- **Strategy:** Automate the "Librarian" pipeline to process new songs during off-peak hours.
    
- **Option A (systemd):** Create a `.timer` and `.service` pair to run `rr audio process-inbox` every night at 2 AM.
    
- **Option B (Airflow/Prefect):** Define a DAG for complex dependencies:
    
    1. Check YouTube playlist for new entries.
        
    2. `yt-dlp` download.
        
    3. `demucs` split.
        
    4. `librosa` analyze.
        
    5. `vault` note generation.
        
- **Option C (Watchdog):** A simple Node.js file watcher on the `Inbox/` folder that triggers the `split` command as soon as a new MP3 appears.
    

### 8.3 Background Notifications

- (Future) Integrate a simple webhook (Discord/Slack/Pushbullet) so the CLI can ping your phone when a job is finished.
    

## 9. Implementation Roadmap

1. **Phase 1: Foundation (Current)**
    
    - CLI scaffolding (TypeScript/Commander).
        
    - Vault Manager (Note creation/Frontmatter).
        
    - Audio Manager (yt-dlp, Demucs, FFmpeg).
        
2. **Phase 2: The Studio**
    
    - Playback Manager (MPV IPC integration).
        
    - State Snapshot saving/resuming.
        
3. **Phase 3: Hardware & Intelligence**
    
    - Guitar Tech (Headrush API discovery).
        
    - Music Teacher (LLM/RAG integration).

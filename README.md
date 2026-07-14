# RiffRaft

RiffRaft is a CLI-first music practice tool designed for guitarists. It orchestrates audio processing, manages an Obsidian-based practice vault, interfaces with hardware, and ships an interactive terminal practice UI (`rr ui`).

## 🎯 Quick Start: Practice a Song

```bash
# 1. Ingest a song: download, split stems, analyze BPM/key, build backing track
rr audio process --file "https://www.youtube.com/watch?v=..."

# 2. (Optional) Auto-transcribe the guitar stem into tab for the practice view
rr audio transcribe "Song Title"

# 3. Practice
rr ui
```

## 🖥 Practice UI (`rr ui`)

A keyboard-driven TUI per `specs/ui.md`, with three screens:

- **Library** (default): all vault songs with readiness badges (backing/full-mix/no-audio, 4/6-stem, tab, preferred rig), BPM/key, and last-practiced date.
- **Song Detail**: stage initial speed (±5%) and pitch (±1 st) before playing, load the song's preferred Headrush rig (`g`), see practice stats from the SQLite log.
- **Practice**: transport (play/pause/seek), A-B looping, live speed/pitch, a progress bar with loop markers, and a scrolling auto-transcribed tab display when `notes.json` exists.

Keys simulate a future 4-button foot switch (`z x c v`) alongside normal navigation:

| Context | Keys |
|---|---|
| Library | `↑/↓` or `z/x` move, `Enter`/`c` select, `r` refresh, `q` quit |
| Song Detail | `←/→` or `z/x` speed ±5%, `↑/↓` pitch ±1 st, `0` reset, `g` load rig, `Enter`/`c` start practice, `Esc`/`v` back |
| Practice | `z`/`space` play/pause, `Z` stop, `x` rewind 5s, `X` snap to loop, `c` loop A/B, `C` clear loop, `←/→` seek, `↑/↓` speed, `[`/`]` pitch, `0` full speed, `h` half speed, `r` restart, `Esc`/`v` back, `q` quit |

Loop workflow: press `c` once to stage point A at the playhead, again to set B and start looping; `c` while looping snaps back to A; `C` clears.

Practice sessions are logged to SQLite at `<vault>/.riffraft/practice.db` (via Node's built-in `node:sqlite`), and the song note's `last_practiced` date is updated when a session ends.

## 🛠 Technical Architecture

- **Core Engine:** Node.js (TypeScript)
- **CLI Framework:** `commander`
- **Data Store:** Obsidian Vault (Markdown + YAML Frontmatter)
- **External Dependencies:**
  - **yt-dlp:** YouTube/Web audio ingestion.
  - **Demucs (Facebook Research):** AI-powered audio source separation (stems).
  - **FFmpeg:** Audio mixing and transcoding.
  - **Handlebars:** Templating for Obsidian notes.

## 📋 Command Structure

The main command is `rr`.

### 🗃 Vault Management (`rr vault`)
- `init <path>`: Initializes the RiffRaft folder structure and templates in an Obsidian vault.
- `new-song <title> [--artist <name>]`: Creates a new Song note with appropriate frontmatter.
- `session`: Creates or opens today's practice session log.

### ⚙️ Configuration (`rr config`)
- `set <key> <value>`: Set global configuration (e.g., `demucsPath`, `ffmpegPath`).
- `show`: View current configuration.

### 🔊 Audio Operations (`rr audio`)
- `download <url>`: Download audio to the Inbox.
- `split <file> [--model <4-stem|6-stem>]`: Separate a file into stems.
- `mix <stemsDir> [--mute <stems>]`: Create a `backing.mp3` from stems.
- `process [songTitle] --file <url|path>`: **Recommended Workflow**. Handles download, split, analysis, mixing, and updating the Vault in one step. If the title is omitted for a URL, the YouTube title is used.
- `batch <url|title=url...>`: Process multiple URLs sequentially by running the same one-song workflow for each URL.
- `transcribe <songTitle> [--stem guitar]`: Auto-transcribe a stem into note events (`notes.json`) using librosa pYIN. Monophonic — lead lines and riffs come out well; chords are reduced to the dominant pitch. The practice UI renders it as scrolling tab.

### ▶️ Playback (`rr playback`)
MPV-based playback over IPC: `play <songTitle>`, `pause`, `seek`, `speed <0.5–2.0>` (time-stretch), `pitch <±12>` (rubberband), `loop <a> <b>` / `loop` / `loop clear`, `status [--json]`, `stop`.

### 🎛 Rigs (`rr rig`)
Headrush Core integration: `list`, `load`, `backup`, `push`, `delete`, `rename`, `update`, and `footswitch` assignment.

### 🎸 Upcoming Modules
- `teacher`: AI-powered theory and routine management.

## 🚀 User Process (Getting Started)

1. **Install Dependencies:**
   - Install `ffmpeg`, `yt-dlp`.
   - Install `demucs` in a Python virtual environment.
   - Install `torchcodec` in the same environment.

2. **Configure RiffRaft:**
   ```bash
   # Initialize your Obsidian Vault
   rr vault init ~/Documents/MyPracticeVault

   # Point to your demucs binary (inside your virtual env)
   rr config set demucsPath /path/to/env/bin/demucs
   ```

3. **Add a New Song:**
   ```bash
   rr vault new-song "Neon" --artist "John Mayer"
   ```

4. **Generate a Backing Track:**
   ```bash
   rr audio process "Neon" --file "https://www.youtube.com/watch?v=BeGvG7V0Gog"
   rr audio process --file "https://www.youtube.com/watch?v=BeGvG7V0Gog"
   rr audio batch "Neon=https://www.youtube.com/watch?v=BeGvG7V0Gog" "https://www.youtube.com/watch?v=another"
   ```

5. **Start Practicing:**
   ```bash
   rr vault session
   ```

## 📦 Installed Tools & Configuration
- **yt-dlp**: Used via global path.
- **FFmpeg**: Used via global path (can be overridden via `config set ffmpegPath`).
- **Demucs**: Configured to run from a specific Python virtual environment (pyenv/env).
- **torchcodec**: Installed in the demucs environment to handle audio saving.

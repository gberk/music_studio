# RiffRaft CLI

RiffRaft is a headless, CLI-first music practice tool designed for guitarists. It orchestrates audio processing, manages an Obsidian-based practice vault, and interfaces with hardware.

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

### 🎸 Upcoming Modules
- `playback`: MPV-based real-time control (speed, pitch, looping).
- `guitar`: Headrush Core hardware integration.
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

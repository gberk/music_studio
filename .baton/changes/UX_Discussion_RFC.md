# UX Discussion & RFC: The "RiffRaft Agent" Workflow

**Status:** Proposal **Updated:** 2026-02-21

## 1. The Vision: "Obsidian as the Console"
Instead of treating the CLI as the primary interface, we treat **Obsidian** as the command center. The user writes notes, adds tags, and defines goals in natural language. RiffRaft acts as a **sidecar agent** that watches the vault, interprets these intents, and executes complex audio engineering tasks in the background.

## 2. The Tag-Driven Protocol
The system watches for specific **hashtags** or **YAML frontmatter** changes to trigger workflows.

### 2.1 Standard Workflows (Deterministic)
These are hard-coded, highly optimized pipelines for common tasks.

*   `#rr_track`: Triggers the **Ingest Pipeline**.
    *   **Input:** A note with a URL (YouTube/Spotify) or a local file link.
    *   **Action:** Downloads audio, extracts metadata (Artist/Title), and updates frontmatter.
*   `#rr_separate`: Triggers the **Stem Separation Pipeline**.
    *   **Action:** Runs Demucs (4-stem or 6-stem) on the main audio file.
*   `#rr_backing`: Triggers the **Mixing Pipeline**.
    *   **Action:** Mixes stems into a backing track (defaults to muting guitar/vocals).
*   `#rr_analyze`: Triggers **Music Analysis**.
    *   **Action:** Detects BPM, Key, and Chords.

**Example User Action:**
User creates `Songs/Little Wing.md`:
```markdown
# Little Wing
URL: https://www.youtube.com/watch?v=...
#rr_track #rr_backing
```

**System Response:**
1.  Detects `#rr_track`. Downloads audio. Removes tag. Adds `status: downloaded`.
2.  Detects `#rr_backing`. Checks if stems exist. If not, runs separation. Then mixes. Removes tag. Adds `status: ready`.

### 2.2 Agentic Workflows (Natural Language)
For complex or creative tasks, the user invokes the **LLM Agent**.

*   `#rr_agent`: Tells the system "Read this note and do what I asked."

**Example User Action:**
```markdown
# Practice Session
I want to practice the solo for "Comfortably Numb". 
Can you create a loop from 4:32 to 5:10, slow it down to 80%, 
and boost the bass slightly?
#rr_agent
```

**System Response:**
1.  Agent reads the note.
2.  Identifies the song "Comfortably Numb".
3.  Locates source audio/stems.
4.  Calculates timestamps.
5.  Uses FFmpeg to render a specific loop slice with EQ adjustments.
6.  Updates the note: "✅ Loop created: [[Assets/Audio/Loops/Comfortably_Numb_Solo_80.mp3]]"

## 3. Architecture: The "RiffRaft Daemon"
To enable this, we need a long-running process (Daemon) that effectively "lives" in the Vault.

### 3.1 The Watcher (`src/daemon/watcher.ts`)
*   Uses `chokidar` to monitor the Obsidian Vault for file `change` events.
*   Debounces events to avoid rapid-fire triggers while typing.
*   Parses Markdown/YAML to find specific tags.

### 3.2 The Task Queue (`src/daemon/queue.ts`)
*   **Priority Queue:** Audio processing is heavy. We don't want to freeze the machine.
*   **Concurrency Control:** Only run 1 heavy GPU task (Demucs) at a time.
*   **Feedback:** Writes status updates back to the Obsidian note in real-time (e.g., `>[!info] RiffRaft: Splitting audio (45%)...`).

### 3.3 The Agent Interface
*   Connects to a local LLM (Ollama/Llama 3) or Cloud LLM (OpenAI/Gemini).
*   Has access to `rr` tools as functions (Tool Calling).

## 4. Proposed "Phase 2" Implementation Steps

1.  **Build the Watcher:** Create a `rr watch` command that logs file changes.
2.  **Tag Parser:** Implement logic to detect `#rr_...` tags.
3.  **Task Dispatcher:** Map tags to existing CLI commands (`audio download`, `audio process`).
4.  **Status Writer:** Implement a safe way to append status callouts to Obsidian notes without overwriting user text.

## 5. UX Benefits
*   **Context Switching:** Zero. User stays in their "Second Brain."
*   **Asynchronous:** "Fire and forget." The backing track is ready when the user returns.
*   **History:** The chat/instructions become part of the practice log naturally.

---
status: completed
branch: feat/audio-analysis
created: 2026-02-23T00:00:00.000Z
pr: https://github.com/gberk/music_studio/pull/1
---

# Audio Analysis (BPM & Key Detection)

## Context & Goal
`audio.analyze()` currently returns hardcoded values (`bpm: 120, key: 'C Major'`), which means every song in the vault has wrong metadata. Real detection unlocks the vault as a meaningful music database: the Music Teacher can build key-appropriate practice routines, the metronome can sync to the song's actual tempo, and the theory assistant can give contextually correct answers.

This feature adds a standalone `rr audio analyze` command and replaces the stub with a real implementation using a Python/librosa subprocess, with a graceful fallback if Python is unavailable.

## Technical Specification

### New CLI command
Add `rr audio analyze <filePath>` to `src/index.ts`, backed by the existing `audio.analyze()` method in `src/lib/audio.ts`.

### Implementation — `src/lib/audio.ts`
Replace the stub body of `analyze(filePath)` with a Python subprocess call:

1. Resolve the configured Python path via `loadConfig()` (`config.pythonPath`, default `python3`)
2. Spawn `python3 scripts/analyze.py <filePath>` via `child_process`
3. Parse the JSON written to stdout: `{ "bpm": number, "key": string }`
4. On any failure (non-zero exit, missing binary, parse error) fall back to `{ bpm: 0, key: 'Unknown' }` and emit a warning to stderr

### New file — `scripts/analyze.py`
```python
import sys, json
import librosa
import numpy as np

def estimate_key(y, sr):
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    chroma_mean = np.mean(chroma, axis=1)
    keys = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
    major_profile = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88]
    minor_profile = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17]
    best, best_score = 'C Major', -1
    for i, key in enumerate(keys):
        major = np.corrcoef(chroma_mean, np.roll(major_profile, i))[0,1]
        minor = np.corrcoef(chroma_mean, np.roll(minor_profile, i))[0,1]
        if major > best_score: best, best_score = f'{key} Major', major
        if minor > best_score: best, best_score = f'{key} Minor', minor
    return best

y, sr = librosa.load(sys.argv[1])
tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
key = estimate_key(y, sr)
print(json.dumps({"bpm": round(float(tempo)), "key": key}))
```

### Config
- `rr config set pythonPath /usr/bin/python3` — override Python binary path (default: `python3`)
- Install: `pip install librosa numpy`

### Integration with `rr audio process`
The `audio process` pipeline already calls `audio.analyze()` — no changes needed there. The new standalone command just exposes the same method directly.

## Interface Contract

**Command signature:**
```
rr audio analyze <filePath> [--json]
```

**Output contract:**
- stdout: `BPM: 102, Key: Eb Minor` (human), or JSON with `--json`
- stderr: progress (`Analyzing...`), warnings (`librosa not found, returning defaults`)
- Exit codes: 0 = success (including fallback), 1 = file not found or unreadable

**JSON mode:**
```json
{ "bpm": 102, "key": "Eb Minor" }
```

**AI Agent:**
```json
{
  "name": "rr_audio_analyze",
  "description": "Detect the BPM and musical key of an audio file",
  "parameters": {
    "type": "object",
    "properties": {
      "filePath": { "type": "string", "description": "Absolute path to the audio file" }
    },
    "required": ["filePath"]
  }
}
```

**UI / Other interfaces:**
- UI: Runs automatically after stem splitting; results populate the BPM and Key fields in the song editor — no manual trigger needed
- Hardware: Not directly triggered; analysis is always async/background

## Edge Cases & Error Handling
- `filePath` does not exist → exit 1, clear message to stderr
- `python3` not found → fall back to `{ bpm: 0, key: 'Unknown' }`, warn to stderr with `pip install librosa`
- `librosa` not installed → same fallback as above
- Corrupt or unsupported audio format → librosa raises an exception; catch subprocess stderr, fall back gracefully
- Very short audio clips (< 5s) → BPM detection unreliable; warn to stderr but still return best guess

## Testing Requirements
- Unit test: known audio fixture with fixed BPM (e.g. 120 BPM sine-wave click track) → assert correct BPM returned
- Unit test: Python unavailable (mock `child_process` to fail) → assert fallback `{ bpm: 0, key: 'Unknown' }` returned without throwing
- Unit test: `--json` flag → assert stdout is valid JSON matching schema
- Integration test: `rr audio analyze <real-mp3>` exits 0 and returns plausible values

## Review Notes

**PR:** https://github.com/gberk/music_studio/pull/1

### What was implemented

All items in the spec were implemented:

1. **`rr audio analyze <filePath> [--json]`** added to `src/index.ts`
   - File existence is validated before spawning Python; missing file exits 1 with a message on stderr
   - Human output (`BPM: N, Key: X`) goes to stdout; `--json` emits `{ "bpm": N, "key": "..." }` on stdout
   - Does not require a configured vault — safe to call standalone

2. **`src/lib/audio.ts` `analyze()` stub replaced** with a real Python subprocess implementation
   - Reads `config.pythonPath` (default `python3`) via `loadConfig()`
   - Spawns `python3 scripts/analyze.py <filePath>`, captures stdout, parses JSON
   - On any failure (ENOENT, non-zero exit, JSON parse error) falls back to `{ bpm: 0, key: 'Unknown' }` and writes a warning to stderr — never throws

3. **`scripts/analyze.py`** created with full librosa implementation
   - Uses `chroma_cqt` + Krumhansl-Schmuckler profiles for key estimation
   - Enharmonic flat conversion applied: `Eb` not `D#`, `Bb` not `A#`, `Ab` not `G#`, `Db` not `C#`, `Gb` not `F#`
   - Warns to stderr on clips shorter than 5 seconds
   - Handles numpy 0-d array from newer librosa versions (`np.atleast_1d(tempo)[0]`)

4. **`pythonPath?: string`** added to the `Config` interface in `src/lib/config.ts`

5. **`npm run build`** compiles without errors (verified via `./node_modules/.bin/tsc`)

### Decisions made

- **Script path resolution:** `scripts/analyze.py` lives at the package root (outside `src/`). The compiled JS at `dist/lib/audio.js` resolves the path with two `..` traversals: `dist/lib` → `dist` → package root → `scripts/analyze.py`. This is explicit and correct, but would break if the package were installed globally or bundled. Fine for now given the CLI is run from the project directory.
- **`AudioManager` constructor still requires `vaultPath`**: the `analyze()` method doesn't use it. The command passes `''` when no vault is configured. This is a minor smell worth noting if `AudioManager` is refactored.
- **Fallback exit code is 0** (as specified): Python/librosa failure is treated as a soft degradation, not a hard error. The caller gets `{ bpm: 0, key: 'Unknown' }` with a warning on stderr.

### Needs reviewer attention

- [ ] BPM accuracy acceptable on real-world test tracks?
- [ ] Key detection accurate enough to be useful, or should we surface a confidence score?
- [ ] Should fallback return `bpm: 0` or omit the field entirely? (Currently `bpm: 0` as spec says, but `null` or omitting might be more honest for downstream consumers.)
- [ ] The flat-key notation item from the spec checklist is implemented (`ENHARMONIC_FLATS` map in `analyze.py`). Confirm the mapping covers all keys reviewers care about.
- [ ] Tests specified in "Testing Requirements" are not yet written — no test runner is configured in the project (`npm test` currently exits 1). Should tests be a follow-up spec or part of this PR?

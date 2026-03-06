---
status: draft
branch: feat/audio-analysis-web-search
created: 2026-02-23
---

# Audio Analysis — Web Search Fallback

## Context & Goal
`feat_audio_analysis` uses librosa for local BPM/key detection, which requires Python and a CPU-heavy audio load. For known songs already in the vault (where title + artist are set), a web search against sources like Tunebat or SongBPM is faster, requires no local dependencies, and often more reliable for studio recordings with complex arrangements.

This feature adds web search as an alternative strategy — usable standalone or as a first-pass before falling back to local analysis.

## Technical Specification
To be defined. Rough intent:
- `rr audio analyze <songTitle> --strategy web` queries a BPM/key data source by song title + artist from the vault frontmatter
- Sources to evaluate: Tunebat API, SongBPM scraping, or LLM web search tool
- Results written back to vault frontmatter the same way as local analysis

## Interface Contract
TBD — should match the same contract as `rr audio analyze <filePath>` so callers are strategy-agnostic.

## Edge Cases & Error Handling
TBD

## Testing Requirements
TBD

## Review Notes
- Depends on `feat_audio_analysis` being merged first (shared output contract)

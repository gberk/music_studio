---
status: draft
branch: bug/webm-video-download
created: 2026-02-23
---

# Bug: WebM Video Files Downloading to Inbox

## Context & Goal
`rr audio download` is saving full video files (`.webm`, `.mp4.webm`) to Inbox alongside or instead of audio-only files. Only audio should ever land in Inbox — video files are large, unneeded, and clutter the vault.

## Observed Behaviour
Files like `tompetty.mp4.webm`, `against_search.mp4.webm`, and `White Denim - Bess St..webm` are appearing in `Inbox/` next to the expected `.mp3` files.

## Expected Behaviour
`yt-dlp` should extract audio only. No `.webm` or `.mp4` containers should be written to disk at any point during the pipeline.

## Technical Specification
- Audit the `yt-dlp` flags passed in `audio.ts` — ensure `-x` / `--extract-audio` and `--audio-format mp3` (or equivalent) are set
- Check whether yt-dlp is downloading the video first and converting, leaving the intermediate file behind — if so, add `--no-keep-video` / `--no-part` flags as appropriate
- If a format selection string is being used (e.g. `bestaudio`), confirm it isn't resolving to a muxed video stream
- After the fix, any `.webm` / `.mp4` / `.mp4.webm` files already in Inbox should be cleaned up — consider a one-time `rr inbox clean --dry-run` or manual delete

## Edge Cases & Error Handling
- URL that only has video streams (no audio-only available) → fail with a clear error rather than silently downloading video
- Partially downloaded `.part` files → yt-dlp should clean these up on success; verify they're not left behind on failure

## Testing Requirements
- Mock yt-dlp invocation; assert the exact flags passed include audio-extraction options
- Assert no `.webm` or `.mp4` file exists in Inbox after a successful download

---
created: 2026-03-20
---

# Fix: `rr rig` success messages should go to stderr

## Problem

The `specs/rig.md` specification intentionally routes all success confirmation messages to
stderr, keeping stdout empty except for `rr rig list` (which outputs data meant to be piped
or parsed). This allows callers to do `rr rig backup | other-command` without capturing
confirmation noise.

The current implementation writes success messages to stdout instead of stderr on five
commands:

| Command | Current (wrong) | Specified (correct) |
|---|---|---|
| `rr rig load` | `stdout: Loaded: <name>` | `stderr: Loaded: <name>` |
| `rr rig backup` | `stdout: ✓ <name> → <path>` | `stderr: ✓ <name> → <path>` |
| `rr rig push` | `stdout: Pushed: <name> → <path> (id: <id>)` | `stderr: Pushed: ...` |
| `rr rig delete` | `stdout: Deleted: <name>` | `stderr: Deleted: <name>` |
| `rr rig rename` | `stdout: Renamed: <name> → <new-name>` | `stderr: Renamed: ...` |

`rr rig list` correctly uses stdout and must not be changed.

## Intended Behavior

Change the five affected commands in `src/lib/rig.ts` to write their success lines to
`process.stderr` instead of `process.stdout`. No other changes to message content or format.

`rr rig list` is unaffected — its numbered output remains on stdout.

## Out of Scope

- Changing message format or content
- Adding or removing any messages
- Any other commands outside `src/lib/rig.ts`

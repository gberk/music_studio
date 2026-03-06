---
status: draft
branch: feat/guitar-tech
created: 2026-02-23
---

# Guitar Tech — Headrush Core Integration

## Context & Goal
The Headrush Core pedal exposes a local HTTP API. The `rr rig` command suite lets the user (or Runtime Agent) load presets, edit parameters, and generate new rigs from natural language descriptions — all without touching the pedal. This closes the loop between the vault (which stores Rig snapshots) and the hardware on the floor.

## Technical Specification

- **Module:** `src/lib/guitar.ts` (new file — replaces stub in `src/index.ts`)
- **Config:** `rr config set headrushIp 192.168.x.x`

### Commands
```bash
rr rig list                          # List all presets on the device
rr rig load <name|index>             # Switch active preset
rr rig edit <param> <value>          # Set a block parameter (e.g., gain, delay_time)
rr rig backup                        # Pull all rigs → Rigs/ as JSON snapshots
rr rig generate "<description>"      # LLM generates a rig config from natural language
```

### Headrush HTTP API
- Base URL: `http://{headrushIp}/api/v1`
- Endpoints (to be confirmed via API discovery):
  - `GET /presets` — list all rigs
  - `POST /presets/load` `{ "index": n }` — load preset
  - `PATCH /presets/active/blocks/{blockId}` `{ "param": value }` — edit parameter
  - `GET /presets/{id}/export` — download rig file

### Vault Integration
- `rr rig backup` saves each rig as `Rigs/{RigName}.json` with frontmatter:
  ```yaml
  type: rig
  name: "Mayer Clean"
  device: "Headrush Core"
  backed_up: YYYY-MM-DD
  ```
- Songs reference rigs via `defaults.preferred_rig: "[[Mayer Clean]]"`
- `rr play <songTitle>` can optionally auto-load the preferred rig at session start

### Rig Generation
- `rr rig generate "warm tube overdrive with slapback delay"` sends description + rig schema to LLM
- LLM returns a structured rig config which is POSTed to the device and saved to vault

## Agent Skill Specification
```json
{
  "name": "rr_rig_load",
  "description": "Load a guitar rig preset on the Headrush Core by name",
  "parameters": {
    "name": { "type": "string", "description": "Preset name as stored in the vault" }
  }
}
```

## Edge Cases & Error Handling
- Headrush not reachable (wrong IP, not on network) → clear error with current configured IP
- Unknown preset name → list available presets as suggestions
- API shape unknown until device is on network → implement with discoverable/configurable endpoint paths

## Testing Requirements
- Mock HTTP server for API responses
- Test backup serialization to vault format
- Test LLM rig generation prompt construction

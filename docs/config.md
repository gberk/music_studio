# Config

```
rr config set <key> <value>
rr config show
```

## Config File

Location: `~/.config/riffraft/config.json`

The file is created by `rr vault init` or `rr config set`. It is a JSON object. If the file does not exist when a command reads it, the command either exits with an error or treats config as empty (depending on the command).

## `rr config set <key> <value>`

Writes a single key-value pair into the config file.

**Arguments:**
- `<key>` — any string; no validation of key names is performed
- `<value>` — any string; stored as-is

**stdout:** nothing

**stderr:** `Configured <key> = <value>`

**Exit codes:**
- 0 — success

**Notes:**
- If the config file does not exist, it is created with `vaultPath: ""` as a base and then the new key is merged in.
- Existing keys not mentioned in the command are preserved.
- Common keys: `vaultPath`, `demucsPath`, `ffmpegPath`, `pythonPath`, `headrushIp`.

**Example:**
```
rr config set ffmpegPath /usr/local/bin/ffmpeg
```

## `rr config show`

Prints the full contents of the config file to stdout as pretty-printed JSON.

**stdout:** JSON object with 2-space indentation

**stderr:** nothing

**Exit codes:**
- 0 — success (including when the config file does not exist; prints `null`)

**Example output:**
```json
{
  "vaultPath": "/home/user/Music/vault",
  "demucsPath": "demucs",
  "ffmpegPath": "ffmpeg",
  "pythonPath": "python3"
}
```

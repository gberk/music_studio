# Vault

```
rr vault init <path>
rr vault new-song [--artist <artist>] <title>
rr vault migrate [--dry-run]
rr vault session
```

The vault is an Obsidian-compatible directory of Markdown files. Vault commands create and manage the directory structure and note files. See [data-model.md](data-model.md) for the note schemas.

## `rr vault init <path>`

Initializes a vault directory and registers it in the config file.

**Arguments:**
- `<path>` — path to the vault directory (resolved to absolute path)

**stdout:** absolute path of the vault

**stderr:** `Initializing vault at <path>...`

**Exit codes:**
- 0 — success

**Side effects:**
- Creates the following subdirectories if they do not exist:
  ```
  .riffraft/templates/
  .riffraft/backups/
  Inbox/
  Notes/
  Songs/
  Sessions/
  Rigs/
  Assets/Audio/
  Assets/Visuals/
  Assets/Recordings/
  ```
- Creates `.riffraft/templates/song.md` if it does not exist
- Creates `.riffraft/templates/session.md` if it does not exist
- Writes `vaultPath` to `~/.config/riffraft/config.json`

Running `init` on a directory that already has a vault is safe; existing files and subdirectories are not modified.

## `rr vault new-song [--artist <artist>] <title>`

Creates a new song note from the song template.

**Arguments:**
- `<title>` — song title; stored verbatim in frontmatter; special characters are replaced with underscores in the filename

**Options:**
- `--artist <artist>` — artist name; defaults to `"Unknown"` if not provided

**stdout:** absolute path of the created song note

**stderr:** nothing (on success)

**Exit codes:**
- 0 — success
- 1 — config not found

**Side effects:**
- Creates `Songs/{Title}.md` where the filename is derived from the title with `[^a-z0-9]` characters replaced by underscores
- Writes flat frontmatter with all fields initialized to defaults (bpm: 0, key: "", tuning: "", mastery: 1, default_speed: 1.0, etc.)
- Assigns a new UUID to the `id` field
- Sets `last_practiced` to today's date

**Notes:**
- Does not check for duplicate titles; calling `new-song` with the same title twice creates two files (the second overwrites the first since the filename is deterministic).

## `rr vault migrate [--dry-run]`

Migrates all song notes in the vault from the old nested frontmatter schema to the flat schema.

**Options:**
- `--dry-run` — print what would change without writing any files

**stdout:**
- Without `--dry-run`: absolute path of each rewritten file (one per line)
- With `--dry-run`: for each song that needs migration, a line `would rewrite: <path>` followed by a unified diff of the frontmatter changes

**stderr:**
- For each song that is already flat: `skip: <path> (already flat)`
- For each error: `error: <path>: <message>`

**Exit codes:**
- 0 — success (all songs processed, or no songs need migration)
- 1 — one or more songs failed to migrate

**Side effects (without `--dry-run`):**
- Creates backup directory `.riffraft/backups/YYYY-MM-DD/` before writing
- Copies each song file to the backup directory before rewriting it
- Rewrites each song file with flat frontmatter in place

### Diff output format

In dry-run mode, the diff shows individual key changes:

```
would rewrite: /path/to/Songs/Song_Title.md
- meta: {"bpm":120,"key":"A minor"}
+ bpm: 120
+ key: A minor
- files: {"full_mix":"Inbox/raw.mp3","backing":"Assets/Audio/htdemucs_6s/Song/backing.mp3"}
+ full_mix: Inbox/raw.mp3
+ backing: Assets/Audio/htdemucs_6s/Song/backing.mp3
- defaults: {"preferred_rig":"Clean","speed":1,"transpose":0}
+ preferred_rig: Clean
+ default_speed: 1
+ default_transpose: 0
- state: {"last_practiced":"2024-01-15","mastery":3}
+ last_practiced: 2024-01-15
+ mastery: 3
```

Lines prefixed with `-` are keys being removed; lines prefixed with `+` are keys being added or replacing the removed keys.

### Idempotency

Songs already in the flat schema are skipped (no backup is created for them). Running `migrate` twice has no effect beyond the first run.

## `rr vault session`

Creates today's practice session note, or returns the path to an existing one.

**stdout:** absolute path of the session note

**stderr:** nothing (on success)

**Exit codes:**
- 0 — success
- 1 — config not found

**Side effects:**
- Creates `Sessions/YYYY-MM-DD.md` if it does not exist today
- If the session note for today already exists, the command returns its path without modifying it

**Notes:**
- The session template initializes the note with a nested `snapshot:` block. Once `rr playback status` is called, the frontmatter is updated with flat keys that replace the nested snapshot. See [data-model.md](data-model.md) for the final flat schema.

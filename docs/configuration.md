# Configuration

LeakFence separates settings that are safe to commit from identity terms that must remain local.

## Public project configuration

`.leakfence.json` is read from the scan root unless `--config` supplies another path.

```json
{
  "version": 1,
  "ignore": ["generated/public-fixtures/**"],
  "allow": [
    {
      "rule": "LF103",
      "path": "docs/network-example.md"
    }
  ],
  "maxFileSizeBytes": 2097152,
  "archive": {
    "maxEntries": 500,
    "maxEntryBytes": 5242880,
    "maxTotalBytes": 20971520
  }
}
```

### `ignore`

Paths excluded from collection. Patterns use `/` on every operating system and support `*`, `**`, and `?`.

Do not broadly ignore logs, archives, or generated output merely to make a scan pass. Those files frequently contain the information LeakFence is intended to catch.

### `allow`

Each entry suppresses one rule for matching paths. Use `"rule": "*"` only when the complete file is intentionally outside the scanner's scope.

An allowance never contains the matched value. Keep patterns narrow and review them like security exceptions.

### File and archive limits

`maxFileSizeBytes` controls ordinary files. ZIP-based formats use separate limits after compression. A file that exceeds a limit produces a finding rather than silently passing.

All limits must be integers. Byte limits may range from 1,024 through 268,435,456 bytes, `archive.maxEntries` may range from 1 through 10,000, and `archive.maxEntryBytes` cannot exceed `archive.maxTotalBytes`. These bounds prevent a committed configuration change from turning a scan into an unbounded memory operation.

## Private configuration

Run:

```bash
leakfence init .
```

In a Git repository, private terms are written to `.git/info/leakfence-private.json`:

```json
{
  "privateTerms": ["private identity term"]
}
```

Git never tracks `.git/info`. The file is also created with restrictive permissions where the operating system supports them.

Outside a Git repository, the private configuration is stored in the standard user configuration directory:

- Windows: `%APPDATA%\LeakFence\config.json`
- macOS and Linux: `$XDG_CONFIG_HOME/leakfence/config.json` or `~/.config/leakfence/config.json`

## CI private terms

Set `LEAKFENCE_PRIVATE_TERMS` through the CI platform's protected secret feature. Separate terms with semicolons or new lines.

Do not place the values directly in a workflow, command line, issue, or report.

<p align="center">
  <img src="assets/leakfence-logo.svg" width="104" alt="LeakFence shield logo">
</p>

<h1 align="center">LeakFence</h1>

<p align="center"><strong>Catch private information before it becomes public.</strong></p>

<p align="center">
  <a href="https://github.com/RepoEnjoyer/LeakFence/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/RepoEnjoyer/LeakFence/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Node 20 or newer" src="https://img.shields.io/badge/node-%3E%3D20-5fa04e">
  <img alt="No runtime dependencies" src="https://img.shields.io/badge/runtime_dependencies-0-5c7cfa">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-8b5cf6"></a>
</p>

LeakFence is a local privacy and credential scanner for source repositories. It looks for identity leaks, personal information, tokens, risky files, Git author details, and private metadata inside common Office documents and ZIP archives.

Matched values are never printed in terminal, JSON, SARIF, or GitHub reports.

## Why this exists

Secret scanners are good at finding access keys. They often do less to protect a developer's identity. A repository can reveal a legal name through package metadata, a personal email through Git configuration, a local username through an error log, or an Office author field hidden inside a document.

LeakFence adds a privacy-focused preflight before code becomes public.

## What it detects

- Locally configured names, addresses, usernames, and identity terms
- Personal email addresses and likely phone numbers
- Windows, macOS, and Linux home-directory paths
- Labelled geographic coordinates and non-documentation IP addresses
- Payment-card numbers and structured government identifiers
- GitHub, AWS, Slack, Google, OpenAI-style, and Discord credentials
- Private keys, embedded passwords, and credential-bearing connection strings
- Risky files such as `.env`, private keys, password vaults, databases, backups, and dumps
- Personal package-author metadata
- Current Git identity and optional historical commit identities
- Text and metadata inside ZIP, DOCX, XLSX, PPTX, and OpenDocument archives
- Oversized or unsafe files that could not be completely inspected

See the [complete rule reference](docs/rules.md).

## Privacy guarantees

- Scans run locally.
- LeakFence has no analytics, account system, telemetry, or network client.
- Matched values are discarded after a one-way internal fingerprint is created for deduplication.
- Reports include only the rule, severity, safe path, location, explanation, and fix.
- Private identity terms are stored under `.git/info`, which Git never tracks.
- A committed `.leakfence.json` file is rejected if private terms are placed inside it.
- Archive expansion is bounded to reduce ZIP-bomb and memory-exhaustion risks.

Read the [privacy and threat model](docs/privacy-model.md) for limitations and design details.

## Requirements

- Node.js 20 or newer
- Git is optional for ordinary folder scans and required for staged, identity, history, and hook features

There are no runtime package dependencies.

## Quick start

Clone LeakFence and run it against a project:

```bash
git clone https://github.com/RepoEnjoyer/LeakFence.git
cd LeakFence
node bin/leakfence.js scan /path/to/project
```

To make the `leakfence` command available locally during development:

```bash
npm link
leakfence scan /path/to/project
```

Example output:

```text
LEAKFENCE
Private-data preflight for public code

Scanned 42 files in 31 ms (git-aware)
2 findings:

HIGH LF102  Local home-directory path detected
  logs/build.txt:18:9
  A Windows, macOS, or Linux home path may reveal a local account name.
  Fix: Replace the path with a relative path or a neutral placeholder.

MEDIUM LF100  Personal email address detected
  package.json:12:16
  An email address that is not a recognized example or GitHub noreply address appears here.
  Fix: Use a public role address, a GitHub noreply address, or remove the email.

Matched values are intentionally redacted from all reports.
```

## Protect a repository with private terms

Initialize LeakFence inside the repository you want to protect:

```bash
leakfence init /path/to/project --hook
```

This creates:

- `.leakfence.json`: safe public settings that may be committed
- `.git/info/leakfence-private.json`: private terms that Git cannot track
- A managed pre-commit block that scans staged files before each commit

Open the private file and add any identity terms that must never appear publicly:

```json
{
  "privateTerms": [
    "private identity term",
    "private address fragment"
  ]
}
```

Do not place private terms in `.leakfence.json`. LeakFence deliberately refuses to load a public configuration containing them.

## Scan modes

```bash
# Git-tracked and untracked files, respecting .gitignore
leakfence scan .

# Only files staged for the next commit
leakfence scan . --staged

# Everything in the folder except configured ignores
leakfence scan . --all-files

# Include up to 500 historical Git commits
leakfence scan . --history

# Scan a non-Git folder
leakfence scan ./export --all-files --no-git
```

Staged mode reads the exact blobs in Git's index. Unstaged working-tree edits cannot hide a secret that is about to be committed or create a false finding for content that is not staged.

## Failure thresholds

LeakFence returns exit code `1` when a finding meets the selected threshold. Operational errors return `2`.

```bash
leakfence scan . --fail-on medium
leakfence scan . --fail-on critical
leakfence scan . --fail-on never
```

The default is `high`, which blocks critical and high-severity findings.

## Redacted report formats

```bash
leakfence scan . --format pretty
leakfence scan . --format json --output leakfence.json
leakfence scan . --format sarif --output leakfence.sarif
leakfence scan . --format github
```

All formats intentionally omit the matched value.

## Use as a GitHub Action

Create `.github/workflows/leakfence.yml` in the repository being protected:

```yaml
name: LeakFence

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: RepoEnjoyer/LeakFence@v1
        env:
          LEAKFENCE_PRIVATE_TERMS: ${{ secrets.LEAKFENCE_PRIVATE_TERMS }}
        with:
          fail-on: high
          history: false
```

Store CI-only private terms in a GitHub Actions secret separated by semicolons or new lines. Never write them directly into the workflow. See the [GitHub Action guide](docs/github-action.md).

## Configuration

Public `.leakfence.json` example:

```json
{
  "version": 1,
  "ignore": [
    "generated/public-fixtures/**"
  ],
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

Allow entries suppress one rule for a specific path pattern. They do not contain or identify the matched value. Use them narrowly and explain false-positive allowances in code review.

See [configuration documentation](docs/configuration.md).

## Pre-commit hook management

```bash
leakfence hook install /path/to/project
leakfence hook uninstall /path/to/project
```

LeakFence adds a clearly marked block and preserves an existing pre-commit hook. Removing LeakFence removes only its managed block.

## Development

```bash
npm test
npm run check
npm run scan
```

The test suite covers redaction, rule accuracy, archive traversal and size limits, Office metadata, configuration isolation, Git hook preservation, report formats, and CLI exit behaviour.

## Responsible use and limitations

LeakFence is a defensive preflight tool. It cannot prove that a repository contains no private information, understand every binary format, or replace credential rotation, Git-history cleanup, code review, or an organizational data-loss prevention program.

If a real secret has already been committed, deleting the current file is not enough. Revoke the credential and remove it from repository history.

## Contributing

Contributions are welcome. Never place real personal information or credentials in an issue, test, screenshot, or pull request. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## Credit

Created for the public by [@RepoEnjoyer](https://github.com/RepoEnjoyer).

## License

[MIT](LICENSE) © 2026 RepoEnjoyer

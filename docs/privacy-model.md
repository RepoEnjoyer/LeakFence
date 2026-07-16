# Privacy and threat model

LeakFence is designed for a specific moment: a developer is preparing code or files for a public Git repository and wants a defensive check for accidental disclosure.

## Protected information

LeakFence looks for three broad categories:

1. Identity information, including locally configured private terms, personal contact details, account paths, coordinates, and author metadata.
2. Credentials, including private keys, tokens, passwords, webhooks, and authenticated connection strings.
3. Risky containers, including environment files, private-key files, password vaults, databases, backups, and archives that cannot be safely inspected.

## Local processing

The scanner contains no HTTP client, analytics package, telemetry system, update checker, or account integration. Files are read from the local filesystem and processed in the current Node.js process.

The optional GitHub Action runs inside the repository's own GitHub Actions job. It does not send findings to a LeakFence service because no such service exists.

## Redaction boundary

Pattern matches are used only to construct an internal one-way fingerprint for deduplication. Public finding objects omit the match. Every reporter receives only the redacted finding fields.

Paths are repository-relative. If a private term appears in a file or archive-entry name, that term is replaced with `[redacted]` before reporting.

LeakFence does not offer a `--show-secrets` option. This is deliberate. CI logs and copied terminal output should remain safe by default.

## Private configuration

Private terms are loaded from, in order:

- The current user's configuration directory
- `.git/info/leakfence-private.json` for the current repository
- `LEAKFENCE_PRIVATE_TERMS`, intended for a protected CI secret

The public `.leakfence.json` configuration may contain ignore and rule/path allowances, but not private terms. Loading stops with an error if private terms are found there.

## Archive safety

ZIP-based formats can cause memory exhaustion through extreme expansion. LeakFence enforces limits for entry count, individual expanded size, and total expanded size. It rejects traversal names and reports encrypted, malformed, truncated, or unsupported entries rather than silently treating them as safe.

Declared and actual expanded sizes must agree. Aggregate accounting uses the content actually produced by decompression, so forged ZIP headers cannot lower the enforced total.

Nested archives stop after two levels.

## Git boundary

A default Git-aware scan inspects tracked and untracked files that are not ignored, plus the current Git identity. Historical identity scanning is explicit because collaborator names and emails can produce findings that require repository-specific judgment.

Staged mode reads file blobs directly from the Git index. It does not substitute the current working-tree version of a partially staged file.

LeakFence does not rewrite Git history or alter Git identity automatically.

## Out of scope

LeakFence cannot:

- Prove the absence of private information
- Understand arbitrary binary or proprietary formats
- Determine whether every phone number, email, or address is public by consent
- Revoke exposed credentials
- Remove data from Git history, forks, caches, releases, or package registries
- Replace human review, organizational DLP, or incident response

When a real credential has been published, revoke it first. History cleanup is a separate containment step.

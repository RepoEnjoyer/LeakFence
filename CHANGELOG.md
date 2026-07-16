# Changelog

All notable changes are documented here.

## 1.0.1 - 2026-07-16

### Security

- Read staged content from the Git index so unstaged edits cannot hide what a pre-commit scan is about to approve
- Redact every detected match from reported file and archive-entry paths, including patterns added outside the original path scrubber
- Reject ZIP entries whose declared and actual sizes disagree and enforce aggregate expansion limits using actual output
- Validate and cap file and archive limits before they reach synchronous readers or decompressors

### Tests

- Added regressions for partially staged files, credential-bearing filenames, forged ZIP metadata, and unsafe configuration limits

## 1.0.0 - 2026-07-15

### Added

- Local privacy, PII, credential, risky-file, and Git identity scanning
- Untracked per-repository private-term configuration
- Redacted pretty, JSON, SARIF, and GitHub annotation reports
- Git-aware, staged, all-files, history, and non-Git scan modes
- Safe ZIP and Office Open XML inspection with expansion limits
- Managed pre-commit hook installation and removal
- Reusable composite GitHub Action
- Multi-platform automated test workflow
- Complete privacy, configuration, rules, action, security, and contribution documentation

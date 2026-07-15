# Contributing to LeakFence

Thank you for improving defensive privacy tooling.

## Non-negotiable privacy rule

Never submit real personal information, credentials, local account paths, document metadata, or production data. This applies to code, tests, commits, issues, screenshots, terminal recordings, and pull requests.

Build synthetic detector values from harmless fragments in tests. This prevents LeakFence from flagging its own source and reduces the chance that a realistic sample is mistaken for live data.

## Development workflow

```bash
npm test
npm run check
npm run scan
```

No dependency installation is currently required because the project uses Node's built-in APIs.

## Rule changes

A new or modified rule should include:

- A stable rule ID and severity rationale
- A redacted message and concrete remediation
- Positive tests
- Negative or placeholder tests
- A self-scan that remains clean
- Documentation in `docs/rules.md`

Detection code must never attach the matched value to a public finding.

## Archive changes

Archive parsing must retain explicit limits for entry count, single-entry expansion, total expansion, nesting depth, and traversal paths. Malformed content must fail safely without exposing entry data.

## Pull requests

Keep changes focused. Explain the privacy or security problem, user impact, validation, and any false-positive trade-offs. Complete the pull request privacy checklist before requesting review.

By contributing, you agree that your work will be released under the MIT License.

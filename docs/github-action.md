# GitHub Action guide

LeakFence can annotate pull requests and fail a workflow without printing matched values.

## Basic workflow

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
        with:
          fail-on: high
```

`fetch-depth: 0` is only necessary when `history: true` is enabled, but using it keeps that option available.

## Inputs

| Input | Default | Purpose |
| --- | --- | --- |
| `path` | `.` | Repository-relative scan root |
| `fail-on` | `high` | Minimum failing severity |
| `history` | `false` | Scan up to 500 commits for author identities |
| `all-files` | `false` | Scan the filesystem instead of Git-selected files |

## Private terms

Create an Actions secret named `LEAKFENCE_PRIVATE_TERMS`, then pass it as an environment variable:

```yaml
- uses: RepoEnjoyer/LeakFence@v1
  env:
    LEAKFENCE_PRIVATE_TERMS: ${{ secrets.LEAKFENCE_PRIVATE_TERMS }}
```

Use semicolons or new lines between terms. The action never prints the variable or the values it matches.

Be cautious with workflows triggered from forks. GitHub does not normally provide repository secrets to untrusted fork pull requests. Keep that boundary rather than introducing a less protected fallback.

## Permissions

LeakFence needs only `contents: read`. It emits workflow annotations using standard command output and does not require write access.

## Pinning

For stable use, pin the action to a release tag such as `@v1` or a full commit SHA. Use `@main` only when intentionally testing unreleased changes.

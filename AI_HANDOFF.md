# AI handoff notes

## Project identity

LeakFence is a privacy-first, dependency-free Node.js scanner maintained publicly as `@RepoEnjoyer`. Keep public credit limited to that handle. Do not add personal names, private email addresses, local usernames, real credentials, or identifying fixture data anywhere in the repository.

## Current release state

Version 1.0.1 hardens the security boundary in four places:

- `--staged` reads blobs from the Git index, not the working tree.
- Matches found in file or archive-entry names are removed from every reported path.
- ZIP expansion checks compare declared sizes with actual output and account against the actual total.
- Public file and archive limits are type checked and bounded before scanning begins.

The regression suite constructs sensitive-looking values at runtime so LeakFence can safely scan its own source tree.

## Design constraints to preserve

- Never add a flag that prints matched values.
- Keep findings serializable without `sourcePath`, `evidenceKey`, or raw evidence.
- Keep private terms in `.git/info/leakfence-private.json`, the user config directory, or a protected environment variable.
- Treat files that cannot be fully inspected as findings instead of silently passing them.
- Keep archive recursion and memory use explicitly bounded.
- Preserve existing hooks when installing or uninstalling the managed pre-commit block.
- Keep runtime dependencies at zero unless there is a compelling, reviewed security reason to change that.

## Good next improvements

1. Add streaming text inspection so trusted users can scan larger ordinary files without reading them into one buffer.
2. Add optional entropy-based detection with careful false-positive tests and no evidence output.
3. Add safe detectors for more provider-specific token formats, with each fixture assembled from fragments.
4. Exercise staged scanning for unusual Unicode names, symlinks, and Git submodules on all CI operating systems.
5. Centralize the version value so `package.json`, CLI output, and reports cannot drift.

## Validation before any commit

Run:

```bash
npm test
npm run check
npm run scan
npm pack --dry-run
```

Then inspect `git diff --check`, the complete staged diff, and the Git author identity. The committed identity should remain the public `RepoEnjoyer` identity.

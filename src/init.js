import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { repoPrivateConfigPath, userPrivateConfigPath } from "./config.js";
import { getGitDirectory } from "./git.js";

const START_MARKER = "# >>> LeakFence managed block >>>";
const END_MARKER = "# <<< LeakFence managed block <<<";

const PUBLIC_CONFIG = {
  version: 1,
  ignore: [],
  allow: [],
  maxFileSizeBytes: 2_097_152,
  archive: {
    maxEntries: 500,
    maxEntryBytes: 5_242_880,
    maxTotalBytes: 20_971_520,
  },
};

const PRIVATE_CONFIG = {
  privateTerms: [],
  note: "Add names, addresses, usernames, or other identity terms here. This file is never tracked by Git.",
};

function writeJsonIfMissing(filePath, value, mode) {
  if (existsSync(filePath)) return false;
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, { mode });
  if (mode) chmodSync(filePath, mode);
  return true;
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}

export function initializeProject(root, options = {}) {
  const projectRoot = resolve(root);
  const actions = [];
  const publicPath = join(projectRoot, ".leakfence.json");
  if (writeJsonIfMissing(publicPath, PUBLIC_CONFIG, 0o644)) actions.push(`Created ${publicPath}`);
  else actions.push(`Kept existing ${publicPath}`);

  const privatePath = repoPrivateConfigPath(projectRoot) ?? userPrivateConfigPath(options.environment ?? process.env);
  if (writeJsonIfMissing(privatePath, PRIVATE_CONFIG, 0o600)) actions.push(`Created private configuration at ${privatePath}`);
  else actions.push(`Kept existing private configuration at ${privatePath}`);

  if (options.hook) actions.push(installHook(projectRoot, options.entryPath));
  return { publicPath, privatePath, actions };
}

export function installHook(root, entryPath) {
  const gitDirectory = getGitDirectory(root);
  if (!gitDirectory) throw new Error("A Git repository is required to install the pre-commit hook");
  const hookPath = join(gitDirectory, "hooks", "pre-commit");
  mkdirSync(dirname(hookPath), { recursive: true });
  const existing = existsSync(hookPath) ? readFileSync(hookPath, "utf8") : "#!/bin/sh\n";
  if (existing.includes(START_MARKER)) return `LeakFence hook already installed at ${hookPath}`;

  const executable = resolve(entryPath);
  const block = [
    START_MARKER,
    `node ${shellQuote(executable)} scan . --staged --fail-on high`,
    "leakfence_status=$?",
    "if [ \"$leakfence_status\" -ne 0 ]; then",
    "  echo \"LeakFence blocked this commit. Resolve high-severity findings and try again.\"",
    "  exit \"$leakfence_status\"",
    "fi",
    END_MARKER,
  ].join("\n");
  writeFileSync(hookPath, `${existing.trimEnd()}\n\n${block}\n`, { mode: 0o755 });
  chmodSync(hookPath, 0o755);
  return `Installed LeakFence pre-commit hook at ${hookPath}`;
}

export function uninstallHook(root) {
  const gitDirectory = getGitDirectory(root);
  if (!gitDirectory) throw new Error("A Git repository is required to remove the pre-commit hook");
  const hookPath = join(gitDirectory, "hooks", "pre-commit");
  if (!existsSync(hookPath)) return "No pre-commit hook was installed";
  const existing = readFileSync(hookPath, "utf8");
  const start = existing.indexOf(START_MARKER);
  const end = existing.indexOf(END_MARKER);
  if (start === -1 || end === -1 || end < start) return "The pre-commit hook is not managed by LeakFence";
  const updated = `${existing.slice(0, start)}${existing.slice(end + END_MARKER.length)}`.trim();
  if (!updated || updated === "#!/bin/sh") rmSync(hookPath);
  else writeFileSync(hookPath, `${updated}\n`, { mode: 0o755 });
  return `Removed LeakFence from ${hookPath}`;
}

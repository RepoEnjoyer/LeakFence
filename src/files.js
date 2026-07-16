import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

import { matchesAnyGlob, normalizePath } from "./glob.js";
import { getGitRoot, runGit } from "./git.js";

function insideRoot(root, candidate) {
  const path = relative(root, candidate);
  return path === "" || (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

function collectFromGit(projectRoot, gitRoot, staged) {
  const args = staged
    ? ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]
    : ["ls-files", "--cached", "--others", "--exclude-standard", "-z"];
  const output = runGit(gitRoot, args);
  return output.split("\0").filter(Boolean).flatMap((filePath) => {
    const absolute = resolve(gitRoot, filePath);
    if (!insideRoot(projectRoot, absolute)) return [];
    return [normalizePath(relative(projectRoot, absolute))];
  });
}

function walk(root, current, ignore, output) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const absolute = resolve(current, entry.name);
    const relativePath = normalizePath(relative(root, absolute));
    if (matchesAnyGlob(relativePath, ignore) || matchesAnyGlob(`${relativePath}/`, ignore)) continue;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      walk(root, absolute, ignore, output);
    } else if (entry.isFile()) {
      output.push(relativePath);
    }
  }
}

export function collectFiles(root, options = {}) {
  const projectRoot = realpathSync(resolve(root));
  const gitRoot = options.noGit ? null : getGitRoot(projectRoot);
  let candidates;

  if (options.staged) {
    if (!gitRoot) throw new Error("--staged requires a Git repository");
    candidates = collectFromGit(projectRoot, gitRoot, true);
  } else if (!options.allFiles && gitRoot && gitRoot === projectRoot) {
    candidates = collectFromGit(projectRoot, gitRoot, false);
  } else {
    candidates = [];
    walk(projectRoot, projectRoot, options.ignore ?? [], candidates);
  }

  const unique = [...new Set(candidates)].filter((filePath) => {
    if (matchesAnyGlob(filePath, options.ignore ?? [])) return false;
    const absolute = resolve(projectRoot, filePath);
    if (!insideRoot(projectRoot, absolute)) return false;
    if (options.staged) return true;
    try {
      return lstatSync(absolute).isFile();
    } catch {
      return false;
    }
  });

  unique.sort((a, b) => a.localeCompare(b));
  return { root: projectRoot, gitRoot, files: unique };
}

export function isProbablyText(buffer) {
  if (buffer.length === 0) return true;
  const sample = buffer.subarray(0, Math.min(buffer.length, 8_192));
  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 0) return false;
    if (byte < 7 || (byte > 13 && byte < 32)) suspicious += 1;
  }
  return suspicious / sample.length < 0.02;
}

export function extractPrintableMetadata(buffer) {
  const latin = buffer.toString("latin1");
  const asciiRuns = latin.match(/[\x20-\x7e]{6,}/gu) ?? [];
  return asciiRuns.slice(0, 20_000).join("\n");
}

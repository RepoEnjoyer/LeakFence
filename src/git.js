import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

import { createFinding, scanText } from "./rules.js";

export function runGit(root, args, { allowFailure = false } = {}) {
  const result = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error) {
    if (allowFailure) return null;
    throw new Error(`Git is unavailable: ${result.error.message}`);
  }
  if (result.status !== 0) {
    if (allowFailure) return null;
    const detail = String(result.stderr || "Git command failed").trim();
    throw new Error(detail);
  }
  return String(result.stdout ?? "");
}

export function readGitIndexFile(root, filePath, maxBytes) {
  const result = spawnSync("git", ["-C", root, "cat-file", "blob", `:${filePath}`], {
    encoding: null,
    maxBuffer: maxBytes + 1,
    windowsHide: true,
  });
  const output = Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.alloc(0);
  if (result.error?.code === "ENOBUFS" || output.length > maxBytes) {
    return { buffer: null, oversized: true, unreadable: false };
  }
  if (result.error || result.status !== 0) {
    return { buffer: null, oversized: false, unreadable: true };
  }
  return { buffer: Buffer.from(output), oversized: false, unreadable: false };
}

export function getGitRoot(root) {
  const output = runGit(root, ["rev-parse", "--show-toplevel"], { allowFailure: true });
  return output ? resolve(output.trim()) : null;
}

export function getGitDirectory(root) {
  const output = runGit(root, ["rev-parse", "--git-dir"], { allowFailure: true });
  if (!output) return null;
  const gitPath = output.trim();
  return isAbsolute(gitPath) ? gitPath : resolve(root, gitPath);
}

export function currentGitIdentity(root) {
  const name = runGit(root, ["config", "--get", "user.name"], { allowFailure: true })?.trim() ?? "";
  const email = runGit(root, ["config", "--get", "user.email"], { allowFailure: true })?.trim() ?? "";
  return { name, email };
}

function likelyPrivateName(value) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("@") || !/\s/u.test(trimmed)) return false;
  return !/(?:team|group|project|contributors|community|foundation|labs?|bot)$/iu.test(trimmed);
}

export function scanGitIdentity(root, options = {}) {
  const findings = [];
  const identity = currentGitIdentity(root);
  const baseContext = { path: "<git-identity>", sourcePath: "<git-identity>", line: 1, column: 1 };
  if (likelyPrivateName(identity.name)) findings.push(createFinding("LF109", baseContext, identity.name));
  if (identity.name) findings.push(...scanText(identity.name, baseContext, options));
  if (identity.email) findings.push(...scanText(identity.email, baseContext, options));
  return findings;
}

export function scanGitHistory(root, options = {}) {
  const output = runGit(
    root,
    ["log", "--all", "-n", "500", "--format=%H%x09%an%x09%ae%x09%cn%x09%ce"],
    { allowFailure: true },
  );
  if (!output) return [];

  const findings = [];
  for (const row of output.split("\n").filter(Boolean)) {
    const [commit, authorName, authorEmail, committerName, committerEmail] = row.split("\t");
    const context = {
      path: `<git-history:${String(commit).slice(0, 8)}>`,
      sourcePath: "<git-history>",
      line: 1,
      column: 1,
    };
    for (const name of new Set([authorName, committerName])) {
      if (likelyPrivateName(name ?? "")) findings.push(createFinding("LF109", context, name));
      if (name) findings.push(...scanText(name, context, options));
    }
    for (const email of new Set([authorEmail, committerEmail])) {
      if (email) findings.push(...scanText(email, context, options));
    }
  }
  return findings;
}

export function resolveGitFile(root, relativePath) {
  const gitDirectory = getGitDirectory(root);
  if (!gitDirectory) return null;
  const commonDirFile = join(gitDirectory, "commondir");
  if (!existsSync(commonDirFile)) return join(gitDirectory, relativePath);
  const commonPath = readFileSync(commonDirFile, "utf8").trim();
  return join(isAbsolute(commonPath) ? commonPath : resolve(dirname(commonDirFile), commonPath), relativePath);
}

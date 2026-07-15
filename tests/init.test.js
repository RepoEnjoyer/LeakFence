import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { initializeProject, installHook, uninstallHook } from "../src/init.js";

function git(root, args) {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test("init keeps private terms under untracked .git/info", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-init-"));
  git(root, ["init", "-q"]);
  const result = initializeProject(root, { environment: { XDG_CONFIG_HOME: join(root, "user") } });
  assert.equal(result.privatePath.includes(join(".git", "info")), true);
  assert.equal(existsSync(result.privatePath), true);
  assert.deepEqual(JSON.parse(readFileSync(result.privatePath, "utf8")).privateTerms, []);
  const status = git(root, ["status", "--short"]);
  assert.match(status, /\.leakfence\.json/u);
  assert.equal(status.includes("leakfence-private"), false);
});

test("hook installation preserves an existing hook and can be removed", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-hook-"));
  git(root, ["init", "-q"]);
  const hookPath = join(root, ".git", "hooks", "pre-commit");
  writeFileSync(hookPath, "#!/bin/sh\necho existing\n");
  installHook(root, join(process.cwd(), "bin", "leakfence.js"));
  const installed = readFileSync(hookPath, "utf8");
  assert.match(installed, /echo existing/u);
  assert.match(installed, /LeakFence managed block/u);
  uninstallHook(root);
  const removed = readFileSync(hookPath, "utf8");
  assert.match(removed, /echo existing/u);
  assert.equal(removed.includes("LeakFence managed block"), false);
});

test("installed hook blocks a staged high-severity file", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-hook-block-"));
  git(root, ["init", "-q"]);
  git(root, ["config", "user.name", "PublicAlias"]);
  git(root, ["config", "user.email", "12345+public@users.noreply.github.com"]);
  installHook(root, join(process.cwd(), "bin", "leakfence.js"));
  writeFileSync(join(root, ".env"), "PUBLIC_PLACEHOLDER=true\n");
  git(root, ["add", ".env"]);
  const commit = spawnSync("git", ["-C", root, "commit", "-m", "test hook"], { encoding: "utf8" });
  assert.notEqual(commit.status, 0);
  assert.match(`${commit.stdout}\n${commit.stderr}`, /LeakFence blocked this commit/u);
});

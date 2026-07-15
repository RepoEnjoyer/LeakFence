import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const cli = join(process.cwd(), "bin", "leakfence.js");

function run(args, environment = {}) {
  return spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    env: { ...process.env, XDG_CONFIG_HOME: join(tmpdir(), "leakfence-test-config"), ...environment },
  });
}

test("CLI returns one when findings meet the threshold", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-cli-"));
  const email = ["private", "private.test"].join("@");
  writeFileSync(join(root, "contact.txt"), email);
  const result = run(["scan", root, "--all-files", "--no-git", "--format", "json", "--fail-on", "medium"]);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout.includes(email), false);
  assert.equal(JSON.parse(result.stdout).findings[0].ruleId, "LF100");
});

test("CLI returns zero for a clean project", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-clean-"));
  writeFileSync(join(root, "README.md"), "A clean public project.");
  const result = run(["scan", root, "--all-files", "--no-git", "--quiet"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
});

test("CLI rejects incompatible options with exit code two", () => {
  const result = run(["scan", ".", "--staged", "--all-files"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /cannot be used together/u);
});

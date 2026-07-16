import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { loadConfig } from "../src/config.js";

test("public configuration cannot contain private terms", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-config-"));
  const configPath = join(root, ".leakfence.json");
  writeFileSync(configPath, JSON.stringify({ version: 1, privateTerms: ["do-not-store-here"] }));
  assert.throws(() => loadConfig(root, { configPath, environment: { XDG_CONFIG_HOME: join(root, "user") } }), /contains private terms/u);
});

test("environment private terms are split without using commas", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-env-"));
  const environment = {
    XDG_CONFIG_HOME: join(root, "user"),
    LEAKFENCE_PRIVATE_TERMS: "one private term;another term\nthird term",
  };
  const config = loadConfig(root, { environment });
  assert.deepEqual(config.privateTerms, ["one private term", "another term", "third term"]);
});

test("invalid allow entries fail with a clear error", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-allow-config-"));
  const configPath = join(root, ".leakfence.json");
  writeFileSync(configPath, JSON.stringify({ version: 1, allow: [{ rule: "LF100" }] }));
  assert.throws(() => loadConfig(root, { configPath, environment: { XDG_CONFIG_HOME: join(root, "user") } }), /Invalid allow entry/u);
});

test("archive limits must be bounded integers", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-archive-config-"));
  const configPath = join(root, ".leakfence.json");
  writeFileSync(configPath, JSON.stringify({ version: 1, archive: { maxTotalBytes: "unlimited" } }));
  assert.throws(
    () => loadConfig(root, { configPath, environment: { XDG_CONFIG_HOME: join(root, "user") } }),
    /archive\.maxTotalBytes/u,
  );
});

test("an archive entry limit cannot exceed the aggregate limit", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-archive-order-"));
  const configPath = join(root, ".leakfence.json");
  writeFileSync(configPath, JSON.stringify({
    version: 1,
    archive: { maxEntryBytes: 4_096, maxTotalBytes: 2_048 },
  }));
  assert.throws(
    () => loadConfig(root, { configPath, environment: { XDG_CONFIG_HOME: join(root, "user") } }),
    /cannot exceed/u,
  );
});

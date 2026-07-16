import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { DEFAULT_CONFIG } from "../src/config.js";
import { formatReport } from "../src/reporters.js";
import { scanProject } from "../src/scanner.js";
import { createStoredZip } from "./helpers/zip.js";

function projectConfig(root, overrides = {}) {
  return {
    root,
    publicPath: join(root, ".leakfence.json"),
    ignore: [...DEFAULT_CONFIG.ignore],
    allow: [],
    maxFileSizeBytes: DEFAULT_CONFIG.maxFileSizeBytes,
    archive: { ...DEFAULT_CONFIG.archive },
    privateTerms: [],
    ...overrides,
  };
}

function git(root, args) {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test("project scans detect private terms and redact them from paths and reports", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-scan-"));
  const privateTerm = ["Hidden", "Identity"].join(" ");
  const fileName = `${privateTerm}.txt`;
  writeFileSync(join(root, fileName), `Owner: ${privateTerm}`);
  const result = scanProject(root, projectConfig(root, { privateTerms: [privateTerm] }), {
    allFiles: true,
    noGit: true,
  });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF001"));
  assert.equal(result.findings.some((finding) => finding.path.includes(privateTerm)), false);
  assert.equal(formatReport("json", result).includes(privateTerm), false);
});

test("personal information in a filename is redacted from all serializable results", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-filename-"));
  const email = ["private", "private.test"].join("@");
  writeFileSync(join(root, `${email}.txt`), "public body");
  const result = scanProject(root, projectConfig(root), { allFiles: true, noGit: true });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF100"));
  assert.equal(JSON.stringify(result).includes(email), false);
  assert.equal(formatReport("pretty", result).includes(email), false);
});

test("every detected credential value is redacted when it appears in a filename", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-token-filename-"));
  const token = ["AIza", "A".repeat(30)].join("");
  writeFileSync(join(root, `${token}.txt`), "public body");
  const result = scanProject(root, projectConfig(root), { allFiles: true, noGit: true });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF005"));
  assert.equal(JSON.stringify(result).includes(token), false);
  assert.equal(formatReport("sarif", result).includes(token), false);
});

test("staged scans inspect the Git index rather than unstaged working-tree content", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-staged-index-"));
  const privateTerm = ["Index", "Only", "Identity"].join(" ");
  git(root, ["init", "-q"]);
  git(root, ["config", "user.name", "PublicAlias"]);
  git(root, ["config", "user.email", "12345+public@users.noreply.github.com"]);
  writeFileSync(join(root, "note.txt"), privateTerm);
  git(root, ["add", "note.txt"]);
  writeFileSync(join(root, "note.txt"), "clean working tree content");

  const result = scanProject(root, projectConfig(root, { privateTerms: [privateTerm] }), { staged: true });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF001"));
});

test("staged scans do not report secrets that exist only in the working tree", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-staged-worktree-"));
  const privateTerm = ["Working", "Tree", "Only"].join(" ");
  git(root, ["init", "-q"]);
  git(root, ["config", "user.name", "PublicAlias"]);
  git(root, ["config", "user.email", "12345+public@users.noreply.github.com"]);
  writeFileSync(join(root, "note.txt"), "clean staged content");
  git(root, ["add", "note.txt"]);
  writeFileSync(join(root, "note.txt"), privateTerm);

  const result = scanProject(root, projectConfig(root, { privateTerms: [privateTerm] }), { staged: true });
  assert.equal(result.findings.some((finding) => finding.ruleId === "LF001"), false);
});

test("staged scans inspect index entries that are absent from the working tree", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-staged-absent-"));
  const privateTerm = ["Staged", "Then", "Removed"].join(" ");
  git(root, ["init", "-q"]);
  git(root, ["config", "user.name", "PublicAlias"]);
  git(root, ["config", "user.email", "12345+public@users.noreply.github.com"]);
  writeFileSync(join(root, "note.txt"), privateTerm);
  git(root, ["add", "note.txt"]);
  rmSync(join(root, "note.txt"));

  const result = scanProject(root, projectConfig(root, { privateTerms: [privateTerm] }), { staged: true });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF001"));
});

test("staged scans can be scoped to a repository subdirectory", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-staged-subdir-"));
  const nested = join(root, "nested");
  const privateTerm = ["Nested", "Index", "Identity"].join(" ");
  git(root, ["init", "-q"]);
  git(root, ["config", "user.name", "PublicAlias"]);
  git(root, ["config", "user.email", "12345+public@users.noreply.github.com"]);
  mkdirSync(nested);
  writeFileSync(join(nested, "note.txt"), privateTerm);
  git(root, ["add", "nested/note.txt"]);
  writeFileSync(join(nested, "note.txt"), "clean working tree content");

  const result = scanProject(nested, projectConfig(nested, { privateTerms: [privateTerm] }), { staged: true });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF001"));
  assert.equal(result.findings.find((finding) => finding.ruleId === "LF001").path, "note.txt");
});

test("allow entries suppress only the configured rule and path", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-allow-"));
  const email = ["owner", "private.test"].join("@");
  writeFileSync(join(root, "contact.txt"), email);
  const result = scanProject(root, projectConfig(root, {
    allow: [{ rule: "LF100", path: "contact.txt" }],
  }), { allFiles: true, noGit: true });
  assert.equal(result.findings.some((finding) => finding.ruleId === "LF100"), false);
});

test("Office archives are inspected for private core metadata", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-office-"));
  const privateTerm = ["Hidden", "Author"].join(" ");
  const archive = createStoredZip([
    { name: "docProps/core.xml", content: `<dc:creator>${privateTerm}</dc:creator>` },
    { name: "word/document.xml", content: "<w:t>Public text</w:t>" },
  ]);
  writeFileSync(join(root, "report.docx"), archive);
  const result = scanProject(root, projectConfig(root, { privateTerms: [privateTerm] }), {
    allFiles: true,
    noGit: true,
  });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF001" && finding.path.includes("docProps/core.xml")));
});

test("unsafe archive-entry names are redacted before reporting", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-archive-name-"));
  const token = ["AIza", "B".repeat(30)].join("");
  const archive = createStoredZip([{ name: `${token}.txt`, content: "too large" }]);
  writeFileSync(join(root, "unsafe.zip"), archive);
  const result = scanProject(root, projectConfig(root, {
    archive: { ...DEFAULT_CONFIG.archive, maxEntryBytes: 4 },
  }), { allFiles: true, noGit: true });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF203"));
  assert.equal(JSON.stringify(result).includes(token), false);
  assert.equal(formatReport("github", result).includes(token), false);
});

test("oversized files produce a coverage warning instead of being silently skipped", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-large-"));
  writeFileSync(join(root, "large.txt"), "x".repeat(2_000));
  const result = scanProject(root, projectConfig(root, { maxFileSizeBytes: 1_024 }), {
    allFiles: true,
    noGit: true,
  });
  assert.ok(result.findings.some((finding) => finding.ruleId === "LF202"));
});

test("ignored directories are not scanned", () => {
  const root = mkdtempSync(join(tmpdir(), "leakfence-ignore-"));
  const privateTerm = ["Hidden", "Value"].join(" ");
  mkdirSync(join(root, "generated"));
  writeFileSync(join(root, "generated", "output.txt"), privateTerm);
  const result = scanProject(root, projectConfig(root, {
    ignore: [...DEFAULT_CONFIG.ignore, "generated/**"],
    privateTerms: [privateTerm],
  }), { allFiles: true, noGit: true });
  assert.equal(result.scannedFiles, 0);
});

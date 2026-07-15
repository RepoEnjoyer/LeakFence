import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

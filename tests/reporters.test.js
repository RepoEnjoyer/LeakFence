import assert from "node:assert/strict";
import test from "node:test";

import { formatReport } from "../src/reporters.js";
import { createFinding } from "../src/rules.js";

function resultWith(finding) {
  return {
    tool: "LeakFence",
    version: "1.0.0",
    mode: "all-files",
    scannedFiles: 1,
    durationMs: 2,
    findings: [finding],
    counts: { critical: 0, high: 0, medium: 1, low: 0, info: 0 },
  };
}

test("all report formats omit matched evidence", () => {
  const evidence = ["private", "private.test"].join("@");
  const finding = createFinding("LF100", { path: "contact.txt", sourcePath: "contact.txt", line: 2, column: 4 }, evidence);
  for (const format of ["pretty", "json", "sarif", "github"]) {
    const report = formatReport(format, resultWith(finding));
    assert.equal(report.includes(evidence), false, `${format} leaked evidence`);
  }
});

test("SARIF output is valid and includes a physical location", () => {
  const finding = createFinding("LF100", { path: "contact.txt", sourcePath: "contact.txt", line: 2, column: 4 }, "value");
  const sarif = JSON.parse(formatReport("sarif", resultWith(finding)));
  assert.equal(sarif.version, "2.1.0");
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.region.startLine, 2);
});

test("clean pretty reports are concise", () => {
  const report = formatReport("pretty", {
    ...resultWith(null),
    findings: [],
    counts: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
  });
  assert.match(report, /No privacy or credential findings/u);
});

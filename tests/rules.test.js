import assert from "node:assert/strict";
import test from "node:test";

import { scanPath, scanText } from "../src/rules.js";

const context = { path: "fixture.txt", sourcePath: "fixture.txt", line: 1, column: 1 };

function ids(findings) {
  return findings.map((finding) => finding.ruleId);
}

test("private terms are detected without being retained in findings", () => {
  const privateTerm = ["Hidden", "Identity"].join(" ");
  const findings = scanText(`Credit: ${privateTerm}`, context, { privateTerms: [privateTerm] });
  assert.deepEqual(ids(findings), ["LF001"]);
  assert.equal(JSON.stringify(findings).includes(privateTerm), false);
});

test("personal emails are detected and documentation emails are ignored", () => {
  const personalEmail = ["person", "private.test"].join("@");
  assert.ok(ids(scanText(personalEmail, context)).includes("LF100"));
  assert.equal(ids(scanText("security@example.com", context)).includes("LF100"), false);
  assert.equal(ids(scanText("12345+alias@users.noreply.github.com", context)).includes("LF100"), false);
});

test("GitHub tokens are detected", () => {
  const token = ["ghp_", "A".repeat(36)].join("");
  assert.ok(ids(scanText(token, context)).includes("LF003"));
});

test("generic credentials detect values but ignore placeholders", () => {
  const credential = ["password", " = ", "correct-horse-battery"].join("");
  assert.ok(ids(scanText(credential, context)).includes("LF008"));
  assert.equal(ids(scanText("password = changeme", context)).includes("LF008"), false);
  assert.equal(ids(scanText("token = process.env.TOKEN", context)).includes("LF008"), false);
});

test("home-directory paths are detected", () => {
  const windowsPath = ["C:", "\\", "Users", "\\", "PrivateUser", "\\", "Desktop"].join("");
  assert.ok(ids(scanText(windowsPath, context)).includes("LF102"));
  const unixPath = ["", "home", "privateuser", "project"].join("/");
  assert.ok(ids(scanText(unixPath, context)).includes("LF102"));
});

test("documentation IP ranges are ignored", () => {
  assert.equal(ids(scanText("192.0.2.10", context)).includes("LF103"), false);
  const privateIp = [10, 24, 5, 9].join(".");
  assert.ok(ids(scanText(privateIp, context)).includes("LF103"));
});

test("Luhn-valid payment numbers are detected", () => {
  const number = ["4111", "1111", "1111", "1111"].join(" ");
  assert.ok(ids(scanText(number, context)).includes("LF106"));
});

test("structured government identifiers are detected", () => {
  const ssn = ["123", "45", "6789"].join("-");
  assert.ok(ids(scanText(ssn, context)).includes("LF107"));
});

test("multi-part author metadata is detected while public handles are allowed", () => {
  const author = ['"author"', ": ", '"', ["Private", "Person"].join(" "), '"'].join("");
  assert.ok(ids(scanText(author, context)).includes("LF105"));
  assert.equal(ids(scanText('"author": "@PublicHandle"', context)).includes("LF105"), false);
});

test("sensitive and backup file names are detected", () => {
  assert.ok(ids(scanPath("config/.env", context)).includes("LF200"));
  assert.ok(ids(scanPath("data/export.sqlite", context)).includes("LF201"));
  assert.equal(ids(scanPath(".env.example", context)).includes("LF200"), false);
});

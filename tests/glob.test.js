import assert from "node:assert/strict";
import test from "node:test";

import { globToRegExp, matchesAnyGlob, matchesGlob, normalizePath } from "../src/glob.js";

test("normalizePath uses portable separators", () => {
  assert.equal(normalizePath(".\\src\\file.js"), "src/file.js");
});

test("single-star patterns stay within one directory", () => {
  assert.equal(matchesGlob("src/file.js", "src/*.js"), true);
  assert.equal(matchesGlob("src/nested/file.js", "src/*.js"), false);
});

test("double-star patterns match nested and direct files", () => {
  assert.equal(matchesGlob("tests/file.js", "tests/**"), true);
  assert.equal(matchesGlob("tests/a/b/file.js", "tests/**"), true);
  assert.equal(matchesGlob("file.js", "**/*.js"), true);
});

test("question marks match one path character", () => {
  const pattern = globToRegExp("log?.txt");
  assert.equal(pattern.test("log1.txt"), true);
  assert.equal(pattern.test("log10.txt"), false);
});

test("matchesAnyGlob accepts an empty list", () => {
  assert.equal(matchesAnyGlob("file.txt", []), false);
});

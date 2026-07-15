import assert from "node:assert/strict";
import test from "node:test";

import { ArchiveError, inspectZip, isZipLike } from "../src/archive.js";
import { createStoredZip } from "./helpers/zip.js";

test("stored ZIP entries are extracted without external dependencies", () => {
  const archive = createStoredZip([
    { name: "one.txt", content: "hello" },
    { name: "nested/two.txt", content: "world" },
  ]);
  const result = inspectZip(archive);
  assert.deepEqual(result.entries.map((entry) => entry.name), ["one.txt", "nested/two.txt"]);
  assert.equal(result.entries[1].content.toString("utf8"), "world");
});

test("archive traversal paths are rejected", () => {
  const archive = createStoredZip([{ name: "../escape.txt", content: "blocked" }]);
  const result = inspectZip(archive);
  assert.equal(result.entries.length, 0);
  assert.equal(result.issues[0].code, "path-traversal");
});

test("archive entry and expansion limits are enforced", () => {
  const archive = createStoredZip([{ name: "large.txt", content: "x".repeat(100) }]);
  const result = inspectZip(archive, { maxEntryBytes: 50 });
  assert.equal(result.entries.length, 0);
  assert.equal(result.issues[0].code, "size-limit");
});

test("malformed data fails safely", () => {
  assert.throws(() => inspectZip(Buffer.from("not a zip")), ArchiveError);
});

test("Office Open XML extensions are recognized as ZIP-like", () => {
  assert.equal(isZipLike("report.docx", Buffer.alloc(0)), true);
});

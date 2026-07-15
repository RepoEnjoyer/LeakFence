import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import test from "node:test";

function markdownFiles(directory, output = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) markdownFiles(path, output);
    else if (extname(entry.name) === ".md") output.push(path);
  }
  return output;
}

test("relative Markdown links resolve to real project files", () => {
  for (const file of markdownFiles(process.cwd())) {
    const content = readFileSync(file, "utf8");
    for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)) {
      const target = match[1].split("#")[0];
      if (!target || /^(?:https?:|mailto:)/u.test(target)) continue;
      assert.equal(existsSync(resolve(dirname(file), target)), true, `${file} links to missing ${target}`);
    }
  }
});

test("public author credit uses only the GitHub handle", () => {
  const packageMetadata = JSON.parse(readFileSync("package.json", "utf8"));
  const action = readFileSync("action.yml", "utf8");
  const readme = readFileSync("README.md", "utf8");
  assert.equal(packageMetadata.author, "@RepoEnjoyer");
  assert.match(action, /^author: "@RepoEnjoyer"$/mu);
  assert.match(readme, /Created for the public by \[@RepoEnjoyer\]/u);
});

test("the published package has no runtime dependencies", () => {
  const packageMetadata = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(packageMetadata.dependencies, undefined);
  assert.equal(packageMetadata.optionalDependencies, undefined);
});

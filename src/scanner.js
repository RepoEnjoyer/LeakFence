import { readFileSync, statSync } from "node:fs";
import { extname, relative, resolve } from "node:path";

import { inspectZip, isZipLike } from "./archive.js";
import { collectFiles, extractPrintableMetadata, isProbablyText } from "./files.js";
import { matchesGlob, normalizePath } from "./glob.js";
import { readGitIndexFile, scanGitHistory, scanGitIdentity } from "./git.js";
import { createFinding, redactDetectedPath, scanPath, scanText } from "./rules.js";

const METADATA_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"]);
const ARCHIVE_EXTENSIONS = new Set([".zip", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp"]);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function redactPath(filePath, privateTerms) {
  let safe = redactDetectedPath(filePath, { privateTerms });
  for (const term of privateTerms) {
    const normalized = String(term).trim();
    if (normalized.length < 2) continue;
    safe = safe.replace(new RegExp(escapeRegex(normalized), "giu"), "[redacted]");
  }
  safe = safe.replace(/([A-Za-z]:\\Users\\)[^\\/\s]+/gu, "$1[redacted]");
  safe = safe.replace(/(\/(?:Users|home)\/)[^/\s]+/gu, "$1[redacted]");
  safe = safe.replace(/\b[A-Z0-9._%+-]+@(?:[A-Z0-9-]+\.)+[A-Z]{2,63}\b/giu, "[redacted-email]");
  safe = safe.replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/gu, "[redacted-token]");
  safe = safe.replace(/\bAKIA[0-9A-Z]{16}\b/gu, "[redacted-token]");
  safe = safe.replace(/\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{20,})\b/gu, "[redacted-token]");
  safe = safe.replace(/\b\d{3}-\d{2}-\d{4}\b/gu, "[redacted-id]");
  safe = safe.replace(/\b(?:\+?1[\s.-]?)?(?:\(?[2-9]\d{2}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/gu, "[redacted-phone]");
  safe = safe.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/gu, "[redacted-ip]");
  safe = safe.replace(/\b(?:\d[ -]*?){13,19}\b/gu, "[redacted-number]");
  return safe;
}

function contextFor(sourcePath, privateTerms) {
  return {
    path: redactPath(sourcePath, privateTerms),
    sourcePath,
    line: 1,
    column: 1,
  };
}

function allowed(finding, allowEntries) {
  return allowEntries.some((entry) => {
    const ruleMatches = entry.rule === "*" || entry.rule === finding.ruleId;
    return ruleMatches && matchesGlob(finding.sourcePath, entry.path);
  });
}

function deduplicate(findings) {
  const seen = new Set();
  return findings.filter((finding) => {
    const key = `${finding.ruleId}\0${finding.sourcePath}\0${finding.line}\0${finding.column}\0${finding.evidenceKey}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function scanArchive(buffer, sourcePath, config, depth = 0) {
  const findings = [];
  const baseContext = contextFor(sourcePath, config.privateTerms);
  if (depth >= 2) {
    findings.push(createFinding("LF203", baseContext, "nested-depth"));
    return findings;
  }

  try {
    const archive = inspectZip(buffer, config.archive);
    for (const issue of archive.issues) {
      const issuePath = issue.name ? `${sourcePath}::${issue.name}` : sourcePath;
      findings.push(createFinding("LF203", contextFor(issuePath, config.privateTerms), issue.code));
    }
    for (const entry of archive.entries) {
      const virtualPath = `${sourcePath}::${normalizePath(entry.name)}`;
      const entryContext = contextFor(virtualPath, config.privateTerms);
      findings.push(...scanPath(entry.name, entryContext, config));
      if (isZipLike(entry.name, entry.content)) {
        findings.push(...scanArchive(entry.content, virtualPath, config, depth + 1));
      } else if (isProbablyText(entry.content)) {
        findings.push(...scanText(entry.content.toString("utf8"), entryContext, config));
      } else if (METADATA_EXTENSIONS.has(extname(entry.name).toLocaleLowerCase())) {
        findings.push(...scanText(extractPrintableMetadata(entry.content), entryContext, config));
      }
    }
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "malformed";
    findings.push(createFinding("LF203", baseContext, code));
  }
  return findings;
}

function readLimitFor(filePath, config) {
  const extension = extname(filePath).toLocaleLowerCase();
  return ARCHIVE_EXTENSIONS.has(extension)
    ? Math.max(config.maxFileSizeBytes, config.archive.maxTotalBytes)
    : config.maxFileSizeBytes;
}

function scanBuffer(filePath, buffer, config, findings) {
  const fileContext = contextFor(filePath, config.privateTerms);
  const extension = extname(filePath).toLocaleLowerCase();
  if (isZipLike(filePath, buffer)) {
    findings.push(...scanArchive(buffer, filePath, config));
  } else if (isProbablyText(buffer)) {
    findings.push(...scanText(buffer.toString("utf8"), fileContext, config));
  } else if (METADATA_EXTENSIONS.has(extension)) {
    findings.push(...scanText(extractPrintableMetadata(buffer), fileContext, config));
  }
  return findings;
}

function scanFile(root, filePath, config) {
  const absolutePath = resolve(root, filePath);
  const fileContext = contextFor(filePath, config.privateTerms);
  const findings = scanPath(filePath, fileContext, config);
  const size = statSync(absolutePath).size;
  const readLimit = readLimitFor(filePath, config);

  if (size > readLimit) {
    findings.push(createFinding("LF202", fileContext, String(size)));
    return findings;
  }

  return scanBuffer(filePath, readFileSync(absolutePath), config, findings);
}

function scanStagedFile(projectRoot, gitRoot, filePath, config) {
  const fileContext = contextFor(filePath, config.privateTerms);
  const findings = scanPath(filePath, fileContext, config);
  const gitPath = normalizePath(relative(gitRoot, resolve(projectRoot, filePath)));
  const staged = readGitIndexFile(gitRoot, gitPath, readLimitFor(filePath, config));
  if (!staged.buffer) {
    findings.push(createFinding("LF202", fileContext, staged.oversized ? "staged-size-limit" : "staged-unreadable"));
    return findings;
  }
  return scanBuffer(filePath, staged.buffer, config, findings);
}

function countBySeverity(findings) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const finding of findings) counts[finding.severity] += 1;
  return counts;
}

export function scanProject(root, config, options = {}) {
  const startedAt = Date.now();
  const collected = collectFiles(root, {
    staged: options.staged,
    allFiles: options.allFiles,
    noGit: options.noGit,
    ignore: config.ignore,
  });
  const findings = [];

  for (const filePath of collected.files) {
    findings.push(...(
      options.staged
        ? scanStagedFile(collected.root, collected.gitRoot, filePath, config)
        : scanFile(collected.root, filePath, config)
    ));
  }

  if (!options.noGit && collected.gitRoot) {
    findings.push(...scanGitIdentity(collected.gitRoot, config));
    if (options.history) findings.push(...scanGitHistory(collected.gitRoot, config));
  }

  const filtered = deduplicate(findings).filter((finding) => !allowed(finding, config.allow));
  filtered.sort((left, right) => {
    const severity = ["info", "low", "medium", "high", "critical"];
    return severity.indexOf(right.severity) - severity.indexOf(left.severity)
      || left.path.localeCompare(right.path)
      || left.line - right.line
      || left.column - right.column;
  });

  return {
    tool: "LeakFence",
    version: "1.0.1",
    root: collected.root,
    mode: options.staged ? "staged" : options.allFiles ? "all-files" : collected.gitRoot ? "git-aware" : "all-files",
    scannedFiles: collected.files.length,
    durationMs: Date.now() - startedAt,
    findings: filtered,
    counts: countBySeverity(filtered),
  };
}

export function publicFinding(finding) {
  return {
    ruleId: finding.ruleId,
    severity: finding.severity,
    title: finding.title,
    message: finding.message,
    remediation: finding.remediation,
    path: finding.path,
    line: finding.line,
    column: finding.column,
  };
}

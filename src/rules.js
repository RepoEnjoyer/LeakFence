import { createHash } from "node:crypto";

export const RULES = Object.freeze({
  LF001: {
    severity: "critical",
    title: "Private term detected",
    message: "A locally configured private identity term appears in this content.",
    remediation: "Remove or replace the private term with a public alias before publishing.",
  },
  LF002: {
    severity: "critical",
    title: "Private key detected",
    message: "A PEM private-key header appears in this file.",
    remediation: "Remove the key, rotate it immediately, and purge it from Git history if committed.",
  },
  LF003: {
    severity: "critical",
    title: "GitHub token detected",
    message: "Content resembles a GitHub access token.",
    remediation: "Revoke the token, remove it from the repository, and use a secret store.",
  },
  LF004: {
    severity: "critical",
    title: "AWS access key detected",
    message: "Content resembles an AWS access-key identifier.",
    remediation: "Disable or rotate the credential and remove it from all Git history.",
  },
  LF005: {
    severity: "critical",
    title: "Service API token detected",
    message: "Content resembles a live API token from a supported service.",
    remediation: "Revoke the token and load replacement credentials from a secure environment variable.",
  },
  LF006: {
    severity: "critical",
    title: "Slack token detected",
    message: "Content resembles a Slack authentication token.",
    remediation: "Revoke the token, remove it from history, and store replacements outside source control.",
  },
  LF007: {
    severity: "high",
    title: "Discord webhook detected",
    message: "A Discord webhook URL appears in this file.",
    remediation: "Delete or rotate the webhook and move it into a secret store.",
  },
  LF008: {
    severity: "high",
    title: "Embedded credential detected",
    message: "A credential-like value is assigned directly in source or configuration.",
    remediation: "Move the value into an environment variable or secret manager and rotate it if real.",
  },
  LF009: {
    severity: "critical",
    title: "Credential-bearing connection string",
    message: "A database or service URL appears to contain embedded credentials.",
    remediation: "Rotate the password and construct the connection string from protected environment values.",
  },
  LF100: {
    severity: "medium",
    title: "Personal email address detected",
    message: "An email address that is not a recognized example or GitHub noreply address appears here.",
    remediation: "Use a public role address, a GitHub noreply address, or remove the email.",
  },
  LF101: {
    severity: "medium",
    title: "Phone number detected",
    message: "Content resembles a North American phone number.",
    remediation: "Remove the number or replace it with an explicitly fictional example.",
  },
  LF102: {
    severity: "high",
    title: "Local home-directory path detected",
    message: "A Windows, macOS, or Linux home path may reveal a local account name.",
    remediation: "Replace the path with a relative path or a neutral placeholder.",
  },
  LF103: {
    severity: "medium",
    title: "IP address detected",
    message: "A non-loopback and non-documentation IPv4 address appears in this content.",
    remediation: "Confirm the address is intentionally public or replace it with a documentation-range address.",
  },
  LF104: {
    severity: "medium",
    title: "Geographic coordinate detected",
    message: "A labelled latitude or longitude value appears in this content.",
    remediation: "Remove exact coordinates or reduce their precision before publishing.",
  },
  LF105: {
    severity: "medium",
    title: "Personal author metadata detected",
    message: "Package metadata appears to contain a multi-part personal author name.",
    remediation: "Use a public handle or organization name instead.",
  },
  LF106: {
    severity: "high",
    title: "Payment-card number detected",
    message: "A number passes basic payment-card validation.",
    remediation: "Remove it immediately and follow your incident process if it may be real.",
  },
  LF107: {
    severity: "high",
    title: "US Social Security number detected",
    message: "Content resembles a validly structured US Social Security number.",
    remediation: "Remove or replace it with an invalid documentation placeholder.",
  },
  LF108: {
    severity: "high",
    title: "Canadian SIN detected",
    message: "A labelled number resembles a Canadian Social Insurance Number.",
    remediation: "Remove it immediately and use an invalid placeholder in documentation or tests.",
  },
  LF109: {
    severity: "high",
    title: "Personal Git author name",
    message: "Git is configured with a name that appears to be a private multi-part identity.",
    remediation: "Set a public alias for this repository before committing.",
  },
  LF200: {
    severity: "high",
    title: "Sensitive file type",
    message: "The file name or extension is commonly associated with credentials or private data.",
    remediation: "Remove the file from source control and add an appropriate ignore rule.",
  },
  LF201: {
    severity: "medium",
    title: "Backup or data-dump file",
    message: "A backup, database, or dump file may contain information not intended for publication.",
    remediation: "Inspect the file carefully or keep it outside the repository.",
  },
  LF202: {
    severity: "medium",
    title: "File was not fully inspected",
    message: "A file could not be read completely or exceeded the configured scan limit.",
    remediation: "Inspect the file separately, raise a trusted local limit, or remove it before publishing.",
  },
  LF203: {
    severity: "high",
    title: "Unsafe archive entry",
    message: "An archive entry is encrypted, oversized, malformed, or uses an unsafe path.",
    remediation: "Inspect the archive manually or remove it from the repository.",
  },
});

const PATTERNS = [
  ["LF002", /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/gu],
  ["LF003", /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{50,255})\b/gu],
  ["LF004", /\bAKIA[0-9A-Z]{16}\b/gu],
  ["LF005", /\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,})\b/gu],
  ["LF006", /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/gu],
  ["LF007", /https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{15,25}\/[A-Za-z0-9._-]{20,}/gu],
  ["LF009", /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s/]+@[^\s"']+/giu],
];

const PLACEHOLDERS = /^(?:example|sample|placeholder|changeme|change_me|replace_me|your[_-]?(?:key|token|secret|password)|test(?:ing)?|dummy|fake|none|null|undefined|\*+)$/iu;
const EXAMPLE_DOMAINS = new Set(["example.com", "example.org", "example.net", "test.invalid", "localhost"]);

function cloneRegex(regex) {
  return new RegExp(regex.source, regex.flags);
}

function lineAndColumn(text, index) {
  const before = text.slice(0, index);
  const line = before.split("\n").length;
  const lastBreak = before.lastIndexOf("\n");
  return { line, column: index - lastBreak };
}

function evidenceKey(ruleId, value) {
  return createHash("sha256").update(`${ruleId}\0${value.toLocaleLowerCase()}`).digest("hex");
}

export function createFinding(ruleId, location, matchedValue = "") {
  const rule = RULES[ruleId];
  if (!rule) throw new Error(`Unknown LeakFence rule: ${ruleId}`);
  const finding = {
    ruleId,
    severity: rule.severity,
    title: rule.title,
    message: rule.message,
    remediation: rule.remediation,
    path: location.path,
    line: location.line ?? 1,
    column: location.column ?? 1,
  };
  Object.defineProperties(finding, {
    sourcePath: {
      value: location.sourcePath ?? location.path,
      enumerable: false,
    },
    evidenceKey: {
      value: evidenceKey(ruleId, matchedValue || `${location.path}:${location.line ?? 1}`),
      enumerable: false,
    },
  });
  return finding;
}

function collectMatches(findings, text, context, ruleId, regex, validator = () => true) {
  const pattern = cloneRegex(regex);
  for (const match of text.matchAll(pattern)) {
    const value = match[0];
    if (!validator(value, match)) continue;
    const position = lineAndColumn(text, match.index ?? 0);
    findings.push(createFinding(ruleId, { ...context, ...position }, value));
    if (context.pathMatchValues) context.pathMatchValues.push(value);
  }
}

function redactPathMatches(findings, path, values) {
  let safePath = path;
  const unique = [...new Set(values)].sort((left, right) => right.length - left.length);
  for (const value of unique) {
    if (!value) continue;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    safePath = safePath.replace(new RegExp(escaped, "giu"), "[redacted]");
  }
  for (const finding of findings) finding.path = safePath;
}

function isValidIPv4(value) {
  const parts = value.split(".").map(Number);
  if (parts.some((part) => part < 0 || part > 255)) return false;
  if (parts[0] === 127 || parts[0] === 0 || parts.every((part) => part === 255)) return false;
  if (parts[0] === 192 && parts[1] === 0 && parts[2] === 2) return false;
  if (parts[0] === 198 && parts[1] === 51 && parts[2] === 100) return false;
  if (parts[0] === 203 && parts[1] === 0 && parts[2] === 113) return false;
  return true;
}

function passesLuhn(value) {
  const digits = value.replace(/\D/gu, "");
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
}

function validSsn(value) {
  const [area, group, serial] = value.split("-");
  return area !== "000" && area !== "666" && !area.startsWith("9") && group !== "00" && serial !== "0000";
}

function privateTermRegex(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(escaped, "giu");
}

export function redactDetectedPath(filePath, options = {}) {
  const path = String(filePath);
  const findings = scanText(path, {
    path,
    sourcePath: path,
    line: 1,
    column: 1,
    redactMatchesInPath: true,
  }, options);
  return findings[0]?.path ?? path;
}

export function scanText(text, context, { privateTerms = [] } = {}) {
  const content = String(text ?? "");
  const findings = [];
  const pathMatchValues = context.redactMatchesInPath ? [] : null;
  const matchContext = pathMatchValues ? { ...context, pathMatchValues } : context;

  for (const term of privateTerms) {
    const normalized = String(term).trim();
    if (normalized.length >= 2) collectMatches(findings, content, matchContext, "LF001", privateTermRegex(normalized));
  }

  for (const [ruleId, pattern] of PATTERNS) collectMatches(findings, content, matchContext, ruleId, pattern);

  collectMatches(
    findings,
    content,
    matchContext,
    "LF008",
    /\b(?:password|passwd|pwd|api[_-]?key|secret|token|client[_-]?secret)\b\s*[:=]\s*["']?([^\s"',;}{]{8,})/giu,
    (_value, match) => !PLACEHOLDERS.test(match[1]) && !/^\$\{|^process\.env|^import\.meta\.env/iu.test(match[1]),
  );

  collectMatches(
    findings,
    content,
    matchContext,
    "LF100",
    /\b[A-Z0-9._%+-]+@(?:[A-Z0-9-]+\.)+[A-Z]{2,63}\b/giu,
    (value) => {
      const domain = value.slice(value.lastIndexOf("@") + 1).toLocaleLowerCase();
      return !EXAMPLE_DOMAINS.has(domain) && !domain.endsWith(".invalid") && domain !== "users.noreply.github.com";
    },
  );

  collectMatches(
    findings,
    content,
    matchContext,
    "LF101",
    /\b(?:\+?1[\s.-]?)?(?:\(?[2-9]\d{2}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/gu,
    (value) => {
      const digits = value.replace(/\D/gu, "").slice(-10);
      return digits.slice(3, 6) !== "555" && !/^(\d)\1+$/u.test(digits);
    },
  );

  collectMatches(findings, content, matchContext, "LF102", /\b[A-Za-z]:\\Users\\[^\\\s"'<>]+/gu);
  collectMatches(findings, content, matchContext, "LF102", /\/(?:Users|home)\/[^/\s"'<>]+/gu);
  collectMatches(findings, content, matchContext, "LF103", /\b(?:\d{1,3}\.){3}\d{1,3}\b/gu, isValidIPv4);
  collectMatches(
    findings,
    content,
    matchContext,
    "LF104",
    /\b(?:lat(?:itude)?|lon(?:gitude)?)\s*[:=]\s*-?\d{1,3}\.\d{3,}\b/giu,
  );
  collectMatches(
    findings,
    content,
    matchContext,
    "LF105",
    /["']author["']\s*:\s*["']([^"'@\n]*\s+[^"'\n]*)["']/giu,
    (_value, match) => !/(?:team|group|project|contributors|community|foundation|labs?)$/iu.test(match[1].trim()),
  );
  collectMatches(
    findings,
    content,
    matchContext,
    "LF106",
    /\b(?:\d[ -]*?){13,19}\b/gu,
    passesLuhn,
  );
  collectMatches(findings, content, matchContext, "LF107", /\b\d{3}-\d{2}-\d{4}\b/gu, validSsn);
  collectMatches(
    findings,
    content,
    matchContext,
    "LF108",
    /\b(?:SIN|Social Insurance Number)\s*[:#=-]?\s*(\d{3}[ -]?\d{3}[ -]?\d{3})\b/giu,
    (_value, match) => passesLuhn(match[1]),
  );

  if (pathMatchValues) redactPathMatches(findings, context.path, pathMatchValues);
  return findings;
}

const SENSITIVE_EXACT = new Set([
  ".env",
  ".npmrc",
  ".pypirc",
  "credentials.json",
  "id_rsa",
  "id_ed25519",
  "secrets.json",
  "secrets.yml",
  "secrets.yaml",
]);

export function scanPath(filePath, context, options = {}) {
  const findings = scanText(filePath, { ...context, redactMatchesInPath: true }, options);
  const lower = filePath.toLocaleLowerCase();
  const base = lower.split(/[\\/]/u).at(-1);

  if (
    (SENSITIVE_EXACT.has(base) && !base.endsWith(".example"))
    || /\.(?:pem|key|p12|pfx|kdbx)$/u.test(base)
  ) {
    findings.push(createFinding("LF200", context, base));
  } else if (/\.(?:bak|backup|dump|sql|sqlite|sqlite3|db)$/u.test(base)) {
    findings.push(createFinding("LF201", context, base));
  }
  return findings;
}

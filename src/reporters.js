import { RULES } from "./rules.js";
import { publicFinding } from "./scanner.js";

const COLORS = {
  reset: "\u001b[0m",
  bold: "\u001b[1m",
  dim: "\u001b[2m",
  critical: "\u001b[95m",
  high: "\u001b[91m",
  medium: "\u001b[93m",
  low: "\u001b[96m",
  info: "\u001b[94m",
  green: "\u001b[92m",
};

function paint(value, color, enabled) {
  return enabled ? `${COLORS[color] ?? ""}${value}${COLORS.reset}` : value;
}

function pretty(result, options = {}) {
  const color = options.color ?? false;
  const lines = [];
  lines.push(paint("LEAKFENCE", "bold", color));
  lines.push(paint("Private-data preflight for public code", "dim", color));
  lines.push("");
  lines.push(`Scanned ${result.scannedFiles} files in ${result.durationMs} ms (${result.mode})`);

  if (result.findings.length === 0) {
    lines.push(paint("✓ No privacy or credential findings detected.", "green", color));
    return `${lines.join("\n")}\n`;
  }

  lines.push(`${result.findings.length} finding${result.findings.length === 1 ? "" : "s"}:`);
  lines.push("");
  for (const finding of result.findings) {
    const label = `${finding.severity.toUpperCase()} ${finding.ruleId}`;
    lines.push(`${paint(label, finding.severity, color)}  ${finding.title}`);
    lines.push(`  ${finding.path}:${finding.line}:${finding.column}`);
    lines.push(`  ${finding.message}`);
    lines.push(`  Fix: ${finding.remediation}`);
    lines.push("");
  }

  const { critical, high, medium, low, info } = result.counts;
  lines.push(`Summary: ${critical} critical · ${high} high · ${medium} medium · ${low} low · ${info} info`);
  lines.push(paint("Matched values are intentionally redacted from all reports.", "dim", color));
  return `${lines.join("\n")}\n`;
}

function json(result) {
  return `${JSON.stringify({
    tool: result.tool,
    version: result.version,
    mode: result.mode,
    scannedFiles: result.scannedFiles,
    durationMs: result.durationMs,
    counts: result.counts,
    findings: result.findings.map(publicFinding),
  }, null, 2)}\n`;
}

function sarif(result) {
  const usedRules = [...new Set(result.findings.map((finding) => finding.ruleId))];
  const level = { critical: "error", high: "error", medium: "warning", low: "note", info: "note" };
  const report = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: {
        driver: {
          name: "LeakFence",
          version: result.version,
          informationUri: "https://github.com/RepoEnjoyer/LeakFence",
          rules: usedRules.map((ruleId) => ({
            id: ruleId,
            name: RULES[ruleId].title,
            shortDescription: { text: RULES[ruleId].message },
            help: { text: RULES[ruleId].remediation },
          })),
        },
      },
      results: result.findings.map((finding) => ({
        ruleId: finding.ruleId,
        level: level[finding.severity],
        message: { text: `${finding.title}. ${finding.message}` },
        locations: [{
          physicalLocation: {
            artifactLocation: { uri: finding.path },
            region: { startLine: finding.line, startColumn: finding.column },
          },
        }],
      })),
    }],
  };
  return `${JSON.stringify(report, null, 2)}\n`;
}

function escapeCommandData(value) {
  return String(value).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function escapeCommandProperty(value) {
  return escapeCommandData(value).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

function github(result) {
  const type = { critical: "error", high: "error", medium: "warning", low: "notice", info: "notice" };
  const lines = result.findings.map((finding) => {
    const properties = [
      `file=${escapeCommandProperty(finding.path)}`,
      `line=${finding.line}`,
      `col=${finding.column}`,
      `title=${escapeCommandProperty(`${finding.ruleId} ${finding.title}`)}`,
    ].join(",");
    return `::${type[finding.severity]} ${properties}::${escapeCommandData(finding.message)}`;
  });
  lines.push(`LeakFence scanned ${result.scannedFiles} files and found ${result.findings.length} issue(s).`);
  return `${lines.join("\n")}\n`;
}

export function formatReport(format, result, options = {}) {
  if (format === "pretty") return pretty(result, options);
  if (format === "json") return json(result);
  if (format === "sarif") return sarif(result);
  if (format === "github") return github(result);
  throw new Error(`Unknown report format "${format}"`);
}

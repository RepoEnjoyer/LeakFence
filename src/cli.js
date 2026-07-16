import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { findProjectRoot, loadConfig } from "./config.js";
import { initializeProject, installHook, uninstallHook } from "./init.js";
import { formatReport } from "./reporters.js";
import { RULES } from "./rules.js";
import { scanProject } from "./scanner.js";
import { assertSeverity, severityAtLeast } from "./severity.js";

const VERSION = "1.0.1";
const ENTRY_PATH = fileURLToPath(new URL("../bin/leakfence.js", import.meta.url));

const HELP = `LeakFence ${VERSION}
Catch private information before it becomes public.

Usage:
  leakfence scan [path] [options]
  leakfence init [path] [--hook]
  leakfence hook install|uninstall [path]
  leakfence rules
  leakfence explain <rule-id>

Scan options:
  --staged              Scan only files staged for the next commit
  --all-files           Scan the filesystem instead of Git-tracked/untracked files
  --history             Also inspect up to 500 Git commits for author identities
  --no-git              Disable Git-aware file selection and identity checks
  --config <path>       Use a specific public configuration file
  --format <type>       pretty, json, sarif, or github (default: pretty)
  --output <path>       Write the redacted report to a file
  --fail-on <severity>  low, medium, high, critical, or never (default: high)
  --quiet               Print nothing when the scan is clean
  --no-color            Disable terminal colours
  -h, --help            Show this help
  -v, --version         Show the version

Exit codes:
  0  Scan completed without findings at or above the failure threshold
  1  Findings met or exceeded the failure threshold
  2  The scan could not be completed
`;

function valueAfter(args, index, option) {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${option} requires a value`);
  return value;
}

function parseScanArgs(args) {
  const options = {
    root: null,
    staged: false,
    allFiles: false,
    history: false,
    noGit: false,
    configPath: null,
    format: "pretty",
    output: null,
    failOn: "high",
    quiet: false,
    color: Boolean(process.stdout.isTTY && !process.env.NO_COLOR),
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--staged") options.staged = true;
    else if (argument === "--all-files") options.allFiles = true;
    else if (argument === "--history") options.history = true;
    else if (argument === "--no-git") options.noGit = true;
    else if (argument === "--quiet") options.quiet = true;
    else if (argument === "--no-color") options.color = false;
    else if (argument === "--config") options.configPath = valueAfter(args, index++, argument);
    else if (argument === "--format") options.format = valueAfter(args, index++, argument).toLocaleLowerCase();
    else if (argument === "--output") options.output = valueAfter(args, index++, argument);
    else if (argument === "--fail-on") options.failOn = valueAfter(args, index++, argument).toLocaleLowerCase();
    else if (argument === "-h" || argument === "--help") options.help = true;
    else if (argument.startsWith("-")) throw new Error(`Unknown option: ${argument}`);
    else if (options.root) throw new Error("Only one scan path may be provided");
    else options.root = argument;
  }

  if (!new Set(["pretty", "json", "sarif", "github"]).has(options.format)) {
    throw new Error(`Unsupported report format: ${options.format}`);
  }
  assertSeverity(options.failOn, { allowNever: true });
  if (options.staged && options.allFiles) throw new Error("--staged and --all-files cannot be used together");
  return options;
}

function scanFails(result, threshold) {
  return result.findings.some((finding) => severityAtLeast(finding.severity, threshold));
}

function printRules() {
  const lines = ["LeakFence rules", ""];
  for (const [ruleId, rule] of Object.entries(RULES)) {
    lines.push(`${ruleId}  ${rule.severity.padEnd(8)}  ${rule.title}`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

function explainRule(ruleId) {
  const id = String(ruleId ?? "").toUpperCase();
  const rule = RULES[id];
  if (!rule) throw new Error(`Unknown rule: ${id || "(missing)"}`);
  process.stdout.write(`${id} · ${rule.title}\nSeverity: ${rule.severity}\n\n${rule.message}\n\nFix: ${rule.remediation}\n`);
}

async function runScan(args) {
  const options = parseScanArgs(args);
  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  const requestedRoot = options.root ? resolve(options.root) : findProjectRoot(process.cwd());
  if (!existsSync(requestedRoot)) throw new Error(`Scan path does not exist: ${requestedRoot}`);
  const config = loadConfig(requestedRoot, { configPath: options.configPath, environment: process.env });
  const result = scanProject(requestedRoot, config, options);
  const report = formatReport(options.format, result, { color: options.color });
  const failed = scanFails(result, options.failOn);

  if (options.output) writeFileSync(resolve(options.output), report, { mode: 0o600 });
  if (!options.quiet || failed) process.stdout.write(report);
  return failed ? 1 : 0;
}

function pathArgument(args, fallback = process.cwd()) {
  const path = args.find((argument) => !argument.startsWith("-"));
  return resolve(path ?? fallback);
}

export async function runCli(argv) {
  const args = [...argv];
  if (args.includes("--version") || args.includes("-v") || args[0] === "version") {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  if (args.length === 0 || args[0] === "scan" || args[0]?.startsWith("-")) {
    if (args[0] === "scan") args.shift();
    const code = await runScan(args);
    process.exitCode = code;
    return code;
  }

  const command = args.shift();
  if (command === "help" || command === "--help" || command === "-h") {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === "rules") {
    printRules();
    return 0;
  }
  if (command === "explain") {
    explainRule(args[0]);
    return 0;
  }
  if (command === "init") {
    const useHook = args.includes("--hook");
    const root = pathArgument(args.filter((argument) => argument !== "--hook"));
    const result = initializeProject(root, { hook: useHook, entryPath: ENTRY_PATH, environment: process.env });
    process.stdout.write(`${result.actions.join("\n")}\n`);
    return 0;
  }
  if (command === "hook") {
    const action = args.shift();
    const root = pathArgument(args);
    if (action === "install") process.stdout.write(`${installHook(root, ENTRY_PATH)}\n`);
    else if (action === "uninstall") process.stdout.write(`${uninstallHook(root)}\n`);
    else throw new Error("Use \"leakfence hook install\" or \"leakfence hook uninstall\"");
    return 0;
  }
  throw new Error(`Unknown command: ${command}`);
}

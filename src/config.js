import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { getGitDirectory } from "./git.js";

export const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  ignore: [".git/**", "node_modules/**"],
  allow: [],
  maxFileSizeBytes: 2_097_152,
  archive: {
    maxEntries: 500,
    maxEntryBytes: 5_242_880,
    maxTotalBytes: 20_971_520,
  },
});

function readJson(filePath, { optional = false } = {}) {
  if (!existsSync(filePath)) {
    if (optional) return null;
    throw new Error(`Configuration file not found: ${basename(filePath)}`);
  }
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "invalid JSON";
    throw new Error(`Could not read configuration in ${basename(filePath)}: ${detail}`);
  }
}

export function userPrivateConfigPath(environment = process.env) {
  if (process.platform === "win32" && environment.APPDATA) {
    return join(environment.APPDATA, "LeakFence", "config.json");
  }
  const configHome = environment.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(configHome, "leakfence", "config.json");
}

export function repoPrivateConfigPath(root) {
  const gitDirectory = getGitDirectory(root);
  return gitDirectory ? join(gitDirectory, "info", "leakfence-private.json") : null;
}

function validatePublicConfig(config, filePath) {
  if (config.privateTerms || config.private_terms || config.denylist) {
    throw new Error(
      `${filePath} contains private terms. Move them to the untracked private configuration created by "leakfence init".`,
    );
  }
  if (config.version !== undefined && config.version !== 1) {
    throw new Error(`Unsupported LeakFence configuration version in ${filePath}`);
  }
  if (config.ignore !== undefined && !Array.isArray(config.ignore)) {
    throw new Error(`"ignore" must be an array in ${filePath}`);
  }
  if (config.allow !== undefined && !Array.isArray(config.allow)) {
    throw new Error(`"allow" must be an array in ${filePath}`);
  }
}

function validatePrivateConfig(config, filePath) {
  if (config.privateTerms !== undefined && !Array.isArray(config.privateTerms)) {
    throw new Error(`"privateTerms" must be an array in ${filePath}`);
  }
}

function environmentTerms(environment) {
  return String(environment.LEAKFENCE_PRIVATE_TERMS ?? "")
    .split(/[;\n]/u)
    .map((term) => term.trim())
    .filter(Boolean);
}

function uniqueTerms(values) {
  const seen = new Set();
  return values.filter((value) => {
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function validateAllowEntries(entries, filePath) {
  return entries.map((entry, index) => {
    if (!entry || typeof entry !== "object" || typeof entry.rule !== "string" || typeof entry.path !== "string") {
      throw new Error(`Invalid allow entry ${index + 1} in ${filePath}`);
    }
    return { rule: entry.rule.toUpperCase(), path: entry.path };
  });
}

export function loadConfig(root, options = {}) {
  const projectRoot = resolve(root);
  const publicPath = options.configPath ? resolve(options.configPath) : join(projectRoot, ".leakfence.json");
  const publicConfig = readJson(publicPath, { optional: !options.configPath }) ?? {};
  validatePublicConfig(publicConfig, publicPath);

  const privatePaths = [userPrivateConfigPath(options.environment), repoPrivateConfigPath(projectRoot)].filter(Boolean);
  const privateTerms = [];
  for (const privatePath of privatePaths) {
    const privateConfig = readJson(privatePath, { optional: true });
    if (!privateConfig) continue;
    validatePrivateConfig(privateConfig, privatePath);
    privateTerms.push(...(privateConfig.privateTerms ?? []).map(String).map((term) => term.trim()).filter(Boolean));
  }
  privateTerms.push(...environmentTerms(options.environment ?? process.env));

  const archive = { ...DEFAULT_CONFIG.archive, ...(publicConfig.archive ?? {}) };
  const maxFileSizeBytes = Number(publicConfig.maxFileSizeBytes ?? DEFAULT_CONFIG.maxFileSizeBytes);
  if (!Number.isSafeInteger(maxFileSizeBytes) || maxFileSizeBytes < 1_024) {
    throw new Error(`"maxFileSizeBytes" must be an integer of at least 1024 in ${publicPath}`);
  }

  return {
    root: projectRoot,
    publicPath,
    ignore: [...DEFAULT_CONFIG.ignore, ...(publicConfig.ignore ?? [])],
    allow: validateAllowEntries(publicConfig.allow ?? [], publicPath),
    maxFileSizeBytes,
    archive,
    privateTerms: uniqueTerms(privateTerms),
  };
}

export function findProjectRoot(startPath) {
  let current = resolve(startPath);
  while (true) {
    if (existsSync(join(current, ".leakfence.json")) || existsSync(join(current, ".git"))) return current;
    const parent = dirname(current);
    if (parent === current) return resolve(startPath);
    current = parent;
  }
}

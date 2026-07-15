#!/usr/bin/env node

import { runCli } from "../src/cli.js";

runCli(process.argv.slice(2)).catch((error) => {
  const message = error instanceof Error ? error.message : "Unexpected error";
  process.stderr.write(`LeakFence could not complete the scan: ${message}\n`);
  process.exitCode = 2;
});

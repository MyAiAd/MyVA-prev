#!/usr/bin/env node

/**
 * CI guard for n8n runtime contract.
 *
 * Purpose:
 * - Prevent drift back to scattered inline N8N_INTERNAL_URL fallbacks
 * - Enforce shared runtime helper usage in key runtime files
 */

const fs = require("fs");
const path = require("path");

const TARGETS = [
  "lib/n8n-credentials.ts",
  "lib/zeroclaw-client.ts",
  "app/api/health/route.ts",
];

const FORBIDDEN_PATTERNS = [
  /process\.env\.N8N_INTERNAL_URL\s*\?\?/,
  /['"]http:\/\/n8n:5678['"]/,
  /['"]http:\/\/127\.0\.0\.1:5678['"]/,
];

const REQUIRED_PATTERNS = [
  /getN8nInternalUrl/,
];

function read(file) {
  const abs = path.resolve(process.cwd(), file);
  if (!fs.existsSync(abs)) {
    throw new Error(`Missing required file: ${file}`);
  }
  return fs.readFileSync(abs, "utf8");
}

function main() {
  const errors = [];

  for (const file of TARGETS) {
    const content = read(file);

    for (const forbidden of FORBIDDEN_PATTERNS) {
      if (forbidden.test(content)) {
        errors.push(`${file}: contains forbidden pattern ${forbidden}`);
      }
    }

    for (const required of REQUIRED_PATTERNS) {
      if (!required.test(content)) {
        errors.push(`${file}: missing required pattern ${required}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error("n8n contract check failed:");
    for (const line of errors) {
      console.error(`  - ${line}`);
    }
    process.exit(1);
  }

  console.log("n8n contract check passed.");
}

try {
  main();
} catch (error) {
  console.error(`n8n contract check error: ${error.message}`);
  process.exit(1);
}

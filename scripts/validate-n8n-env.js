#!/usr/bin/env node

/**
 * Validate required environment variables for n8n rollout.
 *
 * Usage:
 *   node scripts/validate-n8n-env.js
 *   node scripts/validate-n8n-env.js --env-file .env.local
 */

const fs = require("fs");
const path = require("path");

const REQUIRED_VARS = [
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "INTERNAL_SERVICE_TOKEN",
  "ZEROCLAW_COMPOSE_DIR",
  "N8N_INTERNAL_URL",
  "N8N_API_KEY",
  "N8N_MCP_TOKEN",
  "N8N_ENCRYPTION_KEY",
  "N8N_DB_HOST",
  "N8N_DB_PORT",
  "N8N_DB_NAME",
  "N8N_DB_USER",
  "N8N_DB_PASSWORD",
  "N8N_WEBHOOK_URL",
];

const PROVIDER_WARNING_VARS = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "HUBSPOT_CLIENT_ID",
  "HUBSPOT_CLIENT_SECRET",
  "TWITTER_CLIENT_ID",
  "TWITTER_CLIENT_SECRET",
  "LINKEDIN_CLIENT_ID",
  "LINKEDIN_CLIENT_SECRET",
  "INSTAGRAM_CLIENT_ID",
  "INSTAGRAM_CLIENT_SECRET",
  "GCP_PROJECT_ID",
  "MYVA_INTERNAL_BASE_URL",
];

const PLACEHOLDER_RE = /^(replace_|your_|change_me|example|todo|required|<)/i;

function parseArgs(argv) {
  const args = { envFiles: [] };
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--env-file") {
      const value = argv[i + 1];
      if (!value) {
        throw new Error("--env-file requires a path");
      }
      args.envFiles.push(value);
      i += 1;
    }
  }
  return args;
}

function parseEnvContent(content) {
  const out = {};
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function loadEnvFromFiles(explicitFiles) {
  const fallbackOrder = [".env.local", ".env.production", ".env"];
  const files = explicitFiles.length > 0 ? explicitFiles : fallbackOrder;
  const loaded = [];
  const values = {};

  for (const relPath of files) {
    const abs = path.resolve(process.cwd(), relPath);
    if (!fs.existsSync(abs)) continue;
    const parsed = parseEnvContent(fs.readFileSync(abs, "utf8"));
    Object.assign(values, parsed);
    loaded.push(relPath);
  }

  return { values, loaded };
}

function isUnset(value) {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_RE.test(trimmed);
}

function main() {
  const { envFiles } = parseArgs(process.argv);
  const { values: fileValues, loaded } = loadEnvFromFiles(envFiles);
  const merged = { ...fileValues, ...process.env };

  const missingRequired = REQUIRED_VARS.filter((key) => isUnset(merged[key]));
  const missingProvider = PROVIDER_WARNING_VARS.filter((key) => isUnset(merged[key]));

  const mode = merged.APP_RUNTIME_MODE || "pm2-docker-hybrid";

  console.log("n8n environment contract validation");
  console.log(`runtime mode: ${mode}`);
  if (loaded.length > 0) {
    console.log(`loaded env files: ${loaded.join(", ")}`);
  } else {
    console.log("loaded env files: none (using process env only)");
  }
  console.log("");

  if (missingRequired.length > 0) {
    console.error("ERROR: missing required vars (hard fail):");
    for (const key of missingRequired) {
      console.error(`  - ${key}`);
    }
    console.error("");
    console.error("Hint: copy .env.example and fill real values, then re-run.");
    process.exit(1);
  }

  console.log("required vars: OK");

  if (missingProvider.length > 0) {
    console.log("");
    console.log("warning: provider/proactive vars not set yet:");
    for (const key of missingProvider) {
      console.log(`  - ${key}`);
    }
    console.log("These are needed when enabling those integrations.");
  }

  console.log("");
  console.log("validation passed.");
}

try {
  main();
} catch (error) {
  console.error("env validation failed:", error.message);
  process.exit(1);
}

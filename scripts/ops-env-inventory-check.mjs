#!/usr/bin/env node
// Read-only drift check: every env-var NAME required by scripts/check-env.ts
// or listed in .env.example must appear in docs/ops/env-var-inventory.md.
// Names only — this script never reads a value, touches the network, or
// writes anything. See docs/ops/env-var-inventory.md.
//
// Usage: node scripts/ops-env-inventory-check.mjs [--repo <path>] [--json]
// Exit codes: 0 = inventory complete, 1 = names missing, 2 = usage / IO error.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function namesFromEnvExample(text) {
  const names = [];
  for (const line of text.split('\n')) {
    const match = line.match(/^([A-Z][A-Z0-9_]*)=/);
    if (match) names.push(match[1]);
  }
  return names;
}

export function namesFromCheckEnv(text) {
  // REQUIRED entries look like: { name: 'STRIPE_SECRET_KEY', ... }
  const names = [];
  for (const match of text.matchAll(/\{\s*name:\s*'([A-Z][A-Z0-9_]*)'/g)) {
    names.push(match[1]);
  }
  return names;
}

export function namesFromInventory(text) {
  const names = new Set();
  for (const match of text.matchAll(/`([A-Z][A-Z0-9_]{2,})`/g)) {
    names.add(match[1]);
  }
  return names;
}

export function checkInventory(repo) {
  const required = new Set([
    ...namesFromEnvExample(readFileSync(join(repo, '.env.example'), 'utf8')),
    ...namesFromCheckEnv(readFileSync(join(repo, 'scripts/check-env.ts'), 'utf8')),
  ]);
  const documented = namesFromInventory(
    readFileSync(join(repo, 'docs/ops/env-var-inventory.md'), 'utf8'),
  );
  const missing = [...required].filter((n) => !documented.has(n)).sort();
  return { required: [...required].sort(), missing };
}

export function run(argv) {
  let repo = process.cwd();
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') json = true;
    else if (argv[i] === '--repo' && argv[i + 1]) {
      repo = argv[i + 1];
      i += 1;
    } else {
      console.error(`ops-env-inventory-check: unknown or incomplete flag: ${argv[i]}`);
      return 2;
    }
  }
  let result;
  try {
    result = checkInventory(resolve(repo));
  } catch (err) {
    console.error(`ops-env-inventory-check: ${err.message}`);
    return 2;
  }
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.missing.length === 0) {
    console.log(
      `ops-env-inventory-check: all ${result.required.length} required names are documented.`,
    );
  } else {
    console.error('ops-env-inventory-check: names missing from docs/ops/env-var-inventory.md:');
    for (const name of result.missing) console.error(`  - ${name}`);
  }
  return result.missing.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = run(process.argv.slice(2));
}

// Shared logic for the agent guard hook (.claude/hooks/guard.mjs) and the verify gate
// (scripts/verify-gate.mjs). Pure decisions live here so tests/agent-guards.test.ts can exercise them.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

export const STAMP_PATH = '.claude/.verify-stamp.json';

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const nulList = (out) => out.split('\0').filter(Boolean);

/** Every path that differs from HEAD, staged or not, plus untracked files git doesn't ignore. */
export function changedPaths(root) {
  const tracked = nulList(git(root, ['diff', 'HEAD', '--name-only', '-z']));
  const untracked = nulList(git(root, ['ls-files', '--others', '--exclude-standard', '-z']));
  return [...new Set([...tracked, ...untracked])].filter((p) => p !== STAMP_PATH).sort();
}

/**
 * A hash of HEAD plus the content of every changed path. Staging a file does not change it,
 * so `verify` then `git add -A && git commit` still matches; editing anything afterwards does.
 */
export function worktreeFingerprint(root) {
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  const hash = createHash('sha256').update(`head ${head}\n`);
  for (const path of changedPaths(root)) {
    const file = join(root, path);
    const content = existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'deleted';
    hash.update(`${path}\0${content}\n`);
  }
  return hash.digest('hex');
}

export function readStamp(root) {
  try {
    return JSON.parse(readFileSync(join(root, STAMP_PATH), 'utf8'));
  } catch {
    return null;
  }
}

/** Splits a shell line into its separate commands, so `git add -A && git commit` is seen as two. */
const segments = (command) => command.split(/&&|\|\||[;|\n]/).map((s) => s.trim());

const COMMIT = /^(?:\S+=\S+\s+)*git(?:\s+-[cC]\s+\S+|\s+--[\w-]+(?:=\S+)?)*\s+commit\b/;
const unquoted = (s) => s.replace(/"[^"]*"|'[^']*'/g, '""');
const commitSegments = (command) => segments(unquoted(command)).filter((s) => COMMIT.test(s) && !/\s--help\b/.test(s));

export function isGitCommit(command) {
  return commitSegments(command).length > 0;
}

export function skipsHooks(command) {
  return commitSegments(command).some((s) => /\s(--no-verify|-n)\b/.test(s));
}

export function isProductionDeploy(command) {
  return segments(command).some((s) => /^(?:npx\s+)?vercel\b/.test(s) && /\s--prod(?:uction)?\b|\sdeploy\s+--target[= ]production\b|\spromote\b/.test(s));
}

/** Changes that cannot affect the build or the database: docs only. */
export function isDocsOnly(paths) {
  return paths.length > 0 && paths.every((p) => /\.md$/i.test(p) && !p.startsWith('app/') && !p.startsWith('supabase/'));
}

/** Decision for a shell command. Returns null to allow, or a reason to block. */
export function shellDecision(command, { fingerprint, stamp, paths }) {
  const committing = isGitCommit(command);
  const deploying = isProductionDeploy(command);
  if (!committing && !deploying) return null;
  if (committing && skipsHooks(command)) {
    return 'Commits must not skip hooks (--no-verify). Remove the flag and run `npm run verify:gate` first.';
  }
  if (committing && paths && isDocsOnly(paths)) return null;
  const action = deploying ? 'A production deploy' : 'This commit';
  if (!stamp) {
    return `${action} is blocked: no verification stamp. Run \`npm run verify:gate\` (or hand off to the predeploy-verifier agent) and retry once it passes.`;
  }
  if (stamp.fingerprint !== fingerprint) {
    return `${action} is blocked: files changed after the last passing \`npm run verify:gate\` (${stamp.at}). Run it again on the current tree.`;
  }
  if (deploying && !stamp.e2e) {
    return 'A production deploy needs the end-to-end suite too. Run `npm run verify:gate -- --e2e` and retry.';
  }
  return null;
}

/** Decision for a file edit. Returns null to allow, or a reason to block. */
export function editDecision(filePath, root, { inHead }) {
  if (!filePath) return null;
  const rel = (isAbsolute(filePath) ? relative(root, filePath) : filePath).split(sep).join('/');
  if (rel.startsWith('../')) return null;
  const name = rel.split('/').pop() ?? '';
  if (/^\.env/.test(name) && name !== '.env.example') {
    return `${rel} holds live keys and is never edited by an agent. Ask the user to change it, and document new variables in .env.example and scripts/check-env.ts.`;
  }
  if (/^supabase\/migrations\/[^/]+\.sql$/.test(rel) && inHead(rel)) {
    return `${rel} is already committed, so it may already be applied to a database. Write a new migration instead (next 14-digit version, see CLAUDE.md "Migration safety"). Generated files change only through \`npm run db:generate\`.`;
  }
  return null;
}

export function fileInHead(root, rel) {
  try {
    execFileSync('git', ['cat-file', '-e', `HEAD:${rel}`], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

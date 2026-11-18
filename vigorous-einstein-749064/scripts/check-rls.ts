// Static safety checks over every Supabase migration, aimed at the mistakes that break tenant isolation.
// It complements tests/rls.test.ts, which runs the migrations on PGlite and proves the policies behave.
//
//   npm run db:rls            check all migrations
//   npm run db:rls -- --json  machine-readable report (used by the migration-safety-reviewer agent)
//
// Errors fail the run. Warnings are printed and do not fail it.
// A line may opt out of one finding with a trailing or preceding comment:  -- rls-ok: <reason>
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MIGRATIONS_DIR = 'supabase/migrations';

export type Finding = { level: 'error' | 'warning'; file: string; line: number; rule: string; message: string };
export type Migration = { file: string; sql: string };

const ALLOW = /--\s*rls-ok:\s*\S/i;

/** Replaces comments with spaces, keeping offsets and line numbers intact. */
export function blankComments(sql: string): string {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    if (sql.startsWith('--', i)) {
      const end = sql.indexOf('\n', i);
      const stop = end === -1 ? sql.length : end;
      out += ' '.repeat(stop - i);
      i = stop;
    } else if (sql.startsWith('/*', i)) {
      const end = sql.indexOf('*/', i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      out += sql.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else {
      out += sql[i];
      i++;
    }
  }
  return out;
}

const lineAt = (sql: string, index: number) => sql.slice(0, index).split('\n').length;

function allowed(raw: string, line: number): boolean {
  const lines = raw.split('\n');
  return ALLOW.test(lines[line - 1] ?? '') || ALLOW.test(lines[line - 2] ?? '');
}

const tableName = (name: string) => name.replace(/"/g, '').toLowerCase();

/** Every `create function` statement with its body (the dollar-quoted part) cut out. */
function functionHeaders(sql: string): Array<{ index: number; header: string }> {
  const found: Array<{ index: number; header: string }> = [];
  const start = /create\s+(or\s+replace\s+)?function\s/gi;
  let m: RegExpExecArray | null;
  while ((m = start.exec(sql))) {
    const open = /\$([a-z_]*)\$/i.exec(sql.slice(m.index));
    if (!open) continue;
    const bodyStart = m.index + open.index + open[0].length;
    const bodyEnd = sql.indexOf(open[0], bodyStart);
    if (bodyEnd === -1) continue;
    const semi = sql.indexOf(';', bodyEnd + open[0].length);
    const tail = sql.slice(bodyEnd + open[0].length, semi === -1 ? sql.length : semi);
    found.push({ index: m.index, header: sql.slice(m.index, m.index + open.index) + ' ' + tail });
    start.lastIndex = bodyEnd + open[0].length;
  }
  return found;
}

export function checkMigrations(migrations: Migration[]): Finding[] {
  const findings: Finding[] = [];
  const created = new Map<string, { file: string; line: number }>();
  const secured = new Set<string>();
  const dropped = new Set<string>();

  for (const { file, sql: raw } of migrations) {
    const sql = blankComments(raw);
    const report = (level: Finding['level'], index: number, rule: string, message: string) => {
      const line = lineAt(sql, index);
      if (!allowed(raw, line)) findings.push({ level, file, line, rule, message });
    };

    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?("?[a-z_][a-z0-9_]*"?)\s*\(/gi)) {
      const before = sql.slice(Math.max(0, (m.index ?? 0) - 40), m.index);
      if (/\b(temp|temporary)\s+$/i.test(before)) continue;
      const name = tableName(m[1]);
      if (!created.has(name)) created.set(name, { file, line: lineAt(sql, m.index ?? 0) });
      dropped.delete(name);
    }
    for (const m of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?("?[a-z_][a-z0-9_]*"?)\s+enable\s+row\s+level\s+security/gi)) {
      secured.add(tableName(m[1]));
    }
    for (const m of sql.matchAll(/drop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?("?[a-z_][a-z0-9_]*"?)/gi)) {
      dropped.add(tableName(m[1]));
      report('warning', m.index ?? 0, 'destructive', `drops table ${tableName(m[1])}; confirm the data is migrated or no longer needed`);
    }

    for (const m of sql.matchAll(/disable\s+row\s+level\s+security/gi)) {
      report('error', m.index ?? 0, 'rls-disabled', 'turns row level security off');
    }
    for (const m of sql.matchAll(/no\s+force\s+row\s+level\s+security/gi)) {
      report('error', m.index ?? 0, 'rls-unforced', 'removes forced row level security');
    }

    for (const { index, header } of functionHeaders(sql)) {
      if (/security\s+definer/i.test(header) && !/set\s+search_path/i.test(header)) {
        report('error', index, 'definer-search-path', 'a security definer function must pin its search_path (set search_path = \'\')');
      }
    }

    for (const m of sql.matchAll(/\bgrant\s+([^;]*?)\s+to\s+([^;]+)/gi)) {
      const roles = m[2].toLowerCase();
      if (/\b(anon|public)\b/.test(roles.replace(/public\.\S+/g, ''))) {
        report('error', m.index ?? 0, 'grant-anon', `grants ${m[1].trim().split(/\s+/)[0]} to ${m[2].trim()}; anonymous visitors must not reach tenant data`);
      }
    }

    for (const m of sql.matchAll(/create\s+policy\s+[^;]+/gi)) {
      const policy = m[0];
      if (/\bto\s+(anon|public)\b/i.test(policy)) {
        report('error', m.index ?? 0, 'policy-anon', 'a policy for anon or public roles exposes rows without a session');
      }
      if (/\b(using|with\s+check)\s*\(\s*true\s*\)/i.test(policy)) {
        report('error', m.index ?? 0, 'policy-true', 'a policy of (true) lets every caller through; scope it to public.user_company_id()');
      }
      if (/\bfor\s+all\b/i.test(policy)) {
        report('warning', m.index ?? 0, 'policy-for-all', 'FOR ALL policies are hard to audit; prefer one policy per command');
      }
    }

    for (const m of sql.matchAll(/\btruncate\s+(?:table\s+)?(?:only\s+)?(?:public\.)?[a-z_]/gi)) {
      const prefix = sql.slice(Math.max(0, (m.index ?? 0) - 20), m.index);
      if (/revoke\s+$|grant\s+$|,\s*$/i.test(prefix)) continue;
      report('warning', m.index ?? 0, 'destructive', 'truncates a table');
    }
    for (const m of sql.matchAll(/alter\s+table\s+[^;]*?\bdrop\s+column\b/gi)) {
      report('warning', m.index ?? 0, 'destructive', 'drops a column; ship the code that stops reading it first');
    }
  }

  for (const [name, at] of created) {
    if (!secured.has(name) && !dropped.has(name)) {
      const raw = migrations.find((m) => m.file === at.file)?.sql ?? '';
      if (!allowed(raw, at.line)) {
        findings.push({ level: 'error', file: at.file, line: at.line, rule: 'rls-missing', message: `table public.${name} never has row level security enabled` });
      }
    }
  }
  return findings;
}

export function loadMigrations(dir = MIGRATIONS_DIR): Migration[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((file) => ({ file, sql: readFileSync(join(dir, file), 'utf8') }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const migrations = loadMigrations();
  const findings = checkMigrations(migrations);
  const errors = findings.filter((f) => f.level === 'error');
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ migrations: migrations.length, errors: errors.length, findings }, null, 2));
  } else {
    for (const f of findings) console[f.level === 'error' ? 'error' : 'warn'](`${f.level.toUpperCase()} ${f.file}:${f.line} [${f.rule}] ${f.message}`);
    console.log(`check-rls: ${migrations.length} migrations, ${errors.length} errors, ${findings.length - errors.length} warnings.`);
  }
  if (errors.length) process.exitCode = 1;
}

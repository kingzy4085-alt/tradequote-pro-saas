// Code-health quarantine guards (Lane AE). Pure filesystem / import-graph
// checks: no app code is imported, so these run anywhere vitest runs.
// Inventory and rationale: docs/code-health.md
//
// These guards are written to pass both before and after the queued
// cleanup PR deletes the dead files: they pin import direction and
// redirects, never the existence of a quarantined file.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const CODE_RE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const SKIP_DIRS = new Set(['.git', 'node_modules', '.next', '.next-test', '.claude', '.lucky']);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(relative(ROOT, full).split('\\').join('/'));
  }
  return out;
}

const allFiles = walk(ROOT);
const codeFiles = allFiles.filter((p) => CODE_RE.test(p));
const fileSet = new Set(allFiles);
const source = new Map<string, string>();
for (const p of codeFiles) source.set(p, readFileSync(join(ROOT, p), 'utf8'));

const IMPORT_RE = /(?:from\s+|import\s*\(\s*|require\(\s*|import\s+)['"]([^'"]+)['"]/g;

function resolveImport(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = spec.slice(2);
  else if (spec.startsWith('.')) {
    const parts = fromFile.split('/').slice(0, -1);
    for (const seg of spec.split('/')) {
      if (seg === '..') parts.pop();
      else if (seg !== '.') parts.push(seg);
    }
    base = parts.join('/');
  } else return null; // bare package import
  const candidates = [
    base,
    ...['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].map((e) => base + e),
    ...['.ts', '.tsx', '.js', '.jsx'].map((e) => `${base}/index${e}`),
  ];
  return candidates.find((c) => fileSet.has(c)) ?? `UNRESOLVED:${base}`;
}

/** resolved target -> set of importer paths */
const importers = new Map<string, Set<string>>();
for (const [file, text] of source) {
  for (const match of text.matchAll(IMPORT_RE)) {
    const target = resolveImport(file, match[1]);
    if (!target) continue;
    if (!importers.has(target)) importers.set(target, new Set());
    importers.get(target)!.add(file);
  }
}

const isLive = (p: string) =>
  p.startsWith('app/') || p.startsWith('components/') || p.startsWith('lib/') || p.startsWith('calculators/');
const liveImportersOf = (target: string) => [...(importers.get(target) ?? [])].filter(isLive);

describe('quarantined / dead files stay out of live routes', () => {
  // docs/code-health.md section 1: zero or test-only importers at audit time.
  // Deleting these files in the cleanup PR keeps this green; wiring any of
  // them into live code turns it red.
  it.each([
    'lib/assistant-system-prompt.ts',
    'lib/is-public.ts',
    'lib/assistant-provider.ts', // singular; live code uses assistant-providers.ts
  ])('%s is not imported by live code', (target) => {
    expect(liveImportersOf(target)).toEqual([]);
  });

  it('marketing/, sales/, outreach/ and .next-test/ are not imported by live code', () => {
    // One known coupling at audit time (docs/code-health.md section 2):
    // the outreach scheduler reads its warmup schedule JSON from the
    // quarantined tree. Pin it as the only exception so the coupling
    // cannot spread; moving that JSON into lib/ removes the exception.
    const KNOWN_COUPLING = 'lib/outreach-schedule.ts -> outreach/warmup-schedule.json';
    const offenders: string[] = [];
    for (const [target, from] of importers) {
      if (/^(marketing|sales|outreach|\.next-test)\//.test(target)) {
        for (const f of from) if (isLive(f)) offenders.push(`${f} -> ${target}`);
      }
    }
    expect(offenders.filter((o) => o !== KNOWN_COUPLING)).toEqual([]);
  });

  it('every @/ and relative import resolves', () => {
    const unresolved = [...importers.keys()].filter((t) => t.startsWith('UNRESOLVED:'));
    expect(unresolved).toEqual([]);
  });
});

describe('no new dead code in lib/ components/ app/', () => {
  const ENTRY_RE =
    /^app\/.*(page|layout|route|loading|error|not-found|template|global-error|opengraph-image|icon|apple-icon|sitemap|robots|manifest)\.(tsx?|jsx?)$/;
  // The exact allowlist from docs/code-health.md section 1. Shrink it as the
  // cleanup PR deletes files; never grow it without updating that doc.
  const KNOWN_DEAD = new Set([
    'lib/assistant-system-prompt.ts',
    'lib/is-public.ts',
    'lib/assistant-provider.ts', // test-only importer, still dead for live code
  ]);

  it('every non-entry file has a live or test/script importer', () => {
    const dead = codeFiles.filter((p) => {
      if (!/^(lib|components|app)\//.test(p) || ENTRY_RE.test(p)) return false;
      const from = importers.get(p);
      return (!from || from.size === 0) && !KNOWN_DEAD.has(p);
    });
    expect(dead).toEqual([]);
  });

  it('lib/assistant-provider.ts (singular) gains no live importer', () => {
    // Covered above, restated because the singular/plural pair is the
    // easiest accidental rewire in the repo.
    expect(liveImportersOf('lib/assistant-provider.ts')).toEqual([]);
    expect(liveImportersOf('lib/assistant-providers.ts').length).toBeGreaterThan(0);
  });

  it('no new dead exports in lib/assistant*', () => {
    const KNOWN_DEAD_EXPORTS = new Set([
      'sanitizeAssistantText',
      'toolStatus',
      'assistantSystemPrompt',
      // lib/assistant.ts internal constants/helpers, exported but unreferenced
      'MAX_HISTORY',
      'MAX_MESSAGE_CHARS',
      'recordSearchTool',
      'costingRank',
      'collectSources',
    ]);
    const allText = [...source.values()].join('\n');
    const offenders: string[] = [];
    for (const [file, text] of source) {
      if (!/^lib\/assistant[^/]*\.ts$/.test(file)) continue;
      for (const match of text.matchAll(/export (?:async )?(?:function|const|class) ([A-Za-z0-9_]+)/g)) {
        const name = match[1];
        const uses = allText.split(new RegExp(`\\b${name}\\b`)).length - 1;
        const ownFileUses = text.split(new RegExp(`\\b${name}\\b`)).length - 1;
        if (uses - ownFileUses === 0 && !KNOWN_DEAD_EXPORTS.has(name)) offenders.push(`${file}: ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('duplicate modules redirect, never fork', () => {
  const modulesText = readFileSync(join(ROOT, 'lib/modules.ts'), 'utf8');
  const slugs = [...modulesText.matchAll(/slug: '([^']+)'/g)].map((m) => m[1]);
  const tables = [...modulesText.matchAll(/table: '([^']+)'/g)].map((m) => m[1]);

  it('module slugs and tables are unique', () => {
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(tables).size).toBe(tables.length);
  });

  it('legacy MODULE_REDIRECTS point at real slugs and shadow none', () => {
    const block = modulesText.match(/MODULE_REDIRECTS[^=]*= \{([^}]*)\}/)?.[1] ?? '';
    const pairs = [...block.matchAll(/'?([a-z0-9-]+)'?: '([a-z0-9-]+)'/g)];
    expect(pairs.length).toBeGreaterThan(0);
    for (const [, from, to] of pairs) {
      expect(slugs, `${from} -> ${to}`).toContain(to);
      expect(slugs, `${from} must not also be a live slug`).not.toContain(from);
    }
  });

  it('Field Logs duplicate stays hidden and redirecting (or is removed)', () => {
    if (!slugs.includes('field-logs')) return; // full removal is allowed
    const def = modulesText.match(/slug: 'field-logs'[^}]*\}/)?.[0] ?? '';
    expect(def).toContain('hidden: true');
    const modulePage = readFileSync(join(ROOT, 'app/(app)/[module]/page.tsx'), 'utf8');
    expect(modulePage).toContain('mod.hidden');
    expect(modulePage).toContain('/daily-logs');
    expect(existsSync(join(ROOT, 'app/(app)/field-logs/page.tsx'))).toBe(false);
  });

  it('/invoices/draws keeps redirecting to /progress-billing', () => {
    const draws = readFileSync(join(ROOT, 'app/(app)/invoices/draws/page.tsx'), 'utf8');
    expect(draws).toContain("redirect('/progress-billing')");
  });

  it('route URLs are unique ignoring route groups', () => {
    const urls = new Map<string, string>();
    const dupes: string[] = [];
    for (const p of allFiles) {
      if (!/^app\/.*\/(page|route)\.tsx?$/.test(p) && !/^app\/(page|route)\.tsx?$/.test(p)) continue;
      const url =
        '/' +
        p
          .replace(/^app\//, '')
          .replace(/\/(page|route)\.tsx?$/, '')
          .split('/')
          .filter((seg) => !(seg.startsWith('(') && seg.endsWith(')')))
          .join('/');
      if (urls.has(url)) dupes.push(`${url}: ${urls.get(url)} + ${p}`);
      else urls.set(url, p);
    }
    expect(dupes).toEqual([]);
    expect(urls.size).toBeGreaterThan(100);
  });
});

describe('build artifacts stay out of deploys', () => {
  it('.vercelignore excludes .next-* build output', () => {
    const ignore = readFileSync(join(ROOT, '.vercelignore'), 'utf8');
    expect(ignore.split('\n').map((l) => l.trim())).toContain('.next-*');
  });
});

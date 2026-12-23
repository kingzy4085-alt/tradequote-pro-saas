import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Dependency / supply-chain guards. See docs/dependencies.md for the audit
// these pins come from (2026-12-20, release/v1 acb856d). A dependency change
// should fail here first, then update the pin and the doc in the same PR —
// that is the point: upgrades are deliberate, never silent lockfile drift.

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const nvmrc = readFileSync('.nvmrc', 'utf8').trim();

const deps: Record<string, string> = pkg.dependencies;
const devDeps: Record<string, string> = pkg.devDependencies;
const allDirect = { ...deps, ...devDeps };
const lockPackages: Record<string, any> = lock.packages;

function locked(name: string) {
  return lockPackages[`node_modules/${name}`];
}

describe('runtime pins', () => {
  it('keeps Node on 22.x everywhere it is declared', () => {
    // supabase-js 2.118 needs >=22; @sentry/nextjs 11 excludes <22.12.
    expect(pkg.engines.node).toBe('>=22.18.0 <23');
    expect(nvmrc).toBe('22');
  });

  it('keeps the postcss override that dedupes Next’s copy', () => {
    expect(pkg.overrides).toEqual({ next: { postcss: '$postcss' } });
  });
});

describe('direct dependency inventory', () => {
  it('matches the audited set — adding/removing a dep updates docs/dependencies.md too', () => {
    expect(Object.keys(deps).sort()).toEqual([
      '@google/generative-ai',
      '@sentry/nextjs',
      '@supabase/ssr',
      '@supabase/supabase-js',
      'lucide-react',
      'next',
      'react',
      'react-dom',
      'stripe',
      'zod',
    ]);
    expect(Object.keys(devDeps).sort()).toEqual([
      '@electric-sql/pglite',
      '@types/node',
      '@types/react',
      '@types/react-dom',
      'autoprefixer',
      'postcss',
      'tailwindcss',
      'typescript',
      'vitest',
    ]);
  });

  it('uses only plain semver ranges (no *, latest, git, file, or URL specifiers)', () => {
    for (const [name, range] of Object.entries(allDirect)) {
      expect(range, name).toMatch(/^\^?\d+\.\d+\.\d+$/);
    }
  });

  it('exact-pins the framework, icons, and React types', () => {
    expect(deps.next).toBe('15.5.29');
    expect(deps.react).toBe('19.3.1');
    expect(deps['react-dom']).toBe('19.3.1');
    expect(deps['lucide-react']).toBe('0.545.0');
    expect(devDeps['@types/react']).toBe('19.3.0');
    expect(devDeps['@types/react-dom']).toBe('19.3.0');
  });

  it('keeps react and react-dom on the identical version', () => {
    expect(deps.react).toBe(deps['react-dom']);
    expect(locked('react').version).toBe(locked('react-dom').version);
  });

  it('holds every other direct dep inside its audited major (minor for 0.x)', () => {
    // Majors are deliberate migrations — see the upgrade order in
    // docs/dependencies.md. 0.x minors are breaking, so pin those tighter.
    const ceilings: Record<string, RegExp> = {
      '@google/generative-ai': /^\^0\.24\.\d+$/,
      '@sentry/nextjs': /^\^11\.\d+\.\d+$/,
      '@supabase/ssr': /^\^0\.5\.\d+$/,
      '@supabase/supabase-js': /^\^2\.\d+\.\d+$/,
      stripe: /^\^14\.\d+\.\d+$/,
      zod: /^\^4\.\d+\.\d+$/,
      '@electric-sql/pglite': /^\^0\.4\.\d+$/,
      '@types/node': /^\^(20|22)\.\d+\.\d+$/,
      autoprefixer: /^\^10\.\d+\.\d+$/,
      postcss: /^\^8\.\d+\.\d+$/,
      tailwindcss: /^\^3\.4\.\d+$/,
      typescript: /^\^5\.\d+\.\d+$/,
      vitest: /^\^2\.\d+\.\d+$/,
    };
    for (const [name, pattern] of Object.entries(ceilings)) {
      expect(allDirect[name], name).toMatch(pattern);
    }
  });
});

describe('lockfile integrity', () => {
  it('is lockfileVersion 3 and mirrors package.json at the root', () => {
    expect(lock.lockfileVersion).toBe(3);
    expect(lockPackages[''].dependencies).toEqual(deps);
    expect(lockPackages[''].devDependencies).toEqual(devDeps);
    expect(lockPackages[''].engines).toEqual(pkg.engines);
  });

  it('locks every direct dep, exact pins at exactly the pinned version', () => {
    for (const name of Object.keys(allDirect)) {
      expect(locked(name)?.version, name).toMatch(/^\d+\.\d+\.\d+/);
    }
    for (const [name, range] of Object.entries(allDirect)) {
      if (!range.startsWith('^')) {
        expect(locked(name).version, name).toBe(range);
      }
    }
  });

  it('resolves everything from the npm registry with integrity hashes', () => {
    for (const [path, entry] of Object.entries(lockPackages)) {
      if (!path) continue;
      expect(entry.resolved, path).toMatch(/^https:\/\/registry\.npmjs\.org\//);
      expect(entry.integrity, path).toMatch(/^sha512-/);
    }
  });

  it('has no deprecated packages', () => {
    const deprecated = Object.entries(lockPackages)
      .filter(([, entry]) => entry.deprecated)
      .map(([path]) => path);
    expect(deprecated).toEqual([]);
  });

  it('limits install scripts to the audited set', () => {
    const names = Object.entries(lockPackages)
      .filter(([, entry]) => entry.hasInstallScript)
      .map(([path]) => path.split('node_modules/').pop())
      .sort();
    expect(names).toEqual(['esbuild', 'esbuild', 'fsevents']);
  });
});

describe('licences', () => {
  const permissive = new Set([
    'MIT',
    'Apache-2.0',
    'ISC',
    'BSD-3-Clause',
    '0BSD',
    'BlueOak-1.0.0',
    'CC-BY-4.0',
  ]);
  // Reviewed exceptions (docs/dependencies.md): transitive native/tooling
  // binaries only. A new copyleft/source-available dep needs an explicit
  // decision recorded there, not just a green install.
  const restrictedAllowedFor: Record<string, RegExp> = {
    'MPL-2.0': /^lightningcss(-|$)/,
    'LGPL-3.0-or-later': /^@img\/sharp(-|$)/,
    'FSL-1.1-Apache-2.0': /^sentry$/,
  };

  it('every locked package carries an allowlisted licence', () => {
    for (const [path, entry] of Object.entries(lockPackages)) {
      if (!path) continue;
      const name = path.split('node_modules/').pop()!;
      expect(entry.license, path).toBeTruthy();
      for (const token of String(entry.license).split(/\s+AND\s+/)) {
        if (permissive.has(token)) continue;
        const allowedFor = restrictedAllowedFor[token];
        expect(allowedFor, `${path}: unreviewed licence ${token}`).toBeTruthy();
        expect(name, `${path}: ${token} only reviewed for specific packages`).toMatch(allowedFor);
      }
    }
  });
});

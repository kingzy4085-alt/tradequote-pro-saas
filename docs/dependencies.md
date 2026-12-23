# Dependencies and supply chain

Audit date: 2026-12-20. Base: `release/v1` at `acb856d`. Method: offline static
analysis of `package.json` + `package-lock.json` (lockfileVersion 3) and an
import scan of the source tree. No packages were installed or changed, and
`npm audit` was **not** run in this lane (it needs the network); CI already runs
`npm audit --audit-level=high` as a non-blocking step. Treat vulnerability
status as *unverified by this audit* until that CI output is read.

Guard tests: `tests/dependency-guards.test.ts`. They pin the facts below so a
dependency change is a deliberate, reviewed diff (update this file and the
guards in the same PR), never a silent lockfile drift.

## Runtime

- Node: `engines.node = ">=22.18.0 <23"`, `.nvmrc` = `22`. CI uses
  `node-version-file: .nvmrc` and `npm ci`. Keep Vercel's Node version on 22.x
  to match; nothing in the repo enforces it on Vercel.
- No `.npmrc`, so `engine-strict` is off: a wrong local Node only warns.
  `@supabase/supabase-js` 2.118.0 requires Node >= 22, and
  `@sentry/nextjs` 11.28.0 excludes early 22.x (< 22.12) — that is presumably
  why the floor is 22.18. Do not lower it.
- `@types/node` is locked at 20.19.43 while the runtime is Node 22. Types lag
  the runtime, so typecheck can miss Node 22 APIs and can also accept removed
  Node 20 behaviour. Low risk, but align to `^22` in the next tooling PR
  (types-only change, run typecheck + full tests).

## Direct dependencies (10 runtime, 9 dev)

Runtime:

| Package | Declared | Locked | Licence | Used in |
| --- | --- | --- | --- | --- |
| next | 15.5.29 (exact) | 15.5.29 | MIT | ~176 files |
| react | 19.3.1 (exact) | 19.3.1 | MIT | ~106 files |
| react-dom | 19.3.1 (exact) | 19.3.1 | MIT | ~34 files |
| @supabase/supabase-js | ^2.39.8 | 2.118.0 | MIT | ~24 files |
| @supabase/ssr | ^0.5.2 | 0.5.2 | MIT | 4 files (browser/server/middleware + 1 test) |
| zod | ^4.6.7 | 4.6.7 | MIT | ~34 files |
| lucide-react | 0.545.0 (exact) | 0.545.0 | ISC | ~19 files |
| @sentry/nextjs | ^11.28.0 | 11.28.0 | MIT | 6 files (instrumentation/config) |
| stripe | ^14.21.0 | 14.25.0 | MIT | 5 files (billing, webhook, closure) |
| @google/generative-ai | ^0.24.1 | 0.24.1 | Apache-2.0 | 3 files (2 AI routes + 1 test) |

Dev:

| Package | Declared | Locked | Licence | Used in |
| --- | --- | --- | --- | --- |
| vitest | ^2.1.8 | 2.1.8 | MIT | ~108 test files |
| @electric-sql/pglite | ^0.4.3 | 0.4.3 | Apache-2.0 | 6 test files (in-process Postgres) |
| tailwindcss | ^3.4.19 | 3.4.19 | MIT | postcss + tailwind config |
| postcss | ^8.5.32 | 8.5.35 | MIT | via config + `overrides` (below) |
| autoprefixer | ^10.6.2 | 10.6.2 | MIT | postcss config only |
| typescript | ^5.3.3 | 5.9.3 | Apache-2.0 | typecheck script |
| @types/react | 19.3.0 (exact) | 19.3.0 | MIT | types only (no imports, expected) |
| @types/react-dom | 19.3.0 (exact) | 19.3.0 | MIT | types only |
| @types/node | ^20.11.24 | 20.19.43 | MIT | types only; see Node note above |

Import counts are files importing the package (build output excluded); config-
only and types-only packages legitimately show ~0.

## Findings

1. **Small, clean surface.** 375 locked packages total, every one resolved
   from `registry.npmjs.org` with an integrity hash, none marked deprecated in
   the lockfile, no git/file/URL/`latest`/`*` specifiers. Only install scripts
   in the tree are `esbuild` (x2 versions) and `fsevents` — normal, but any new
   install script should get a human look (guard test enforces this list).
2. **Exact pins where it matters.** next/react/react-dom/lucide-react and the
   React types are exact-pinned. react and react-dom must always move together
   (react-dom's peer is `react ^19.3.1`); the guard test checks they match.
3. **Caret ranges that have already drifted far.** `^2.39.8` supabase-js is
   locked at 2.118.0 and `^5.3.3` typescript at 5.9.3. That is fine — the
   lockfile is the truth and `npm ci` respects it — but declared ranges no
   longer describe what runs. When a package is next touched, tighten its
   declared range to near the locked version so the next `npm update` is a
   small step, not a leap. 0.x packages (`@supabase/ssr`, `lucide-react`,
   `@electric-sql/pglite`, `@google/generative-ai`) treat minor bumps as
   breaking; caret on 0.x already limits that, and the guards pin the minor.
4. **`overrides` forces Next's postcss** to the top-level `postcss`
   (`"next": { "postcss": "$postcss" }`). Keep it: it prevents a second,
   older postcss copy inside Next. Removing it needs a stated reason.
5. **Duplicate versions are transitive and mostly harmless.** Two `vite`
   majors (5.4.21 via vitest 2, 8.4.4 via @sentry/nextjs) and two `esbuild`
   (0.21.5 / 0.28.2) plus their platform binaries; also `picomatch`,
   `estree-walker`, `glob-parent`, `@vitest/pretty-format`, `@oxc-project/types`.
   The vite/esbuild split disappears when vitest moves off v2 (see order
   below); do not hand-dedupe.
6. **No dead direct dependencies found.** Every direct dependency is imported
   or referenced by config/scripts/types. `autoprefixer` is config-only and
   would be dropped as part of a Tailwind 4 migration, not before.
7. **Stale advisory docs.** README "Known security advisories" and the CI
   audit-step comment still describe Next 14.2.35; the app is on 15.5.29.
   Those files are outside this lane's fence — update them after reading a
   fresh `npm audit` result, and drop CI's `continue-on-error` once audit is
   clean at `high`. Dependabot runs weekly but ignores `vitest` entirely, so
   the vitest/vite/esbuild dev chain gets no automated PRs; that chain was the
   other half of the old advisory note. Revisit the ignore when vitest is
   upgraded.

## Licences (from lockfile metadata, all 375 packages)

MIT 304, Apache-2.0 24, ISC 10, BlueOak-1.0.0 6, BSD-3-Clause 2, 0BSD 1,
CC-BY-4.0 1 (`caniuse-lite` data), MPL-2.0 12, LGPL-3.0-or-later 10 plus
4 compound `Apache-2.0 AND LGPL-3.0-or-later (AND MIT)`,
FSL-1.1-Apache-2.0 1. No package lacks licence metadata.

The non-permissive ones are all transitive native/tooling pieces, not app
code: MPL-2.0 is `lightningcss` (+ platform binaries, via Next/Sentry
tooling), LGPL is `@img/sharp-libvips-*` / `@img/sharp-*` (Next image stack,
dynamically linked prebuilt binaries), FSL-1.1-Apache-2.0 is the `sentry`
CLI binary package. None of these impose obligations on Scope Iron's own
source as currently used (unmodified, separately distributed binaries), but
they are the reviewed exceptions: the guard test allows MPL/LGPL/FSL **only**
for those named packages. A new copyleft or source-available dependency needs
an explicit decision recorded here, not just a green install. This is an
engineering summary, not legal advice.

## Major upgrades: risk notes and order

Closed Dependabot PRs (#3 tailwind 4, #6 @supabase/ssr 0.12, #23 lucide,
#24 pglite, #22 autoprefixer) were stale; each of these is a deliberate
migration, one at a time, never bundled. Suggested order, lowest blast
radius first:

1. **lucide-react** (exact-pinned 0.545.0, ~19 files). Icon renames/removals
   are the risk; typecheck + a visual pass on icon-heavy pages catches it.
   Keep exact pinning.
2. **@electric-sql/pglite** 0.4.x → newer 0.x. Test-only (6 files), so
   production risk is zero; risk is test fidelity (Postgres version/WASM
   behaviour, RLS tests). Run the db/RLS test files specifically.
3. **vitest 2 → current** (and remove the Dependabot ignore). Dev/CI only,
   but 108 test files ride on it; also collapses the duplicate vite/esbuild.
   Run the full suite; watch for changed defaults (pool, timeouts, mocking).
4. **@supabase/ssr 0.5.2 → 0.12.x.** Small surface (4 files) but it is the
   auth cookie/session path — highest consequence per line. Cookie option
   APIs changed across 0.x releases. Needs signed-in proof: login, session
   refresh in middleware, logout, auth callback. Pair with checking
   supabase-js peer range at the same time, but land separately if possible.
5. **stripe 14 → current major.** 5 files, but money path: checkout, webhook
   signature verification, company closure. Stripe majors bump the default
   API version; pin/confirm the API version in code and re-proof webhook +
   checkout in test mode before production.
6. **tailwindcss 3.4 → 4** (drop autoprefixer in the same PR). CSS-first
   config, PostCSS plugin moves to `@tailwindcss/postcss`, utility renames.
   Every page's styling is in scope: needs a visual sweep, not just tests.
   Do it when there is time to look at screens, not during a launch push.
7. **next 15.5 → 16 / react 19.x.** Framework majors last and alone: read the
   bundled Next docs (`node_modules/next/dist/docs/`, per AGENTS.md), expect
   middleware/config/API changes, and re-proof signed-in production. Sentry's
   peer range already allows Next 16; recheck every other peer at that time.
   Patch/minor Next and React updates within 15.5/19.3 should still be taken
   promptly for security fixes — exact pins mean they only move when someone
   deliberately bumps them, so check monthly.

Also watch: `@google/generative-ai` 0.24.1 is Google's legacy JS SDK line
(successor is `@google/genai`); only 3 files, migrate when AI routes are next
touched rather than as its own emergency. `zod` 4 and `@sentry/nextjs` 11 are
current majors; take their minors normally.

## Update cadence

- **Weekly:** Dependabot already opens PRs. Merge patch/minor PRs for runtime
  deps after CI (typecheck + tests + build) and a preview deploy; one
  dependency per PR so a bad bump is trivially revertible.
- **Monthly:** check exact-pinned packages (next, react, react-dom,
  lucide-react) for security patches — Dependabot will not move exact pins
  past a patch without a PR someone merges, and nobody is alerted by default.
  Read the CI `npm audit` output even while it is non-blocking.
- **Per major:** its own branch/PR, migration notes read first, affected tests
  named in the PR, preview deploy, signed-in proof for auth/billing/framework
  changes, then production. Update this file and the guard pins in the same PR.
- **Never:** `npm update` across the whole tree, editing the lockfile by hand,
  `--force`/`--legacy-peer-deps` to silence peer conflicts, or bundling a
  dependency major with feature work.

# Code health / dead-code quarantine audit

Lane AE, audited against `release/v1` at `acb856d` (2026-12-20). Static import
scan only — nothing was deleted, no app/lib behaviour was changed, and no
file contents beyond paths/types/counts are recorded here. Guard tests:
`tests/code-health-guards.test.ts`. Snapshot pushes cannot delete files, so
every "delete" below is queued for a cleanup PR made with a real git client
(or per-file API deletes for the small items); see Cleanup order.

## Headline numbers

| Measure | Count |
|---|---|
| Tracked files | 1,743 |
| Tracked `.next-test/` build artifacts | **967 (55% of the repo, ~223 MB working tree)** |
| Code files outside build artifacts | 538 |
| Routes (`app/**/page.tsx` + `route.ts`) | 135 |
| Module slugs / tables in `lib/modules.ts` | 47, no duplicates |
| Test files | 111 (~1.9 MB; 5 `.verify.`, 1 `.db.`) |
| Unimported non-entry code files | 2 |
| Test-only code files | 1 |
| Exports referenced nowhere outside their file | 73 across 33 files |
| TODO / FIXME / XXX markers | **0 / 0 / 0** |
| Root-level files | 72 |

The live import graph is otherwise clean: zero unresolved `@/`/relative
imports, no duplicate module slugs or tables, no duplicate route URLs, and
the calculator files under `lib/calc/calculators/` are all live via
`calculators/catalog.ts` (they only look orphaned if that catalog is missed).

## 1. Delete in cleanup PR (evidence: no live importer)

| Path | Evidence | Notes |
|---|---|---|
| `.next-test/**` (967 files) | Build output; `.vercelignore` already excludes `.next-*` from deploys, nothing imports it | `.gitignore` covers `/.next/` only — add `/.next-test/` (or `/.next-*/`) in the same cleanup PR or it will come back. Largest single win: clone/CI/review noise. History rewrite to reclaim repo size is a separate decision needing explicit approval — do not do it as part of cleanup. |
| `lib/assistant-system-prompt.ts` | Zero importers anywhere (app/lib/components/tests/scripts); its only export `assistantSystemPrompt` is referenced nowhere else | Superseded by the prompt built in `lib/assistant.ts`. Lane #97 tombstone area — coordinate so only one PR deletes it. |
| `lib/is-public.ts` | Zero importers; live `isPublicPath` is defined in `middleware.ts` and every test imports it from there | Stale 4-line duplicate with different (wrong) semantics — dangerous if ever wired up. |
| `lib/assistant-provider.ts` (singular, 327 lines) | Imported only by `tests/assistant-provider.test.ts`; live route `app/api/assistant/route.ts` imports `lib/assistant-providers.ts` (plural) | Near-duplicate provider implementation kept alive by its own test. Delete file + its test together, after confirming plural covers the same cases (`tests/assistant-providers.test.ts` exists). Lane #97 area. |
| `s` (root, no extension) | Stray route-handler fragment, imported by nothing, not a Next route | Rename-or-delete; nothing references it. |
| `leads.csv` (root) | 0 bytes at this tip | Empty placeholder; deleting also removes a scary-looking filename from the public repo root. |
| `Download \`apply-dashboard-compat.ps1\`.ps1`, `Download \`patch_page.py\`.py` | Browser-download filenames with backticks; one-off patch scripts | Backticks in filenames break shell tooling. Archive outside repo if still wanted. |
| `tmp_migration_cleanup/**` (2 files, incl. a `.zip`) | Directory name says temporary | Binary zip in git; move to the locked backup folder. |
| Duplicate-content pairs | `clean-schema-diff.sql` ≡ `unresolved-schema-divergences.sql` (~598 KB each); `BUILD_HANDOFF.md` ≡ `canonical-vs-production.sql` (a Markdown handoff with a `.sql` twin) | Keep one of each, in an archive folder (below), not root. |

## 2. Quarantine (keep in repo, keep out of live routes — guard-tested)

| Area | State at `acb856d` | Pin |
|---|---|---|
| `marketing/` (11 files), `sales/` (5), `outreach/` (18) | Almost no live code imports them; `.vercelignore` excludes `sales` but not `marketing`/`outreach`. **One coupling found by the guard test:** `lib/outreach-schedule.ts` imports `outreach/warmup-schedule.json` — the quarantined tree is load-bearing for the (gated-off) scheduler. Move that JSON into `lib/` before archiving `outreach/` anywhere. | Guard test: no `app/`, `components/`, `lib/`, `calculators/` file imports from these trees, with that single JSON import pinned as the only exception. Content claims are stale (section 4) — lane #103 quarantine; do not publish from these files without a claims pass. |
| Field Logs duplicate | `field-logs` module def in `lib/modules.ts` is `hidden: true`; `app/(app)/[module]/page.tsx` redirects hidden modules to `/daily-logs` (preserving `?project=`); table/API/export preserved via `lib/status-guards.ts`, `lib/related-links.ts`, `components/module-page.tsx` | Guard tests: if the slug exists it stays hidden, the redirect stays, and no dedicated `app/(app)/field-logs/page.tsx` appears. Removal of the module def itself is allowed by the guards (data/API decision, not this lane). |
| Legacy module URLs | `MODULE_REDIRECTS` in `lib/modules.ts`: `customers→crm`, `rfi→rfis`, `purchasing→purchase-orders`, `inventory→warehouse-inventory`, `vehicles→fleet`, `asset-tracking→equipment`; plus `app/(app)/invoices/draws/page.tsx` redirects to `/progress-billing` | Guard tests: every redirect target is a real module slug, no redirect source is also a live slug, draws redirect stays. |
| `database/legacy/` (16 SQL files) | Superseded by `supabase/migrations/` (68 files); nothing executes the legacy tree | Keep for archaeology until schema history is settled; never apply. Consider moving under `docs/archive/` in cleanup so it stops looking like a second source of truth. |
| Root schema dumps / repair SQL / review txt | 15 `.sql` + 14 `.txt` at root, several 290–617 KB (`schema-diff-full.txt`, `production-schema-drift.sql`, `production-public-schema.sql`, `REMOTE-SCHEMA-FULL-DIFF.sql`, `forward-only-candidates.txt`, …); `.vercelignore` already excludes `*.sql`/`*.csv`/`*.ps1` from deploys | Quarantine to `docs/archive/schema-history/` (or the locked backup) in cleanup; root should hold config + README, not forensic dumps. Check each for embedded data before moving — paths only were audited here. |
| Root handoff docs | `BUILD_HANDOFF.md`, `CLAUDE.md`, `COPILOT_HANDOFF.md`, `HANDOFF_PROMPT.md`, `HANDOVER_AUTH_RECOVERY.md`, `STATUS.md`, `ROADMAP.md`, `LAUNCH_LISTINGS.md` | Multiple overlapping status sources that disagree with live pricing/trial (section 4). Pick one status doc, archive the rest. |
| `.claude/` + `.lucky/` (18 tracked files) | Agent tooling config; `.vercelignore` excludes both | Keep if still used; they are not app code and must never be imported by live routes (guard covers import direction generally). |
| `public/sw.js` | Unimported by design — registered from `app/register-sw.tsx`, referenced in `middleware.ts` | Keep. Listed here so future dead-code scans don't flag it. |

## 3. Keep (looks dead, isn't — or not worth the risk)

- **73 unreferenced exports in 33 files** — mostly internal constants/schemas
  exported for tests or future pinning (`lib/calc/electrical-data.ts` 7,
  `lib/exports.ts` 6, `lib/costbook/labour.ts` 6, `lib/ai-estimate.ts` 5,
  `lib/assistant.ts` 5, `lib/attachments.ts` 4, …). De-exporting them is
  churn with breakage risk and zero runtime effect; only the named
  assistant area is guard-pinned against *new* dead exports
  (`sanitizeAssistantText`, `toolStatus` in `lib/assistant-providers.ts` are
  the current allowlist). Revisit if a tree-shaking/bundle audit ever shows
  real cost.
- **`lib/db-types.ts`** — imported only by `scripts/generate-migration.ts`;
  that is its job.
- **`markup_percentage`** — still referenced across estimate editor, items
  API, print pages, helpers and many tests at this tip (23 files). Whatever
  lane #110 concludes about the column, it is not dead code today; do not
  delete references ahead of that decision.
- **Large data files** — `lib/costbook/catalog-electrical.ts` (~47 KB),
  `catalog-building.ts` (~35 KB): priced catalog data, size is expected.

## 4. Stale claims in docs (paths + claim type only)

Live truth: $299 CAD/month, **7-day** trial, no credit card, no tax line,
faceless/async (no demo calls, no phone selling).

| Path | Stale claim type |
|---|---|
| `README.md`, `STATUS.md`, `LAUNCH_LISTINGS.md` | 14-day trial (live: 7-day) |
| `BUILD_HANDOFF.md` | demo-led go-to-market (7 mentions), one non-$299 price |
| `marketing/demo-call-script.md` | demo-call script — contradicts faceless model |
| `marketing/*.md` (all 11), `sales/*.md` (all 5), `outreach/README.md` | demo / call / phone / 14-or-30-day trial claims throughout (counts audited, contents not reproduced) |
| `docs/end-to-end-unison-test.md` | Correct on price/trial/tax — use as the reference when fixing the above |

No phone-call claim was found in the non-quarantined docs. Fix order:
README/STATUS first (public-facing), quarantined trees only if revived.

## 5. TODO/FIXME inventory by severity

- **High (FIXME/XXX): 0.** Nothing in code admits to being broken.
- **Medium (TODO): 0.** Unusual and good; unfinished work is tracked in
  checklists/PRs instead of code comments. Guard test does not pin this —
  a TODO with an owner is fine; silence is not required.
- **Low:** `HACK` appears 7 times in 3 files (`scripts/e2e-local.mjs`,
  `tests/billing.verify.test.ts`, `tests/unit.test.ts`) — test/script
  wording, not production hacks. `legacy` appears 36 times in 16 files,
  mostly the intentional legacy-URL/legacy-data handling above.
  `coming soon` appears once, in a test. No `@deprecated` markers anywhere —
  the dead files in section 1 carry no warning, which is why the guard
  tests pin them by import graph instead.

## 6. Large-file hotspots (split candidates, not dead code)

| File | Size | Note |
|---|---|---|
| `lib/module-tools/field.ts` | ~56 KB | Largest live lib file; field-module tools |
| `lib/module-tools/resources.ts` | ~51 KB | Same pattern |
| `components/module-page.tsx` | ~47 KB / 935 lines | Generic module UI; every module change touches it |
| `lib/modules.ts` | ~40 KB / 719 lines | All 47 module defs + redirects; split by group if it grows |
| `app/(app)/estimates/[id]/estimate-editor.tsx` | ~38 KB | Money-critical editor; split only with tests green |
| `lib/outreach.ts` | ~32 KB | Sending is gated off; size is dormant risk, keep quarantined behaviour |
| `lib/module-tools/controls.ts`, `lib/assistant.ts` | ~31 KB each | — |
| `app/demo/demo-client.tsx` | ~30 KB | Public demo surface; confirm it still matches the faceless funnel |
| `scripts/e2e-local.mjs` (~67 KB), `scripts/generate-migration.ts` (~32 KB) | — | Tooling, not shipped |
| Tests: `tests/billing.verify.test.ts` (~95 KB), `automation.test.ts` (~89 KB), `jobcost.verify.test.ts` (~69 KB), `billing.test.ts`, `jobcost.test.ts`, `automation.verify.test.ts`, `timecards.test.ts` | — | Verify/test pairs duplicate setup; consolidate helpers before adding more |

## Cleanup order (one cleanup PR, real git client, after lane PRs settle)

1. `.next-test/**` delete + `.gitignore` add `/.next-*/` — biggest win, zero
   behaviour risk, do first and alone so the diff is reviewable by stat.
2. Dead trio: `lib/is-public.ts`, `lib/assistant-system-prompt.ts`,
   `lib/assistant-provider.ts` + `tests/assistant-provider.test.ts`
   (coordinate with lane #97 so it isn't deleted twice). Guard allowlist in
   `tests/code-health-guards.test.ts` can then shrink to empty.
3. Root sweep: `s`, `leads.csv`, backtick-named downloads,
   `tmp_migration_cleanup/**`, duplicate-content twins; move schema dumps
   and handoff docs to `docs/archive/` (check contents for embedded data
   before moving anything public).
4. README/STATUS/LAUNCH_LISTINGS trial claim 14-day → 7-day.
5. Decide `marketing/`+`sales/`+`outreach/` fate with lane #103 (archive
   outside repo vs. claims-pass and keep); add the survivors to
   `.vercelignore` either way.
6. Only then consider history rewrite for repo size — separate explicit
   approval, coordinated with the contact-list history decision; never
   bundled into a cleanup PR.

## Guard tests (`tests/code-health-guards.test.ts`)

Pure filesystem/import-graph checks, no app imports, pass both before and
after the cleanup above:

- Quarantined/dead files (`assistant-system-prompt`, `is-public`,
  singular `assistant-provider`, `marketing/`, `sales/`, `outreach/`,
  `.next-test/`) are not imported by any live route/lib/component file.
- No new unimported non-entry files under `lib/`/`components/`/`app/`
  beyond the section-1 allowlist; no new dead exports in `lib/assistant*`.
- Field Logs stays hidden + redirecting (or is removed entirely); legacy
  module redirects point at real slugs and don't shadow live ones;
  `/invoices/draws` keeps redirecting to `/progress-billing`.
- Module slugs/tables unique; route URLs unique ignoring route groups.
- `.vercelignore` keeps excluding `.next-*` build artifacts from deploys.

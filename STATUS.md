# Scope Iron Pro: build status

Last updated 2026-12-20. This file is where things stand. [README.md](README.md) is the setup guide; [ROADMAP.md](ROADMAP.md) is now / next / parked. Older status notes (November 2026, local worktree paths, unpushed branches) were superseded by this rewrite — do not follow them.

## Current truth (quote only this)

- **Offer:** $299 CAD/month for the whole crew (one company, no per-person fee), 7-day free trial, no credit card to start. Checkout adds no sales tax while the business is not GST/PST registered; do not describe the price any other way until registration is confirmed.
- **Trades:** electrical, plumbing, HVAC and general carpenter contractors. Saskatchewan and Alberta first, then across Canada.
- **Model:** faceless and asynchronous. Self-serve signup and written support at support@scopeiron.ca. No sales or support calls, no face on camera. Never publish a personal email or phone number.
- **Email:** Brevo (transactional, trial onboarding, digests, outreach). Not Resend; Supabase auth email goes through Brevo SMTP.
- **AI:** Gemini primary, Groq backup, with app tools. No Anthropic/Claude dependency in the current stack.
- **Stack:** Next.js 15.5.29 (App Router, pinned), React 19.3.1, Supabase (Postgres with row level security, Auth, Storage), Stripe subscriptions, Sentry. Node 22 (see `.nvmrc`). One registry, `lib/modules.ts`, defines the modules; the API, shared module pages and generated migrations follow it.

## Where the code is

- **Production branch:** `release/v1` — the one source of truth. Tip at this writing: `acb856d`.
- **Production site:** scopeiron.ca, deployed from `release/v1` on Vercel. Deployed SHA at this writing: `6d8587f`, behind the branch tip.
- **Why production is behind:** the Vercel Hobby deployment rate limit is blocking deploys. Lane work keeps building in git; merges happen in one batch window, then one production deploy, then signed-in proof on scopeiron.ca. A Vercel preview success is only a pre-merge check, never final proof.
- **Open lane PRs:** #84, #89, #91, #93, #94 and #97–#120 at this writing (AI, calculators, calendar, outreach, landing/SEO, security, help, mobile, dashboard, exports, transactional email, price book, portal, observability, formatting, analytics, parked migrations, templates, API robustness, proof batches, dependencies, ops runbook, and this docs refresh). Nothing in an open PR is live, however green its tests are.
- **Do not** open or merge a wholesale PR from stale snapshots of old feature branches. Diff-audit and quarantine only; delete duplicates or keep old code outside live routes and imports.

## What is built (on `release/v1`)

- Estimating/quoting with trade calculators and regional pricing, proposals with signed client share links, projects, priced change orders, invoices and progress draws with holdback, job costing, timecards with approval locks, daily logs, LOTO permits, tailgate meetings and safety inspections with ordered sign-offs, calendar, clients/CRM, price book, assemblies, file attachments, exports, Command Center dashboard, global search, alerts and daily automation, AI assistant with app tools.
- Sign-up, sign-in, invites, five roles (Owner, Admin, Project Manager, Foreman, Electrician), company isolation enforced in the database, read-only when a trial or subscription lapses.
- Public site: landing and four-trade pages, pricing, free calculators, lead form, legal pages, trial onboarding emails with unsubscribe links.
- Outreach engine with consent/log guards and a 30-day own-inbox seed-proof gate. **Sending is off, the seed test has not been run in production, and no prospect email has been sent.** Updated outreach docs are in open PR #101.

## Verification state — honest version

- Module and calculator proof was done signed-in on production for the deployed build; that proof does **not** cover the open lane PRs.
- Each lane PR carries its own affected-test results in its body. Full suite, typecheck and build run once on the merged tip in the batch window, not per lane.
- After the batch deploy: confirm deployed SHA equals merged `release/v1` tip, run the signed-in proof batches on scopeiron.ca (desktop and phone, screenshots), then wipe all proof/test data from the production company and verify the dashboard is at zero before any outreach.
- `tests/docs-truth.test.ts` guards this file and the README against retired claims (old trial length, call-based selling, tax wording, personal contact details, old Next.js version).

## How to run and test

```bash
npm ci
npm run dev          # needs .env.local, see .env.example and README
npm test             # vitest: unit, route and rule tests; DB rules on embedded Postgres
npm run typecheck    # tsc --noEmit
npm run db:check     # migration versions unique and well-named
npm run build        # production build; settings check runs first on Vercel production
npm run e2e:local    # local Supabase walk; see README "Testing end to end"
```

Run affected tests per change; run the full suite once on the merged tip. Database changes are new migration files, safe to run twice, LF endings, row level security and explicit grants on new tables. After editing `lib/modules.ts`, run `npm run db:generate`; generated SQL is never edited by hand.

## Rules the tests enforce

- Nothing in the database runs for the public (anon) key; public features go through a server route.
- Only listed files may use the service-role key (lists in the security/automation tests). Adding one is a deliberate decision.
- Every API route declares who may call it, and write routes refuse lapsed (read-only) companies.
- Buttons and links are at least 48px tall on phones.
- Public copy states only the current offer above: four trades, $299 CAD/month whole crew, 7-day trial, no credit card, support@scopeiron.ca.

## Known blockers

1. **Vercel Hobby rate limit** — production deploy waits for the batch window. Conserve deployments; do not burn them on previews.
2. **Proof data wipe** — signed/locked proof records in the production company need a scoped, backed-up cleanup after final signed-in proof, then dashboard-zero verification. No outreach before that.
3. **Outreach gate** — sending stays off until the own-inbox seed passes in production and the 30-day seed gate is satisfied. CASL rules apply; no scraped or purchased lists, ever.
4. **Repo history exposure** — contact/prospect lists were pushed to this public repo and remain on many branches; an old `.continue/` config may have held a provider key (revoke if so). History cleanup and repo privacy need an owner decision; do not rewrite history, force-push or change privacy without it.
5. **Legal** — Privacy Policy and Terms still need a Canadian lawyer pass (PIPEDA, liability, data location, retention wording kept in sync with the automation code).
6. **Stale docs outside this lane's fence** — `marketing/*` and `sales/*` still carry retired trial and call-based copy (quarantine flags in open PR #103; do not send or publish as-is), `LAUNCH_LISTINGS.md` and `docs/end-to-end-unison-test.md` mention retired claims, and older handoff files (`HANDOFF_PROMPT.md`, `COPILOT_HANDOFF.md`, `HANDOVER_AUTH_RECOVERY.md`) describe superseded states. Flagged here; each is fixed by its owning lane, not silently rewritten.

## Owner-only items

- Batch merge window, then confirm scopeiron.ca matches the merged tip.
- Repo privacy / history decision; revoke any exposed provider key.
- Legal review; GST/PST registration if and when thresholds require it (then update Stripe tax and all price wording together).
- Supabase production backups, Brevo domain verification, Stripe live settings, uptime monitoring on `/api/health` and `/api/cron/status`.

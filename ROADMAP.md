# Scope Iron Pro roadmap

Last updated 2026-12-20. Current state and blockers live in [STATUS.md](STATUS.md); setup and architecture in [README.md](README.md). The November 2026 version of this file (unpushed branch, old stack, parked features that have since shipped) was superseded by this rewrite.

Offer the roadmap serves, exactly: $299 CAD/month for the whole crew, 7-day free trial, no credit card; electrical, plumbing, HVAC and general carpenter contractors; Saskatchewan and Alberta first, then across Canada; faceless, asynchronous, self-serve, written support at support@scopeiron.ca.

## Now

1. **Batch-merge the open lane PRs** (#84, #89, #91, #93, #94, #97–#120) in one window while the Vercel Hobby deployment rate limit blocks production. Full suite, typecheck and build once on the merged `release/v1` tip.
2. **One production deploy** to scopeiron.ca; confirm deployed SHA matches the merged tip.
3. **Signed-in proof batches** on production, desktop and phone, with screenshots. Fix forward from proof, not from test counts.
4. **Wipe proof/test data**, verify dashboard zero.
5. **Outreach seed proof**: own-inbox seed test in production, then the 30-day seed gate. Sending stays off until both pass. No prospect email has been sent.

## Next

- Inbound search demand for the four trades in Saskatchewan and Alberta: trade pages, free calculators linked to trial signup, honest pricing page. No invented testimonials, customer counts or guaranteed claims.
- Async help centre and onboarding depth so support stays written and self-serve.
- Transactional email reliability (Brevo): no double-sends, honest trial/expiry copy, unsubscribe scopes respected.
- Price book and regional pricing depth with source/date/stale safeguards; no invented live supplier prices.
- Dependency hygiene: keep Next.js/React on patched pins, upgrade the development-only vitest chain, run `npm audit` before quoting advisory state.

## Parked (don't sell these)

- Plan tiers and seat limits. One whole-crew price is the offer; tiers need an owner decision on names, prices and inclusions before any code.
- Anything that requires sales or support calls, showing a face, or per-seat pricing.
- Paid tooling, domains or plans before revenue; free routes on existing accounts first.
- RebateProof outreach (separate concept, stopped 2026-12-17). Do not revive it unless the owner asks.

## Owner decisions still open

1. **Repo privacy / history cleanup.** Contact lists are on many branches of this public repo and an old `.continue/` config may have held a provider key. Decide, then act once; do not rewrite history piecemeal.
2. **Legal.** Privacy Policy and Terms with a Canadian lawyer (PIPEDA, liability, data location, account deletion/export wording).
3. **Tax registration.** Not GST/PST registered today, so checkout adds no sales tax. If registration happens, change Stripe tax settings and every price mention together.
4. **Vercel plan.** Hobby rate limits are now the deploy bottleneck; upgrading is a money decision for after revenue, so batch merges meanwhile.
5. **Founding offer.** Disabled in `lib/plan.ts`. Either create the matching Stripe coupon and enable it deliberately, or leave it off and never advertise it.

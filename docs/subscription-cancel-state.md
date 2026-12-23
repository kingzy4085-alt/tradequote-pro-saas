# Subscription cancel-at-period-end state

Status: **design only. Migration written, NOT applied. No webhook or UI code is
built in this lane.** Pricing truth unchanged: $299 CAD/month, 7-day trial with
no card, no GST/PST wording anywhere in this spec's copy.

## The gap

PR #138 (`docs/stripe-webhook.md` on `lane/allday-stripe-webhook`) documents it
verbatim:

> `cancel_at_period_end` is not stored, so billing UI cannot yet warn "cancels
> on <date>" while the status still reads `active`. Needs a column plus UI work.
>
> A Stripe-side `trialing` subscription reads as `active`; the app trial is the
> 7-day no-card trial, and checkout does not start a Stripe trial, so this only
> matters if one is ever created by hand in Stripe.

This lane designs the first gap end to end and specs the second. It edits no
webhook, billing, or UI file.

## Schema today (evidence, not invention)

Subscription state lives on `public.companies`
(`supabase/migrations/20261101000000_saas_core.sql`):

| Column | Type | Notes |
| --- | --- | --- |
| `stripe_customer_id` | `text unique` | not readable by signed-in users (see below) |
| `stripe_subscription_id` | `text` | not readable by signed-in users |
| `subscription_status` | `text not null default 'trialing'` | `trialing` / `active` / `past_due` / `canceled` / `incomplete` as mapped in `lib/billing.ts` |
| `trial_ends_at` | `timestamptz not null default now() + 7 days` | the app trial; 7 days reaffirmed in `20261201034100_trial_ends_at_7_days.sql` |
| `current_period_end` | `timestamptz` | written by the webhook from the Stripe subscription; may be null if Stripe sends no usable value (#138) |

Access today: `public.company_can_write()` and its mirror
`subscriptionAllowsWrite()` in `lib/context.ts` allow writes when
`subscription_status` is `active` or `past_due`, or `trialing` with
`trial_ends_at > now()`. Everything else is the existing locked/read-only state.

Column access today: `20261104000320_review_fixes.sql` revoked table-wide
`select` on `companies` from `authenticated` and re-granted named columns,
excluding `stripe_customer_id`, `stripe_subscription_id`, `default_labour_rate`,
and `default_markup` (served instead by the rank-gated `company_billing_ids()` /
`company_rates()` functions). Its comment is the rule: "A column added to these
tables later needs granting." `tax_number`
(`20261112000030_company_tax_number.sql`) and `logo_path`
(`20261113000140_company_logo_and_closure.sql`) were granted column-by-column
the same way. Row scope is `companies_select` (`id = public.user_company_id()`)
and `companies_update` (own company, rank >= 4); the update grant names only
profile columns, so no signed-in user can write any billing column.

## The migration (written, not applied)

`supabase/migrations/20261220180000_subscription_cancel_at_period_end.sql` adds,
idempotently (`add column if not exists`):

- `cancel_at_period_end boolean not null default false` — mirrors Stripe's
  `subscription.cancel_at_period_end`. The access-end date is the existing
  `current_period_end`; no duplicate date column, so the two cannot disagree.
- `canceled_at timestamptz` (nullable) — mirrors Stripe's
  `subscription.canceled_at`, when Stripe recorded the cancellation.
  Display/audit only; it never decides access, and it is not a company-closure
  marker (closing a company deletes the row).

Plus column comments, `grant select (cancel_at_period_end, canceled_at) ... to
authenticated`, and a fail-loud assertion block that raises if either column
exists with the wrong type/nullability/default (the silent-skip hole in
`add column if not exists`) or is missing.

Deliberately not in the migration:

- **No policy/RLS change.** `companies_select` / `companies_update` scope the
  whole row; new columns inherit that scope. The select grant is not a policy
  change — without it the columns would be unreadable by the billing UI at all,
  per the column-grant rule above. There is no update grant: cancellation state
  is written only by the webhook as `service_role`, whose table-level grant
  already covers new columns. A signed-in user cannot forge `false` to keep
  access or `true` to fake a cancellation.
- **No check constraint tying the columns together.** Legitimate Stripe states
  break every simple tie: immediate cancellation has `canceled_at` set with
  `cancel_at_period_end = false`; cancel-at-period-end may have
  `current_period_end = null` if Stripe sent no usable period end. A constraint
  would turn a webhook write into a 500/retry loop. Consistency is the webhook
  mapping's job (below), and access never reads these columns.
- **No backfill.** Existing rows read `false` / `null`, which is true for
  everyone who has not cancelled. A company that already cancelled at period
  end in Stripe before this column existed also reads `false` until the next
  `customer.subscription.updated` event corrects it, or a one-time Stripe
  reconciliation runs. SQL cannot read Stripe; any live reconciliation read
  needs Kyle's approval and is listed under proof owed, not assumed.
- **No `cancel_at` column.** Stripe also supports scheduling cancellation for
  an arbitrary future date (`subscription.cancel_at`), which sets neither
  `cancel_at_period_end` nor `canceled_at` until it fires. The billing portal's
  standard cancel flow sets `cancel_at_period_end`; nothing in this app sets
  `cancel_at`. If a future lane enables scheduled-date cancellation in the
  portal, it needs its own column and copy — do not overload `canceled_at` to
  mean "will cancel on". The test-mode proof below includes confirming the
  portal is configured for cancel-at-period-end.

Backward compatibility, plainly: current code selects named columns and ignores
these two, so applying the migration before the follow-up code ships changes no
behaviour, and rolling the code back after it ships is safe while the columns
stay. The unsafe direction is only dropping the columns while follow-up code
still selects them (see rollback).

Apply order: the written-not-applied queue in timestamp order —
`20261220120000` (#101), `20261220130100`–`20261220130500` (#115),
`20261220140000` (#137), `20261220150000`, `20261220160000`, `20261220170000`
(parallel lanes), then this `20261220180000`. Nothing here depends on those
migrations, but the queue is proofed in order; do not jump it. Applying is a
separate, Kyle-approved production step — this lane does not apply it.

Rollback (docs only; no down-migration file, matching repo practice): before
the follow-up code ships, `revoke select (cancel_at_period_end, canceled_at) on
public.companies from authenticated; alter table public.companies drop column
cancel_at_period_end, drop column canceled_at;` is complete and loses nothing
but unrecorded state. After the follow-up code ships, roll the code back first,
then drop; dropping first makes every billing-page and webhook select of the
columns fail. Either way the drop destroys recorded cancellation state — a
company mid-cancel-at-period-end would read as not cancelling until Stripe
sends another subscription event — so prefer leaving the columns in place;
they are inert without the code.

## Follow-up 1: webhook mapping (owner: #138 lane; not built here)

Extend `subscriptionUpdate()` in `lib/billing.ts` and the webhook's
`COMPANY_COLUMNS` / `GUARDED` lists in `app/api/stripe/webhook/route.ts`. No new
event types: `customer.subscription.updated` already fires when a portal
cancellation is set or undone, and `customer.subscription.deleted` when it
takes effect.

| Stripe subscription state | `subscription_status` | `cancel_at_period_end` | `canceled_at` | `current_period_end` |
| --- | --- | --- | --- | --- |
| `active`, not cancelling | `active` | `false` | `null` | period end |
| `active`, cancel at period end set | `active` | `true` | Stripe's `canceled_at` as sent (may be set or null; store as-is) | period end = access end |
| cancellation undone in portal | `active` | `false` | `null` (Stripe clears it; store as sent) | period end |
| `past_due` (with or without cancel set) | `past_due` | as sent | as sent | period end |
| `canceled` / `unpaid` / `incomplete_expired` (deleted) | `canceled` | `false` | as sent | last period end as sent |
| `incomplete` / `paused` / unknown | `incomplete` | as sent | as sent | as sent |

Rules, consistent with #138:

- **Store Stripe's values as sent, converted only in type**: boolean as-is;
  `canceled_at` epoch seconds to ISO timestamp, `null` stays `null`, an
  unusable value stores `null` rather than throwing (same guard #138 added for
  `current_period_end` — a throw means endless Stripe retries). Never derive
  `canceled_at` from `now()` and never invent `cancel_at_period_end` from
  status; if Stripe did not say it, the column does not claim it.
- **Out-of-order and CAS unchanged.** The handler reads only ids from the
  event, re-reads the subscription's current state from Stripe, and writes
  compare-and-swap on the guarded columns (#138). Add `cancel_at_period_end`
  and `canceled_at` to `GUARDED` and `COMPANY_COLUMNS` so a slower, older
  answer cannot resurrect a cancellation the customer just undid, or erase one
  they just set. Note the CAS comparison for the boolean/timestamp follows the
  existing null handling (`is null` vs `eq`).
- **Replacement subscriptions reset the state.** When a live subscription
  replaces an ended/unpaid one (the #138 replacement rules), the write is the
  new subscription's full mapping, so a stale `cancel_at_period_end = true`
  from the old subscription cannot haunt the new one. This falls out of
  writing the whole mapping every time; the follow-up tests must pin it.
- **Free-trial protection unchanged.** `keepsFreeTrial()` still returns early
  before any write, so a failed/stalled first payment during the app trial
  writes nothing — including no cancellation state. See trial interplay below.
- **Logging unchanged**: event id/type/status only (#138). Cancellation state
  is not logged with ids.

## Follow-up 2: billing UI copy (owner: #104 lane; not built here)

Surface: `app/(app)/settings/billing/page.tsx` (owner/admin only, rank >= 4)
plus a warning banner wherever the layout already shows trial/past-due state,
so the warning is seen before access ends, not only on the billing page. The
context select in `lib/context.ts` gains the two columns; they are readable by
every signed-in company member under the select grant, which is fine — the
banner is for the whole crew, the controls stay rank-gated.

Copy (exact, faceless, no phone/video CTA; only contact is
support@scopeiron.ca):

- Cancelling, period end known — status line stays "Active", detail becomes:
  "Your plan cancels on <date>. You keep full access until then. You will not
  be charged again."
  `<date>` is `current_period_end` formatted `en-CA` (month long, day, year)
  in `America/Regina` — explicitly, via `timeZone: 'America/Regina'`, not the
  server's timezone. The current billing page formats dates with no `timeZone`,
  so its date can drift a day depending on where the server runs; the
  follow-up must not copy that. Saskatchewan does not observe daylight saving,
  but naming the zone is what makes the date the customer's date.
- Cancelling, period end unknown (`current_period_end` null): "Your plan is
  set to cancel at the end of the current period. You keep full access until
  then. You will not be charged again." Never print a guessed date.
- Undo path, beside the warning: "Changed your mind? Undo the cancellation in
  the billing portal — your plan continues at $299 CAD/month." The button is
  the existing "Manage Billing & Invoices" portal action
  (`/api/billing/portal`); undoing there fires
  `customer.subscription.updated` with `cancel_at_period_end = false`, and the
  warning clears on the next page load. No new endpoint, no email, no call.
  Checkout is not the undo path while the subscription is still live —
  `companyHasLiveSubscription()` already routes live companies to the portal,
  and a second checkout would double-subscribe.
- After it takes effect (`subscription_status = 'canceled'`): existing
  "Cancelled" status; detail may add "Cancelled on <canceled_at, Regina-local
  date>." when `canceled_at` is set, and the existing Subscribe action is the
  way back. Data-preservation wording already on the page applies unchanged.
- Questions line, if any: "Questions? Email support@scopeiron.ca." Nothing
  else — no personal email, no phone number, no "book a call".

## Access-gate semantics (no change, stated so nobody "fixes" it)

- `cancel_at_period_end = true` with the period not yet ended: **full access.**
  `subscription_status` is still `active` (or `past_due`), so
  `company_can_write()` / `subscriptionAllowsWrite()` already allow writes.
  The follow-up must not add `cancel_at_period_end` to any access check —
  the customer paid for the period.
- Period ended and Stripe fires `customer.subscription.deleted`:
  `subscription_status` becomes `canceled` and the existing locked/read-only
  state applies, exactly as for any ended subscription. There is no new
  locked variant and no grace period invented here; if Stripe's deletion event
  is delayed, access continues until it arrives, which errs in the paying
  customer's favour and matches how every other status change already works.
- `past_due` plus cancel-at-period-end: full access while Stripe retries, per
  existing `past_due` semantics; the UI shows both warnings, payment first.
- `canceled_at` alone never locks or unlocks anything.

## Trial interplay

- The 7-day app trial is never shortened by Stripe cancellation state. A
  company still `trialing` in the app has no live Stripe subscription to
  cancel (checkout starts no Stripe trial and no card is taken), and
  `keepsFreeTrial()` blocks webhook writes that would end the trial early.
  The billing UI shows trial copy, not cancellation copy, while
  `subscription_status = 'trialing'`, whatever the new columns hold.
- Subscribing during the trial then cancelling at period end: status `active`,
  `cancel_at_period_end = true`, access until `current_period_end`, which is
  after the trial would have ended. The trial does not resume afterwards;
  resubscribing is a new paid subscription. Copy must not promise otherwise.

## Gap 2 spec: Stripe-side `trialing` reads as `active`

Today `companyStatusFromSubscription()` maps Stripe `trialing` to stored
`active`. Checkout never starts a Stripe trial, so the only source is a
subscription created by hand in Stripe (e.g. a comped or manually extended
account). Consequences of the current mapping: full access (correct), but the
billing page says "Active" with a period end, `companyHasLiveSubscription()`
routes to the portal (correct — a second checkout would double-subscribe),
and nothing distinguishes "paying" from "Stripe trial, card may not be
charged yet".

Spec, in order of preference:

1. **Keep the mapping; document it** (this section plus #138's doc). Access
   behaviour is already right, and a hand-made Stripe trial is an operator
   action whose terms Kyle set in Stripe. No schema change.
2. If a manual Stripe trial ever becomes a real offer, it needs its own
   stored state (e.g. `subscription_status = 'trialing'` written by the
   webhook with `trial_ends_at` taken from Stripe's `trial_end`) — but that
   collides with the app trial's meaning in `company_can_write()`,
   `keepsFreeTrial()`, trial emails, and growth events, all of which read
   `trialing` + `trial_ends_at` as the 7-day no-card trial. That is a
   deliberate migration-plus-code lane of its own, not a mapping tweak.
   Explicitly out of scope here; do not half-build it by remapping `trialing`
   without the audit.
3. Either way, cancel-at-period-end on a Stripe-side trial follows the table
   above: stored `active` + `cancel_at_period_end = true`, access until
   `current_period_end` (which for a trialing subscription is the trial end),
   copy "Your plan cancels on <date>…" — accurate enough, since no charge
   follows.

## Tests in this lane

`tests/subscription-cancel-state.test.ts` (PGlite, schema slice from the real
migrations via `tests/helpers/db.ts`, this migration excluded then applied by
hand): applies twice (idempotent), defaults on pre-existing and new rows,
fail-loud assertion against a wrong-shaped pre-existing column, policies on
`companies` unchanged across the migration, owner reads own cancellation state,
another company sees only its own, anon is denied, signed-in users cannot
update the columns, `service_role` (the webhook writer) can. Fixture data
only; no Stripe calls, no network.

Follow-up test obligations (with the code, not here): webhook mapping table
above including undo and replacement-reset, CAS guard including the new
columns, Regina-local date formatting across a UTC-midnight boundary, and the
null-period-end copy.

## Proof owed (none of it done in this lane)

1. Kyle-approved production apply of the migration, in queue order, after the
   120000–170000 migrations; verify columns/defaults/grant on the live schema
   and that the signed-in app is unaffected (backward compatibility above).
2. Stripe **test mode only**, with Kyle's approval, after the webhook + UI
   follow-ups ship: test checkout → cancel in the test portal at period end →
   company row shows `active` + `cancel_at_period_end = true` + period end,
   billing page shows the cancels-on copy with the Regina-local date, access
   still full → undo in the portal → flag clears → cancel again and advance
   the test clock past period end → `canceled`, locked state, Subscribe
   offered. Confirm the portal is configured for cancel-at-period-end, not
   immediate or scheduled-date cancellation.
3. Signed-in production proof on scopeiron.ca before any checklist moves;
   checklists are untouched by this lane.
4. Optional, Kyle-approved live Stripe read to reconcile any company that
   cancelled at period end before the column existed. No live Stripe change
   is part of this design.

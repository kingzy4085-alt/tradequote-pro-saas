# Stripe webhook and billing lifecycle

`POST /api/stripe/webhook` (`app/api/stripe/webhook/route.ts`) is the only writer that moves a
company's subscription state from Stripe. The mapping helpers live in `lib/billing.ts`.
Pricing is $299 CAD/month after a 7-day free trial with no card; the business is not GST/PST
registered, checkout sets `automatic_tax: { enabled: false }`, and nothing in billing copy may
say "plus tax" until registration is confirmed.

## Events to enable in Stripe

Enable exactly these on the endpoint (live and test endpoints separately, each with its own
signing secret in `STRIPE_WEBHOOK_SECRET`):

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

Any other signed event type is acknowledged with 200 and not recorded. Payment failure reaches
the app as `customer.subscription.updated` with status `past_due`, so `invoice.*` events are
not needed.

## Request guards (all fail closed, in this order)

1. Missing or absurdly long `stripe-signature` header → 400.
2. Stripe key, webhook secret or admin client not configured → 500, so Stripe retries once the
   configuration is fixed. Secrets are trimmed; a blank-after-trim secret is misconfiguration.
3. Body larger than 1 MiB → 413. The cap is enforced while streaming, before signature
   verification, and a declared `content-length` over the cap is rejected without reading.
   Real Stripe events are a few kilobytes.
4. Signature verification via `stripe.webhooks.constructEvent` (includes Stripe's timestamp
   tolerance, so replayed captures go stale) → 400 on failure. Nothing is recorded or changed.
5. Signed but malformed event (no usable id/type) → 400.
6. Event `livemode` must match the configured secret key's mode (`sk_live_`/`rk_live_` vs
   `sk_test_`/`rk_test_`) → 400 on mismatch. A test-mode event can never move a live company,
   even if a signing secret was pasted into the wrong environment.

## Idempotency, replay and ordering

- Handled events are recorded in `stripe_events` before processing. A repeat of a finished
  event returns `{ received: true, duplicate: true }` and does no work. A recorded event
  without `processed_at` (crash, or a 500 we returned) runs again on Stripe's retry; handling
  is idempotent.
- Event rows are pruned after 90 days by the automation cleanup. A replay after pruning is
  processed again, which is harmless for the reason below.
- Ordering does not matter: the handler reads only ids from the event, then re-reads the
  subscription's current state from Stripe and applies that. A late `created` (incomplete)
  cannot lock out a company that has since paid, and a late `updated` cannot reactivate a
  cancelled one. Writes are compare-and-swap on the billing columns, retried up to 5 times,
  so two events racing for one checkout cannot leave the slower, older answer in place.
- If the company's current subscription has ended but another live one exists for the customer
  (say, a duplicate checkout), the company moves to the newest live one. The search pages
  through all of the customer's subscriptions, not just the first 100.
- A live subscription replaces a current one Stripe is not billing (`incomplete`, `unpaid`,
  `paused`). It never replaces `active`, `trialing` or `past_due`, where Stripe is still
  billing or retrying and a second pointer would hide a double charge.

## Company matching

The company is found by `stripe_customer_id` (unique in the schema), falling back to the
`company_id` set at checkout (`client_reference_id` / subscription metadata), which also links
the customer on first sight. The event changes nothing when:

- the ids it carries disagree with each other, or with the customer link;
- metadata names a company that already bills through a different customer;
- no company matches (acknowledged 200; retrying cannot invent the company).

## State mapping (`companyStatusFromSubscription`)

| Stripe status | Stored `subscription_status` | Effect |
| --- | --- | --- |
| `active`, `trialing` | `active` | Full access |
| `past_due` | `past_due` | Full access while Stripe retries the card |
| `canceled`, `unpaid`, `incomplete_expired` | `canceled` | Locked; can subscribe again |
| `incomplete`, `paused`, anything unknown | `incomplete` | Locked |

Free-trial protection: a company still inside its 7-day trial keeps `trialing` until a
subscription is actually `active` or `past_due`. A failed, stalled, expired or unpaid first
payment does not end the trial early.

`current_period_end` is stored from the subscription (falling back to the item-level field
newer Stripe API versions use); a missing or invalid value stores null rather than failing
the event. The Stripe API version is pinned in `getStripe()`; bumping it means re-checking
this field and the status list above.

Known gaps, deliberately not papered over:

- `cancel_at_period_end` is not stored, so billing UI cannot yet warn "cancels on <date>"
  while the status still reads `active`. Needs a column plus UI work.
- A Stripe-side `trialing` subscription reads as `active`; the app trial is the 7-day no-card
  trial, and checkout does not start a Stripe trial, so this only matters if one is ever
  created by hand in Stripe.

## Responses and Stripe retries

| Situation | Response | Stripe behaviour |
| --- | --- | --- |
| Applied, duplicate, unknown type, no matching company, conflict | 200 | Done |
| Bad/missing signature, malformed, mode mismatch | 400 | Retries, will keep failing: sender/config is wrong |
| Body over 1 MiB | 413 | Retries, will keep failing |
| Not configured, storage error, handler error, unusable subscription/customer id | 500 | Retries; event stays unprocessed and is re-run |

## Logging

Logs carry the event id, type and subscription status only — never the payload, signature,
customer/company ids or raw error objects. Errors go through `safeErrorLabel`, which keeps a
short code/message, redacts anything shaped like a Stripe key or webhook secret, and truncates.

## Tests and live proof

Fixture tests only; no test calls Stripe. `tests/stripe-webhook.test.ts` covers the route
(including payloads signed locally with a fixture `whsec_` secret via the real Stripe SDK:
valid, tampered and stale-timestamp) and `tests/stripe-billing-lifecycle.test.ts` covers the
mapping and guards.

Live proof is still owed and must be Stripe **test mode** only, with Kyle's approval: point a
test-mode endpoint (or `stripe listen`) at a preview deployment with test keys, run a test
checkout, and confirm trial → active, a failed card → `past_due`, and cancellation → `canceled`
on the company row, plus a replayed event returning `duplicate: true`. No live price, product
or subscription changes are part of this lane.

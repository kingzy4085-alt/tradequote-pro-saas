# Campaign attribution: UTM links, Brevo events, 7-day scoreboard

How a cold-email campaign is traced from the send to the signup, and how to check it before raising volume.

## The pieces

| Piece | Where | What it does |
|---|---|---|
| Link builder | `lib/utm.ts` (`buildUtmUrl`) | Builds a tagged link. Refuses any tag the capture side would drop (an address, a phone number, a URL, spaces). The outreach CTA (`ctaUrl` in `lib/outreach-sequence.ts`) uses it. |
| Capture | `lib/attribution.ts`, `components/marketing/capture-attribution.tsx` | Keeps first and last tagged touch in the visitor's browser (90 days). Signup sends it as `user_metadata.attribution`; the daily events sweep copies the owner's campaign onto `trial_started`. |
| Send tagging | `lib/outreach.ts` (`compose`) | Every engine email carries Brevo `tags` `[utm_campaign, subject-a/b]` and an `X-Mailin-custom` header `utm_campaign=…&utm_content=…`. The n8n template adds `asset_id=…`, which the webhook stores per event. |
| Webhook | `app/api/email/brevo-webhook` → `lib/brevo-events.ts` | Stores Brevo events in `outreach_email_events`, matched to the engine's send by message id. Hard bounces, invalid addresses, spam reports and unsubscribes are suppressed; a reply only ends the lead's sequence. |
| Table | `supabase/migrations/20261225120000_outreach_email_events.sql` | Additive. Service role only: RLS on, no policies, anon/authenticated revoked. |
| Scoreboard | `supabase/queries/utm_campaign_scoreboard.sql` | Read-only 7-day counts and rates by `utm_campaign`. |
| n8n template | `n8n/brevo-campaign-payload.json` | Maps the launch packet's fields (`docs/launch-packet.md` 3.1: `first_name`, `company`, `utm_*`, `asset_url`, `variant_id`, `unsubscribe_url`) plus `asset_id` into Brevo payloads, with `variant_id` as `utm_content` and an optional Brevo `template_id`. It sits in `n8n/` so the sender guard in `tests/outreach-fail-closed.test.ts` sees it. **Smoke tests only**: `dry_run` defaults to true, `test_batch_limit` defaults to 10 (max 50), and a live run sends to `seed_inboxes` only. Real cold volume goes through `/api/cron/outreach`, which enforces consent, suppressions, caps and the send log. |

## Event mapping

| Brevo event | Stored as | Also |
|---|---|---|
| `delivered` | delivered | |
| `opened`, `unique_opened` | opened | |
| `proxy_open`, `unique_proxy_open` | opened, `proxy_open = true` | counted in `opens_incl_proxy` only |
| `click` | clicked (link host + path, never the query) | unsubscribe-link clicks are not counted as clicks |
| `hard_bounce`, `invalid_email` | bounced (hard / invalid) | suppressed (`hard_bounce`) |
| `soft_bounce`, `blocked` | bounced (soft / blocked) | nothing else |
| `spam` | complained | suppressed (`complaint`) |
| `unsubscribed` | unsubscribed | suppressed (`unsubscribe`) |
| `replied` (inbound relay only; Brevo's transactional webhook has no reply event) | replied | a `sent`/`uncertain` lead becomes `replied` |
| `request`, `sent`, `deferred`, `error` | not stored | acknowledged with 200 |

Idempotency: `event_key` is the SHA-256 of the Brevo event name, message id, address, event time and clicked path, and is unique. A retried delivery is acknowledged and stored once. Side effects (suppressions) are idempotent and run again on a retry, so a retry after a failed suppression still suppresses.

## Setup (in order)

1. Apply `20261225120000_outreach_email_events.sql` (dry-run first; it should be the only pending migration). Until it is applied the webhook answers 503 and Brevo retries, so nothing is lost by doing this first.
2. Set `BREVO_WEBHOOK_SECRET` (32+ random characters) in the deployment's environment and redeploy. Without it the webhook answers 503.
3. In Brevo → Transactional → Settings → Webhooks, add `https://<site>/api/email/brevo-webhook` with events Delivered, Opened, Clicked, Hard bounce, Soft bounce, Invalid email, Spam, Unsubscribed, Blocked, and authentication **Bearer token** = the secret (or Basic auth with the secret as the password).

## Smoke test before full volume

Before any of these: `npx tsc --noEmit` and `npx vitest run tests/utm.test.ts tests/brevo-events.test.ts tests/n8n-brevo-template.test.ts tests/campaign-scoreboard.db.test.ts tests/outreach-fail-closed.test.ts tests/supabase-config-guards.test.ts` pass (the database test applies the migration twice and runs the scoreboard on a real Postgres).

1. **Webhook: 401 and idempotency.** Without the secret the answer is 401 and nothing is stored. With it, the same sample `delivered` event sent twice answers `recorded: 1`, then `recorded: 0, duplicates: 1`. Tag it `smoke-test` so the scoreboard leaves it out.
2. **n8n preview (`dry_run = true`, the default).** Import the template and run it as shipped: the preview lists at most `test_batch_limit` (10) payloads with tagged CTAs, and nothing is sent.
3. **Seed send (`dry_run = false`).** Put the internal addresses (10 at most, for the packet's 10-contact internal test) in `seed_inboxes`, and only those in the recipients node. Every other address is dropped before the send node. Within a few minutes `outreach_email_events` holds `delivered` rows with `is_test = true`, and the scoreboard leaves them out.

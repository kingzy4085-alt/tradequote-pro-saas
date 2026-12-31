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
| Status fix | `supabase/migrations/20261225130000_outreach_leads_status_replied.sql` | Lets production store `replied` on a lead, as the canonical schema already does. Production's older check refuses it, so marking a reply that moves the lead to `replied` (`lib/outreach-reply.ts`: interested, out of office, wrong person, other) fails, and so would a webhook reply event. Only widens the check; stops and changes nothing if another check reads `status`. |
| Scoreboard | `supabase/queries/utm_campaign_scoreboard.sql` | Read-only 7-day counts and rates by `utm_campaign`. |
| n8n template | `n8n/brevo-campaign-payload.json` | Maps the launch packet's fields (`docs/launch-packet.md` 3.1: `first_name`, `company`, `utm_*`, `asset_url`, `variant_id`, `unsubscribe_url`) plus `asset_id` into Brevo payloads, with `variant_id` as `utm_content` and an optional Brevo `template_id`. It sits in `n8n/` so the sender guard in `tests/outreach-fail-closed.test.ts` sees it. **Smoke tests only**: `dry_run` defaults to true, `test_batch_limit` defaults to 10 (max 50), and a live run sends to `seed_inboxes` only. Real cold volume goes through `/api/cron/outreach`, which enforces consent, suppressions, caps and the send log. |

## Event mapping

| Brevo event | Stored as | Also |
|---|---|---|
| `delivered` | delivered | |
| `opened`, `unique_opened` | opened | a mail scanner's are counted in `scanner_opens`, not `opens` |
| `proxy_open`, `unique_proxy_open` | opened, `proxy_open = true` | counted in `opens_incl_proxy` only |
| `click` | clicked (link host + path, never the query) | unsubscribe-link clicks are not counted as clicks; a mail scanner's are in `scanner_clicks` |
| `hard_bounce`, `invalid_email` | bounced (hard / invalid) | suppressed (`hard_bounce`) |
| `soft_bounce`, `blocked` | bounced (soft / blocked) | nothing else |
| `spam` | complained | suppressed (`complaint`) |
| `unsubscribed` | unsubscribed | suppressed (`unsubscribe`) |
| `replied` (inbound relay only; Brevo's transactional webhook has no reply event) | replied | a `sent`/`uncertain` lead becomes `replied` |
| `request`, `sent`, `deferred`, `error` | not stored | acknowledged with 200 |

Idempotency: `event_key` is the SHA-256 of the Brevo event name, message id, address, event time and clicked path, and is unique. A repeated delivery is acknowledged and stored once, and its side effects (suppressions) are idempotent and run again. Brevo does not retry an event the webhook answered with a 5xx: its docs say any 5xx, and any 4xx but 429, stops its retries and discards the event. A failed write therefore loses that event for the scoreboard. Suppressions stay safe, because every real batch first copies Brevo's own hard-bounce, spam and blocked lists into the suppression list (`pullFromBrevo`) and stops if it can't.

## Subject line test and automatic winner

Every outreach template has two subjects: the `Subject:` and `Subject-B:` lines at the top of its `.txt` file. The body is the same for both. `lib/outreach-ab.ts` decides which one each new email gets.

**Open tracking is imprecise.** An open is counted when a hidden image loads. Many people block images, so real opens are missed, and some mail scanners load images nobody looked at (they land on both subjects alike, so they add noise, not a favourite; `docs/funnel-scoreboard.md` counts them apart). Apple Mail loads them by itself; those opens are marked `proxy_open` and left out, but the emails still count as delivered. Read the rate as "which subject did better", never as the share of people who read the email. Replies and signups matter more.

- **One test per template.** Step 1 has a template per trade, so there it is the same as per campaign. Steps 2 and 3 share one template across the trades; at 30 emails a day in total, testing those per trade would take four months or more for each trade, instead of about one month.
- **While testing:** half and half, fixed by the lead's address and step. Each step is split on its own, so the subject a lead got at step 1 says nothing about step 2's.
- **Winner:** each subject needs at least 100 delivered emails, the two need at least 10 opens together, and the gap must pass a 95% test (1.96 standard errors). The subjects are compared within each send week and the weeks added up, so open rates that rise or fall for everyone don't make or break a winner. The totals in the report can therefore look closer, or further apart, than the decision suggests. A tie or a small gap keeps the test running.
- **After that:** the winner gets about 80% of new emails and the other subject about 20%. That small share keeps the comparison alive, so a wrong winner can be found out. Most are, but not all (see below).
- **How long it takes:** at 10 emails a day on one template, a real gap of 30% against 40% opened took about a month to find in a simulation (half the tests had it by day 31; at 30% against 45%, by day 23). A trade that gets two or three emails a day takes about four months (day 116 at 2.5 a day, day 136 at 2). At that pace a winner can also drop back to 50/50 later: once the older emails pass 180 days, the other subject's 20% share is fewer than 100 emails.
- **It can be wrong for a while.** The numbers are checked at every run, so luck gets many chances: with two equally good subjects, about 1 test in 4 promoted one at some point in 180 simulated days. About three quarters of those were back at 50/50 by day 180, which left about 1 test in 16 with a promoted subject that was no better. The figures were much the same when open rates rose or fell for both. The cost is small, because both subjects are honest and lead to the same email.
- **What is counted:** accepted emails from the last 180 days that Brevo reported as delivered, at least 2 days after sending. Each email counts once, however often it was opened. Seed and test emails are left out. Events are matched to `outreach_send_log` by message id, and the subject comes from the log's own `subject` column, so emails nobody opened are counted too.
- **A retry keeps its subject.** If a lead was already given a subject for a step, the log says which, and a retry uses it again.
- **If the numbers can't be read in full,** nothing is promoted, subjects go back to 50/50 and sending carries on.
- **Changing a subject restarts its test.** Emails with the old wording no longer match the template, and counting starts when both current subjects have been sent.

The daily report has a "Subject tests" part: opened and delivered per subject, the open rate, and whether a winner is promoted. It shows today's state, not the reported day's. There is no setting to switch and nothing is stored: every run works it out again.

## Setup (in order)

1. Apply the two pending migrations, `20261225120000_outreach_email_events.sql` and `20261225130000_outreach_leads_status_replied.sql`. They don't depend on each other, so either can go first, but both go in before Brevo or a reply relay points at the webhook (step 3): an event that arrives before the table exists gets a 503, and Brevo doesn't retry a 5xx, so it is lost. Until the second file is applied, marking a reply that moves a lead to `replied` fails (by hand too), and a reply event for one of the engine's sends gets a 500 and leaves its lead unmarked. That is a live defect, so the second file can go in on its own, ahead of the rest.

   `supabase db push --linked` can't be used, `--dry-run` included. Production records 26 versions that have no file in this repo, so it stops before showing a plan ("Remote migration versions not found in local migrations directory"). Don't follow its suggestion to mark those versions reverted: that deletes their history rows. Follow these steps instead. Each step that touches production needs the owner's go-ahead: 1, 2 and 4 read it, and 3 and 5 write to it. An agent stops before each one and reports what it found. Every `--linked` command acts on the project this checkout is linked to (`supabase/.temp/project-ref`; `supabase projects list` marks it), so check that it is production before the first one, and stop if it isn't.
   1. Take a fresh dump with data (the Free plan has no backups, and `supabase db dump` on its own writes the schema only): `supabase db dump --linked -f <backup-dir>/schema.sql`, `supabase db dump --linked --data-only -f <backup-dir>/data.sql` and `supabase db dump --linked --role-only -f <backup-dir>/roles.sql`, with `<backup-dir>` outside the repo, because the dump holds production data. Restore it into a throwaway Postgres 17 container, not the local development database, and run each file there twice; this rehearsal stands in for the dry run.
   2. Just before applying, check read-only that the table is as expected, and stop to review if anything differs:
      - No session holds a lock on `outreach_leads` (`pg_locks` joined to `pg_stat_activity`).
      - `select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.outreach_leads'::regclass and contype = 'c' order by 1` lists exactly `outreach_leads_consent_basis_check`, `outreach_leads_reply_classification_check` and `outreach_leads_status_check`. The last one reads `CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'uncertain'::text, 'bounced'::text, 'unsubscribed'::text])))`.
      - The table has no triggers (none in the 2026-12-23 dump).
   3. Apply outside the send windows:
      - Every day 15:00–16:05 UTC: the daily cron. On Vercel Hobby it fires any time in that hour and can run 5 minutes.
      - Weekdays 14:00–23:15 UTC: the n8n engine, hourly from 14:00 to 23:00 UTC as imported on 2026-12-24. The committed `n8n/scopeiron-outreach-engine.json` still says 08–16 America/Regina.

      A collision does no harm. `20261225130000` waits at most 5 s for its lock on `outreach_leads`, and the sender's queries on that table wait behind it that long; then it stops and changes nothing. `20261225120000` sets no lock timeout, but it only creates its own new table, which nothing uses yet. Apply each file on its own with `supabase db query --linked -f <file>`. Don't paste them into a script with its own `begin`/`commit`: `20261225130000` has its own, and its `commit` would end the outer transaction early.
   4. Check read-only, for each file applied:
      - `to_regclass('public.outreach_email_events')` is set, its `relrowsecurity` is true, and neither `anon` nor `authenticated` can select, insert, update or delete it (`has_table_privilege`).
      - `pg_get_constraintdef` of `outreach_leads_status_check` lists `replied`.
   5. Record only the versions that passed step 4, from a checkout whose `supabase/migrations` holds the files exactly as applied: `supabase migration repair --linked --status applied 20261225120000 20261225130000` when both went in (one transaction), or the same with `20261225130000` alone if it went in ahead of the rest. Never record `20261225120000` while `to_regclass('public.outreach_email_events')` is null. `supabase migration list --linked` then shows each recorded version under Local and Remote.
2. Set `BREVO_WEBHOOK_SECRET` (32+ random characters) in the deployment's environment and redeploy. Without it the webhook answers 503.
3. In Brevo → Transactional → Settings → Webhooks, add `https://<site>/api/email/brevo-webhook` with events Delivered, Opened, Clicked, Hard bounce, Soft bounce, Invalid email, Spam, Unsubscribed, Blocked, and authentication **Bearer token** = the secret (or Basic auth with the secret as the password).

## Smoke test before full volume

Before any of these: `npx tsc --noEmit` and `npx vitest run tests/utm.test.ts tests/brevo-events.test.ts tests/n8n-brevo-template.test.ts tests/campaign-scoreboard.db.test.ts tests/outreach-fail-closed.test.ts tests/supabase-config-guards.test.ts tests/outreach-leads-status.db.test.ts` pass. The database tests run on a real Postgres (PGlite): they apply each migration twice, run the scoreboard, and upgrade a copy of production's status check.

1. **Webhook: 401 and idempotency.** Without the secret the answer is 401 and nothing is stored. With it, the same sample `delivered` event sent twice answers `recorded: 1`, then `recorded: 0, duplicates: 1`. Tag it `smoke-test` so the scoreboard leaves it out.
2. **n8n preview (`dry_run = true`, the default).** Import the template and run it as shipped: the preview lists at most `test_batch_limit` (10) payloads with tagged CTAs, and nothing is sent.
3. **Seed send (`dry_run = false`).** Put the internal addresses (10 at most, for the packet's 10-contact internal test) in `seed_inboxes`, and only those in the recipients node. Every other address is dropped before the send node. Within a few minutes `outreach_email_events` holds `delivered` rows with `is_test = true`, and the scoreboard leaves them out.

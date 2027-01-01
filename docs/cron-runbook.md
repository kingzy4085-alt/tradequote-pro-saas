# Cron runbook

How the scheduled jobs actually run, what a failure looks like, and what is safe to
rerun. This is the inventory of record; if it disagrees with `vercel.json` or a route
comment, trust the code and fix this file.

## Inventory

Vercel (`vercel.json`) runs `GET /api/cron/daily` at **15:00 UTC** daily (09:00 in
Saskatchewan, year-round), `GET /api/cron/outreach` once in each hour from 11:00 to
23:00 UTC (05:00 to 17:00 in Saskatchewan), `GET /api/cron/trial-emails` once in each
hour from 14:00 to 02:00 UTC (08:00 to 20:00 in Saskatchewan), and
`GET /api/cron/proposal-follow-ups` once in each hour from 12:00 to 23:00 UTC. The free
plan allows one run a day per schedule, at any minute of its hour, so outreach is 13
schedules, proposal follow-ups 12 and trial emails 12: the daily job makes their 15:00 call.
Everything else is either called by that job, called by n8n, or called by hand.
Vercel does not retry a failed cron, and a 500 from the daily job is the signal —
there is no second chance until tomorrow unless someone reruns it (safe, see below).

| Route | Method | Trigger | What it does |
| --- | --- | --- | --- |
| `/api/cron/daily` | GET | Vercel, 15:00 UTC | Orchestrator: automation inline, safety sweep, then trial-emails → digest → job-costs → events → status over HTTPS, then the outreach batch. `?dryRun=1` previews outreach only. |
| `/api/cron/automation` | GET | Daily (inline); manual/n8n | Status flips + alert evaluation per company (company-local date), Sunday housekeeping/retention, safety-email sweep. |
| `/api/cron/trial-emails` | GET | Vercel, hourly 14:00 to 02:00 UTC (15:00 through the daily job); manual | The one trial email due, if any, per trialing company owner: day 0 welcome, day 2 check-in, day 5 reminder, last day. Signup sends the day 0 one itself; this catches it if that failed. |
| `/api/cron/digest` | GET | Daily; manual | Safety sweep, per-person alert digest (foreman and up), automation health check. |
| `/api/cron/job-costs` | GET | Daily; manual | Recomputes every job's costs from scratch (safety net behind triggers). |
| `/api/cron/events` | GET | Daily; n8n may call every ~15 min | Sweeps growth events and delivers them to n8n. `ready:false` (200) means its table is not applied yet. |
| `/api/cron/status` | GET | Daily (last); uptime monitor | Automation health. 200 healthy, 503 not. **Not a pure read:** emails the operator at most once a day when something is wrong. |
| `/api/cron/scoreboard` | GET | Manual/n8n | Read-only funnel counts, `?days=1..366` (default 30) or `?from=&to=`. Includes the cold-email funnel by campaign. No writes, no email. |
| `/api/cron/outreach` | GET | Vercel, hourly 11:00 to 23:00 UTC | One outreach batch, under the same switches and caps as the daily job's. `?dryRun=1` previews. |
| `/api/cron/outreach` | POST | n8n (its hourly workflow stays off) or by hand | Outreach batch / seed / scoreboard. Owned by the outreach lane; dry-run unless `dryRun` is exactly `false`, plus its own switches. |
| `/api/cron/proposal-follow-ups` | GET | Vercel, hourly 12:00 to 23:00 UTC | Day 2 and day 5 reminders on emailed proposals, 9:00 to 16:59 in each company's time zone ([proposal-follow-ups.md](proposal-follow-ups.md)). `ready:false` (200) means its table is not applied yet or `UNSUBSCRIBE_SECRET` is not set. |
| `/api/cron/suppressions` | POST | n8n | One suppression, or `{sync:true}` from Brevo. Owned by the outreach lane. Sends no email. |
| `/api/cron/vendor-prices` | POST | n8n, biweekly | Supplier price sync. Owned by the pricebook lane; dry-run unless `dryRun` is exactly `false`. |

Known doc drift (not fixed here, outside this lane's partition): the README
"Scheduled jobs" table still lists five separate Vercel schedules
(job-costs 09:00, automation 10:00/11:00, trial-emails hourly, digest 15:00,
status 16:00 UTC). That is not true today: only the daily job, the hourly outreach
batch, the hourly trial emails and the hourly proposal reminders are scheduled, and the
daily job calls the rest at 15:00 UTC. Alert "today" boundaries still use each company's
local date, so the single UTC time does not shift anyone's due dates.

## Auth

Every route above requires `Authorization: Bearer $CRON_SECRET`
(`lib/cron.ts: requireCron`, shared by all lanes — changes must stay
backward-compatible for outreach/vendor callers).

- Comparison is constant-time over SHA-256 hashes of both sides, so neither the
  secret nor its length leaks through timing.
- Missing or whitespace-only `CRON_SECRET` fails closed: every route answers
  500 "Server is not configured correctly" and nothing runs. Wrong secret: 401.
- Production requires 32+ characters (`scripts/check-env.ts`). Rotating the
  secret means updating Vercel **and** every n8n workflow in the same sitting;
  until both match, n8n-triggered jobs 401 and the daily job's internal calls
  still work (it forwards the header Vercel sent).
- The secret is never logged. Logs carry company/alert UUIDs and counts only;
  send errors are logged as the provider status (`Brevo 400`), never the body,
  which can echo a recipient address. No personal email or phone appears in any
  cron log line, summary, or health problem.

## Failure semantics (partial failure is failure)

A job that did some work and failed some work answers **500 with the counts in
the body**, never a clean 200. One place decides (`cronSummaryFailed` in
`lib/cron.ts`): any `failed`/`companiesFailed` count, `outOfTime`, a truncated
sweep, an unrecorded run (`runRecorded:false`), `notConfigured`, or
`healthy:false`.

- The daily orchestrator judges each internal call on status **and** body, so a
  200 carrying `failed: 1` (or trial/digest `notConfigured:true` when email
  settings are missing) fails the daily run and names the path in `failed[]`.
  `internalResults` keeps the HTTP status per path; `internalSummaries` echoes
  each body (counts/health only). The one soft case is events `ready:false`.
- Standalone trial-emails/digest with email not configured still answer
  200 `notConfigured:true` (a direct caller may be probing config); the daily
  job treats it as failure because production email is required by check-env.
- One part failing never stops the rest of the daily run. The exceptions are
  time: a part that cannot start inside the deadline is skipped and named in
  `failed[]` (`outreach-out-of-time`, or the path with status 0), rather than
  being killed mid-send by the platform.

## Time budgets

Function `maxDuration` is 300s for daily/automation/digest/job-costs/outreach,
120s suppressions, 60s trial-emails/events/vendor-prices/status (scoreboard sets none).
Inside that, each job stops itself in time to answer and report:

- Daily: 270s deadline. Automation is capped at 150s inside the daily job
  (270s standalone), safety sweep 60s, internal calls get per-path timeouts
  covering each job's own budget (trial 55s, digest 60s, job-costs 60s,
  events 30s, status 15s), outreach only starts with ≥15s left.
- Automation/digest/job-costs: 270s standalone, companies in id order in
  batches of 200 (cursor by id, no offset drift). `outOfTime:true` means the
  tail waits for the next run; automation's per-company `last_run_date` makes
  the next run skip finished companies and pick up the tail.
- Trial-emails: 50s budget inside its 60s function, batches of 200, at most
  one step per company per run, so a missed run never becomes a backlog.
- Proposal follow-ups: 45s budget inside its 60s function. What is left waits
  for the next hour, and each reminder has two days of tries.
- Safety sweep: 100-alert cap + 60s budget. `truncated:true` means more may
  still be waiting; the next sweep (digest, daily, or the next save in that
  company) takes the next 100, oldest first, 7-day lookback.
- Digest reads are capped (2,000 alerts, 5,000 member-state rows, 5,000 send
  rows per company); hitting a cap sets `alertsTruncated` and fails the run
  rather than silently emailing an incomplete digest as if it were whole.
- Scoreboard pages at 1,000 rows with no page cap and no `maxDuration` set;
  it is read-only and owned by the analytics lane, so that hardening is theirs.

At current scale none of these budgets are close. If `outOfTime` ever appears,
the fix is to split the daily orchestrator into separate n8n/Vercel schedules
per route (they are all independently callable and idempotent), not to raise
budgets blindly.

## Idempotency / rerun safety

Rerunning any job the same day is safe; that is the recovery procedure.

- **Automation:** per-company run is one RPC keyed by company-local date;
  `alreadyRun` companies are skipped. Status flips and alert buckets are
  recomputed from source data, so a rerun converges. Locked companies
  (expired trial, cancelled) are skipped, not flipped.
- **Safety email:** an alert is claimed (`emailed_at`) before sending and
  released only if nobody received it. Partial delivery is not retried, so
  nobody gets it twice. Trade-off: a crash between claim and send loses that
  email (the alert still shows in the app); there is no at-least-once retry.
  Alerts with no eligible recipient are claimed and logged, not re-offered if
  someone later opts in.
- **Digest:** claimed per person per company-local day (`claim_digest_send`),
  released on send failure. `alreadySent` on a rerun is expected.
- **Trial-emails:** step claimed in `trial_emails` before sending, released only
  when it definitely did not go (not configured, rate limited); a thrown or
  unanswered send keeps its claim. A claim error counts as `failed`, losing
  the claim race counts as `alreadySent`. One step per run. The steps are
  `welcome` (first 24 hours), `check-in` (48 to 96 hours after signup, no
  estimate of their own), `ending` (48 to 30 hours left) and `last-day` (24 hours
  left or less). The last two follow the real `trial_ends_at`. Each goes out once: a
  trial extended after them gets no second reminder unless its two rows are removed
  from `trial_emails`. Nothing sends after the trial ends, once the
  company is anything but `trialing` (re-read just before each send), or to an
  address in `email_unsubscribes` (marketing) or `outreach_suppressions` (address
  or domain). If either list can't be read the run answers 500 and sends nothing.
- **Proposal follow-ups:** each reminder is claimed in `proposal_follow_ups`
  before sending, and everything that can stop it is read again after the
  claim. The claim is given back only when nothing can have gone out (our
  settings or the provider's limit); after a timeout it is kept, so the client
  may miss a reminder but never gets it twice.
- **Trial expiry itself:** no cron flips `subscription_status`. Write access
  is computed from `trial_ends_at` at request time, so expiry takes effect
  exactly on time even if every cron is down; the crons only send the emails
  and freeze alert evaluation for locked companies.
- **Job-costs:** full recompute; a second run changes nothing.
- **Events:** keyed inserts + delivery state; repeats send nothing twice.
  Undelivered events stay queued and the run answers 500 with `failed` count.
- **Housekeeping/retention:** Sundays (UTC) inside automation. A failure now
  counts as a failed run (`housekeepingFailed:true`) instead of only logging,
  because retention silently not running breaks the privacy page's promises.
- **Operator alert:** at most once per UTC day, recorded in `automation_runs`
  after a successful send. Two health checks racing in the same minute can
  both send before either records; that is a duplicate operator email, not a
  customer-facing one. A failed operator send is retried on the next check.

## Health and run logging

- `automation_runs` records automation and digest runs (counts, duration,
  out-of-time, summary JSON — no addresses). If the record itself cannot be
  written, the summary says `runRecorded:false` and the route answers 500;
  health will then also go stale, which is the correct alarm.
- `/api/cron/status` is unhealthy when: run history cannot be read, no
  successful automation run exists, the last successful automation run is
  >26h old, the latest automation/digest run had failures or ran out of time,
  or a digest that has run before has not run for >26h. A digest that has
  **never** run is not flagged (email may not be configured yet).
- Digest health is reported, not conflated: the digest route answers 500 for
  digest/sweep failures and carries `healthy` separately; an unhealthy
  automation history alone does not fail an otherwise clean digest.

## When a run fails

1. Read the response body first: `failed[]` (daily) or the counts name the part.
2. Check `/api/cron/status` (cron secret) for `problems[]`, then the Vercel
   function logs for the named job. Log lines name the job and company/alert
   UUID; there is no PII to redact before sharing them.
3. Fix the cause (usually env/config or a database migration not yet applied),
   then rerun the single route with the cron secret. Reruns are safe per the
   table above; do not rerun outreach/vendor routes from this runbook — those
   lanes own their switches and seed/cap gates.
4. If `outOfTime` or `truncated` repeats, it is a scale signal, not a blip:
   split schedules per route and watch `automation_runs.duration_ms`.

## Proof still owed (live, after merge + deploy)

None of this is proven on production until it is deployed. After merge, with
the cron secret and without sending anything new to customers:

- `GET /api/cron/status` → 200 after a daily run, `lastDigestAt` present.
- `GET /api/cron/daily?dryRun=1` → outreach preview only, nothing sent.
- One real daily run (or wait for 15:00 UTC): body `ok:true`, `failed:[]`,
  every `internalResults` 200, summaries echoed. Screenshot the Vercel cron
  invocation + response for Kyle.
- Rerun `/api/cron/automation` and `/api/cron/digest` the same day → counts
  show `alreadyRun`/`alreadySent`, no duplicate email in Brevo logs.
- Wrong secret → 401 on each route; that is the only auth proof needed live.

# Digest / status cron: dry-run safety (Lane AP)

Scope: `app/api/cron/digest/route.ts`, `app/api/cron/status/route.ts`, their
tests, and this doc. `lib/automation.ts`, `lib/cron.ts`, the daily
orchestrator, and the outreach/vendor/trial crons are fenced to other lanes
(Lane V cron reliability edits the same two route files for error handling —
rebase order matters; this lane's change is additive: preview surface,
operator gate, response labelling).

## What was wrong

- Neither route had a server dry-run. Any caller with the cron secret —
  including the n8n alerts/digest template from Lane AJ (#127) — triggered
  real email on its first test run.
- `/api/cron/status` looked like a read but is not one on its live surface:
  when the automation is unhealthy it emails the operator and records an
  `operator-alert` run row. An uptime monitor polling it can be the thing
  that sends that email.
- A fake transport is **not** a preview. The real jobs claim before sending:
  `digest_sends` per member per company-local day (`claim_digest_send`),
  `alerts.emailed_at` for immediate safety alerts, and the operator-alert
  row after a successful operator email. Running the real job with a stub
  sender that reports success would burn today's claims, and the real run
  would then skip those people as already sent. Previews therefore never
  call the sending jobs and never pass a transport to the health check.

## The surfaces now

All surfaces require the cron Bearer secret first (`requireCron`,
timing-safe compare, fail-closed: wrong secret 401, no secret configured
500). A preview is still an authenticated call — counts are operational data.

| Call | Behaviour |
| --- | --- |
| `GET /api/cron/digest` (no parameter) | **Live.** Existing daily-job call, unchanged sending behaviour, body now labels `dryRun:false` and includes the immediate-alert summary. |
| `GET /api/cron/digest?dryRun=1` | Read-only preview (any value except `0`/`false`). |
| `POST /api/cron/digest` | Preview by default. Sends only when `dryRun` is exactly `false` in the body and the query does not disagree (`isDryRun`). This is the surface new triggers (n8n) should use. |
| `GET /api/cron/status` (no parameter) | **Live.** 200 healthy / 503 unhealthy; may email the operator (below). Body labels `dryRun:false`. |
| `GET /api/cron/status?dryRun=1` | Look only: same 200/503, `wouldEmailOperator` instead of sending, no row written. |
| `POST /api/cron/status` | Preview by default, same exact-false rule as digest. |

Why bare GET stays live: `vercel.json` runs only `/api/cron/daily`
(`0 15 * * *` UTC), and daily calls digest/status with no parameter.
Flipping the GET default to preview from this lane would silently stop all
digests. The safe migration, owned by the daily/Lane V side, is: daily
passes `?dryRun=false` explicitly, then the GET default can flip to preview.
Until then, **a bare GET is a send** — the `dryRun:false` label makes that
visible in logs, it does not prevent it. Daily's own `?dryRun=1` previews
only the outreach batch; it does not preview digest/status.

## Preview honesty

Digest preview returns counts only — no recipient addresses, so an n8n
execution log holds no member email. Fields: `eligibleMembers` (foreman
rank and up, writable subscription), `companiesWithOpenAlerts`,
`openAlerts`, `pendingImmediateAlerts`, `alreadyClaimedToday` (claim date
is each company's local date via `companyToday(province)`, not UTC),
`optedOutMembers` (alerts-scope unsubscribes), `wouldEmailUpperBound`,
health/`wouldEmailOperator`, `sent:0`, `claimsWritten:0`.

`wouldEmailUpperBound` is an upper bound, not a promise: the real job also
filters per member (changed since their last digest, snooze/dismiss, rank
visibility), so it may email fewer. Preview scans at most 200 companies
(`companiesTruncated` says if it stopped) and 5,000 alert/claim/opt-out
rows. A preview read failure answers 500 with `sent:0` rather than invented
counts. Preview works when email is unconfigured (`emailConfigured:false`)
— that is exactly when an operator wants to look.

## Operator email gate

The health email may go only to a configured address: `OPERATOR_EMAIL`,
else `EMAIL_REPLY_TO` (the configured reply-to/support identity). Nothing
is hardcoded in these routes, and no personal address is published. The
response names the source (`operatorSource`) without revealing the address.
`env.operatorEmail()` itself is unvalidated, so the routes validate the
format and pass **no transport** when it is missing or malformed — the
check still reports unhealthy (503), it just sends nothing. Set
`OPERATOR_EMAIL` to the support/operator inbox (public support is
support@scopeiron.ca) rather than relying on the reply-to fallback.

## Idempotency and dedupe: what holds, what does not

Holds (existing `lib/automation.ts` behaviour, unchanged here):

- Digest: claim-then-send per (company, member, company-local date) via a
  primary-key insert; a repeat run the same local day sends nothing twice.
  A failed send releases the claim so the next run retries that member.
- Immediate safety alerts: claimed by setting `emailed_at` before sending;
  released only if **nobody** received it, so a retry cannot double up on
  recipients who did. Partial delivery keeps the claim — the members who
  missed it see the alert in-app only. That trade-off is deliberate; know it.
- Operator alert: sequential calls email at most once per date (tested).

Does not hold / owed to the lib and migration owners (outside this lane's
partition — do not paper over these):

1. **Operator dedupe race.** The check reads for today's `operator-alert`
   row, sends, then inserts. Two concurrent live calls (daily digest +
   status, or a monitor retry) can both see no row and both email. There
   is no unique constraint on `automation_runs(job, run_date)`. Fix needs a
   claim-first insert plus a partial unique index for `operator-alert`
   (parked-migration lane), or accepting duplicate operator mail.
2. **Operator dedupe date is UTC, not America/Regina.** `run_date` is the
   UTC date, which rolls over at 18:00 Regina (CST). "Once a day" can
   therefore mean an evening alert and another the next Regina morning.
   Responses label this `operatorAlertDedupe: "once-per-utc-date"`.
3. **Crash between claim and send.** A digest member claimed and then lost
   to a function kill is skipped for that local day (`alreadySent`); their
   items are still open alerts and surface in the next digest, but the
   claim row also moves their "since last digest" watermark, so items that
   did not change again may drop out. Same shape for immediate alerts
   claimed but never sent: `emailed_at` is set, no retry sweep picks them
   up. No claim expiry exists today.
4. **Digest run record.** `recordRun` failures are logged, not surfaced;
   a digest that sent but did not record can look stale to the health
   check and trigger an operator email about a job that worked. (Lane V is
   touching run-record honesty in `lib/automation.ts`.)

## Timezone / scheduling honesty

- Vercel cron is UTC only: daily at 15:00 UTC = **09:00 America/Regina**.
  Saskatchewan does not observe DST, so that mapping holds year-round.
  Other provinces' companies get digests at their own local time on the
  same run; the claim date is per-company local (`companyToday`), so a
  BC company and an Atlantic company can be on different claim dates in
  one run. Responses carry `schedule.reginaNow` so a log line is
  unambiguous.
- Health staleness is 26 hours since the last clean automation run — one
  missed daily run plus two hours of slack, not "yesterday".

## n8n / new triggers

Use POST with the Bearer credential, body `{ "dryRun": true }` first;
check `wouldEmailUpperBound`, `pendingImmediateAlerts`, `healthy`,
`wouldEmailOperator`. Only then consider `{ "dryRun": false }`, and pick
one owner: if Vercel daily already runs the digest, an n8n live digest is
a second trigger the same local day — claims stop duplicate member email,
but the immediate sweep and operator check still run again. Lane AJ's
template `03-alerts-digest-trigger.json` (#127, fenced here) can now point
its preview step at `POST /api/cron/digest` + `POST /api/cron/status`
instead of a live GET; that template update is owed to its owner.

## Tests

`tests/digest-status-cron.test.ts` (fake Brevo transport via stubbed
`fetch`, in-memory DB): auth fail-closed on preview surfaces; preview
counts with zero sends, zero writes (every DB call a select), no addresses
in the body; POST default-preview and query/body disagreement; preview
with email unconfigured; bare GET live labelling; status preview on
unhealthy (503, `wouldEmailOperator`, nothing recorded); live operator
email only to the configured address, sequential once-per-date dedupe,
malformed/unset operator means report-only, reply-to fallback named.

## Proof owed (not done here)

- No production call was made and nothing was sent. After merge + deploy:
  signed/secret-authenticated `POST /api/cron/status` and
  `POST /api/cron/digest` previews against production, confirming
  `dryRun:true, sent:0` and counts that match the dashboard; then confirm
  the next daily run still sends (bare GET unchanged) before any n8n
  trigger is enabled.
- Lane V rebase: its digest/status error-handling changes and this lane's
  preview surface must land together without dropping either.

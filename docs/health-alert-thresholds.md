# Operator health alert thresholds: levels, dedupe, dry run (spec)

Lane CG. Docs + guard test only. This lane builds **no UI, no route, no
migration, and no code**, applies nothing, sends nothing, and merges
nothing. It specifies the one threshold ladder every operator health
signal plugs into — automation/digest run health today, the
uncertain-email queue counts from Lane BV next — so the implementation
lane builds one ladder, not a new alert path per signal.

Base: `release/v1` at `acb856d`. Production was still on the older
`6d8587f` build when this was written (Vercel Hobby daily deployment
limit; waiting it out), so nothing below is live. No DB apply, no email
sent, no secrets, no personal email/phone. Kyle's complete-build
checklist untouched. Public support contact in this flow is
support@scopeiron.ca (async only).

## Dependencies and gates (read first)

- **Lane BV** (`docs/uncertain-email-queue.md` +
  `tests/uncertain-email-queue.test.ts`, guard passing 20/20) is **local
  only at the time of writing: its branch is absent from the remote and
  it has no PR**. BV defined the queue counts (`uncertain`,
  `staleClaimed`, `actionable = uncertain + staleClaimed`,
  `failedPreAccept`, `oldestActionableAgeHours`) and first stated the
  warning/escalated/systemic numbers this spec adopts unchanged. Until
  BV lands, those counts do not exist in the tree this spec sits on;
  the implementation lane must not invent a second definition of
  `actionable` or re-derive the numbers. If BV's numbers change before
  it lands, this doc and its guard change in the same PR, never after.
- The queue counts additionally gate on Lane BI's outcome schema being
  merged and applied (BV's gate). Before that, the counts read reports
  unavailable/schema-missing, which this ladder treats as systemic
  (below), never as zero.
- Run-health signals (automation/digest) need no new schema and can be
  implemented first; the ladder must work with the queue signal absent
  and must not claim queue coverage it does not have.

## Existing operator surfaces on this base (cited)

- `app/api/cron/status/route.ts`: `requireCron`-gated; returns
  `checkAutomationHealth(...)` as `{ healthy, lastSuccessAt, problems,
  operatorEmailed }` with HTTP 200 when healthy and **503 when not**, so
  an uptime monitor can watch it. This stays the one health surface;
  the ladder adds a level and counts to this payload, not a new route.
- `lib/automation.ts` `checkAutomationHealth`: health today covers only
  the `automation`/`digest` jobs — no successful automation run on
  record, last success older than `STALE_AFTER_MS` = 26 hours, or the
  latest `automation`/`digest` run having `companies_failed > 0` or
  `out_of_time`. An unreadable run history is itself a problem. When
  `problems` is non-empty it emails the operator **at most once a day**,
  deduped by an `automation_runs` row with `job = 'operator-alert'`
  keyed on the **UTC date** (`utcDate(now)`), and the email body is the
  problem lines plus the status URL. The dedupe row is recorded only
  after the provider accepts the send.
- `lib/env.ts`: the operator address is `OPERATOR_EMAIL`, falling back
  to `EMAIL_REPLY_TO`. With neither set (or email settings missing) no
  operator email is sent and the code only logs a warning — health
  still reports unhealthy and status still returns 503.
- `app/api/cron/digest/route.ts` + `runDigestJob` in
  `lib/automation.ts`: the digest is **customer-facing** — each
  company's foreman-and-up get their own changed alerts by email. The
  route also runs `checkAutomationHealth` and returns
  `{ ...summary, healthy }` to the cron caller. Operator counts,
  levels, and problem lines must **never** go into a customer digest;
  "operator digest" in this spec means the health problem lines plus
  the operator email above, nothing else.
- `app/api/cron/daily/route.ts`: the one daily job (`vercel.json`,
  `0 15 * * *` UTC). It calls `/api/cron/status` (and trial-emails,
  digest, job-costs, events) internally but records **only each path's
  HTTP status** in `internalResults`; response bodies are discarded.
  Consequence: counts added only to a job summary body would be
  invisible to the daily aggregation. The status surface is the
  durable channel — pollable, 503-driving, and it sends the operator
  email. Its `?dryRun=1` preview (any value but `0`/`false` previews,
  per `lib/cron.ts`) is the dry-run precedent this spec copies.
- `lib/alerts.ts`: customer alert severities are
  `critical`/`warning`/`info`, and members can snooze their own alerts
  (`alert_member_state.snoozed_until`, honoured in `alertsForMember`).
  That snooze is a customer-alert feature only; it must never suppress
  an operator health level, a 503, or the operator email (below).
- `lib/provinces.ts` maps Saskatchewan to `America/Regina`, and
  `companyToday` in `lib/alerts.ts` already computes a local calendar
  date from an IANA zone. The Regina dedupe day below reuses that
  pattern; it does not add a timezone dependency.

## Signals and daily counts

Every status read computes the same snapshot. Counts are numbers and
ages only (privacy rules below).

| Signal | Source | Counts reported |
|---|---|---|
| Automation run health | `automation_runs` (`job = 'automation'`) | `lastSuccessAt`, hours since last success, latest `companies_failed`, latest `out_of_time` |
| Digest run health | `automation_runs` (`job = 'digest'`) | latest `companies_failed`, latest `out_of_time` |
| Uncertain-email queue (BV, gated) | `trial_emails` outcome counts | `uncertain`, `staleClaimed`, `actionable`, `failedPreAccept`, `oldestActionableAgeHours`, new uncertain rows this Regina day |

The status payload gains `level` and `counts` alongside the existing
`healthy`, `lastSuccessAt`, `problems`, and `operatorEmailed` fields;
existing fields keep their meaning so the uptime monitor and the daily
job's status-only aggregation keep working. `healthy` is true exactly
when `level` is `clean`. The operator email carries the same counts
snapshot (the daily counts) plus the problem lines and the status URL,
so one email a day is enough to see the numbers without opening
anything.

A counts read that errors is a problem, never zeros. A signal that is
not yet implemented (queue before BV/BI) reports itself unavailable in
`counts`; it does not silently read as a clean zero, and the payload
must not claim coverage it does not have. Once the queue signal is
implemented, unavailable/schema-missing counts as systemic (below).

## Threshold ladder

One ladder for all signals. Level precedence is
systemic > escalated > warning > clean; the highest level any signal
reaches is the level reported. Any level above clean puts at least one
line in `problems`, makes `healthy` false, and makes
`/api/cron/status` return 503. Escalation changes the problem-line and
subject wording only — never the email frequency.

| Level | Condition | Behaviour |
|---|---|---|
| Clean | `actionable = 0`, no run-health problem, counts readable | Counts reported; health unaffected; status 200; no operator email. Fresh claimed, legacy, and failed-recipient counts never alert on their own. |
| Warning | `actionable >= 1` (any uncertain or stale claimed row), **or** any run-health problem: no successful automation run, last success over 26 hours ago, latest automation/digest run with failures or out-of-time | Problem line(s) with counts + oldest age; status 503; operator email once per Regina day. One actionable row is enough: each is a possibly lost or duplicated onboarding email needing manual Brevo proof, and uncertain outcomes should be rare. |
| Escalated | Oldest actionable age over 24 hours, **or** `actionable >= 5`, **or** `staleClaimed >= 3`, **or** 3+ new uncertain rows in one Regina day | Problem-line wording escalates (age/counts called out, level named in the subject); still one operator email per Regina day — no per-row, per-hour, or per-escalation email. `staleClaimed >= 3` or 3+ new uncertain in a day suggests a systemic sender/stamp fault, not independent accidents: investigate the send path before resolving rows one by one. |
| Systemic | `actionable >= 10`, **or** a counts read itself fails / the run history is unreadable / implemented queue counts are unavailable | Problem line says the signal is systemic or unreadable. A failed read is a problem, never a zero. Consider pausing trial sends until the cause is known rather than minting more uncertain claims; pausing is an operator decision, never automatic. |
| Calm backlog | `failedPreAccept >= 1` with oldest over 24 hours, or `failedPreAccept >= 3` | Warning-level problem line (provably unsent steps are blocked until an operator deletes them). Inside 24 hours and under 3, counts only. |

Boundary rules, so the guard and the implementation cannot drift:
thresholds are inclusive exactly as written (`>= 1`, `>= 5`,
`staleClaimed >= 3`, `>= 10`, 3+ new in a day); the age lines are
strictly over (`> 24` hours oldest actionable, `> 26` hours since last
success, matching `STALE_AFTER_MS` today). A value sitting exactly on
an age line has not crossed it.

Clearing: the level returns to clean only when every condition clears
— `actionable` back to 0, the calm-backlog condition gone, and a
successful automation run inside 26 hours with no latest-run failures.
**There is no acknowledge, snooze, mute, or hide for operator health**
— not in the payload, not in the email, not as an env switch. The
member alert snooze in `lib/alerts.ts` applies to customer alerts
only and must not be wired into this ladder. The once-per-Regina-day
email dedupe is the only noise control; the 503 and the counts stay
visible for as long as the condition does.

## Dedupe: one operator email per Regina day

- The dedupe day is the **America/Regina calendar day**, replacing the
  current UTC-date key. Saskatchewan stays on CST (UTC-6) year-round,
  so the UTC date flips at 18:00 Regina: under the current code two
  operator emails can land in one Regina evening (one before 18:00,
  one after), and a problem first seen at 17:00 Regina can be
  re-emailed an hour later as a "new day". The implementation computes
  the Regina date the way `companyToday` computes a company-local date
  and keys the existing `automation_runs` dedupe row
  (`job = 'operator-alert'`, `run_date` = Regina date) on it. No new
  table.
- At most one operator email per Regina day across **all** signals and
  levels combined. A level rising later the same Regina day (warning
  in the morning, systemic by afternoon) does not send a second email;
  the status 503 and counts are the live signal, and the next Regina
  day's email carries the then-current level and counts.
- The dedupe row is claimed before sending so two concurrent status
  reads cannot both email, following the digest's claim-before-send
  pattern. On a provably failed send the claim is released so the next
  status read that Regina day may retry; on an uncertain send outcome
  the claim is kept and nothing is resent that day (Lane BV/BE
  semantics — uncertainty resolves to keeping). This tightens today's
  check-then-send, where the row is recorded only after acceptance and
  concurrent reads can double-send.
- No operator address configured, or email settings missing: no email,
  no dedupe claim consumed, health and 503 unaffected, warning logged
  (today's behaviour, kept). Configuring the address later the same
  Regina day still gets that day's one email.

## Dry run

- `GET /api/cron/status?dryRun=1` computes the full snapshot — level,
  counts, problem lines — and returns it with `dryRun: true` and
  `wouldEmail` (whether a real read at that moment would send the
  day's operator email). It **sends nothing, writes no dedupe row, and
  consumes no dedupe**: a real read immediately after a dry run still
  sends the day's one email if the level is above clean.
- Any `dryRun` value but `0`/`false` previews, matching the daily
  route and `lib/cron.ts`, so `dryRun=true` can never start a real
  send. The route stays `requireCron`-gated in both modes; dry run is
  not a public health page.
- The dry-run response mirrors the real HTTP status (503 above clean,
  200 when clean) so a rehearsal proves the monitor behaviour too. For
  the same reason the uptime monitor must poll the plain status URL,
  never the dry-run URL.
- Dry run is the required first step of every proof below and of any
  future threshold change: show the level/counts/wouldEmail it would
  produce before anything is allowed to send.

## Privacy: no recipients, anywhere

- Status payload, operator email, and logs contain counts, ages,
  levels, problem lines, and the status URL only. **No recipient
  addresses anywhere** — not selected, not logged, not exported. Also
  excluded: company ids and names, member/owner names, per-company
  step detail, raw provider error text (it can echo an address),
  unsubscribe URLs/tokens, and secrets.
- The operator address itself (`OPERATOR_EMAIL` / `EMAIL_REPLY_TO`) is
  never echoed in the payload or logs; `operatorEmailed` and
  `wouldEmail` are booleans, not addresses.
- Operator counts and problem lines never go into a customer digest,
  a signed-in company user's view, n8n, or any scoreboard consumer.
  The digest route's `{ ...summary, healthy }` cron response may gain
  `level`, but the customer email body must not change.
- Problem lines name the signal and the numbers ("uncertain-email
  queue: 5 actionable, oldest 31h"), never which company or person a
  row belongs to. Row detail stays behind BV's operator-only queue
  view.

## Proof owed (test company, own inbox only)

None of this is proven by this document. After the implementation
lane ships (and BV/BI for the queue signal), prove with a **test
company and the operator's own inbox only** — never induce a failure
against a real owner:

1. Dry run first: clean state returns level clean, counts, status 200,
   `wouldEmail: false`, sends nothing. Induced warning state returns
   503 with `wouldEmail: true`, sends nothing, and a real read right
   after still sends the day's one email to the own inbox.
2. Threshold boundaries, each side of each line: `actionable` 0/1
   (clean/warning), 4/5 (warning/escalated), 9/10
   (escalated/systemic); `staleClaimed` 2/3; oldest actionable age at
   and over 24 hours; 2 vs 3 new uncertain rows in one Regina day;
   last automation success at and over 26 hours. Level, 503/200, and
   problem-line wording match the ladder at every boundary.
3. Regina dedupe: two real reads the same Regina day send one email
   total, including across the 18:00 Regina UTC flip; a read after
   Regina midnight sends the new day's email; a level rise the same
   Regina day sends no second email; a provably failed send releases
   the claim and the next read retries; an uncertain send outcome
   keeps the claim and nothing resends that day.
4. No snooze: with a member alert snoozed in the test company and a
   warning condition live, status still returns 503 with counts, and
   no acknowledge/snooze/mute control exists on the operator surface.
   Clearing the condition (actionable back to 0, clean run recorded)
   is the only way back to clean/200.
5. Privacy: status payload (both modes), operator email, and logs
   contain no recipient address, company id/name, or operator address
   (grep them); the customer digest for the test company contains no
   operator counts or problem lines.
6. Unreadable counts: with the counts read forced to fail, level is
   systemic with a problem line saying unreadable — never zeros,
   never clean.
7. Cleanup: test-company rows and proof dedupe rows are wiped with the
   rest of the proof/test data before any outreach/sending to people,
   and the status read is clean with zero counts afterwards.

No checklist moves on the basis of this spec. Checklists move only on
signed-in production proof.

## What this lane does not claim

- Not implemented, not applied, not deployed, not proven in
  production. The level/counts payload, Regina dedupe key,
  claim-before-send, and status dry run are spec for the
  implementation lane, gated as above.
- This spec authorizes no sending, no threshold change in live code,
  no pausing of trial sends, and no change to customer alert
  severities or member snooze. It changes no number BV set; if a
  number must move, it moves in BV and here together, with dry-run
  proof.

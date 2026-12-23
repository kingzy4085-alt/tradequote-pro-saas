# Outreach scrub + seed-gate implementation checklist

Status: **checklist only. Nothing in this document is implemented,
merged, deployed, or proven in production, and no email has been
sent.** Lane CW adds no runtime code, no migration, and no script. It
is the single ordered gate sequence from today to the first compliant
batch, joining the scrub specs, the migration gate, the seed gate,
and the sending flip so no step is taken out of order or claimed done
early. Nothing in this checklist authorizes a merge, a deploy, a
migration, a cleanup run, a seed, or a send, and no checklist moves on
this doc. Sending stays off: `sending_enabled=false`, no prospect
email has ever been sent, and the seed has never run.

## Verified state today (2026-12-20)

Verified read-only against GitHub for this lane; anything not
re-verified here is marked UNVERIFIED and must be re-checked at the
step that relies on it.

| Fact | State |
| --- | --- |
| Source of truth | `release/v1` @ `acb856d` (verified head for this lane) |
| Production | Still the older `6d8587f` build (PR #86 outreach sequence is merged in git at/before `acb856d`, not live). Vercel Hobby daily deployment limit is being waited out — do not retry Vercel, do not weaken branch protection |
| PR #155 | Open, head `bfd68c7`, `lane/allday-historical-scrub`: historical error scrub spec (`docs/historical-error-scrub.md` + guard 20/20 per lane report; guard count UNVERIFIED by this lane). Count-only inventory, PITR backup, batched replace with `HTTP <status>` or `Scrubbed`, separate run approval, fresh seed gate, old seed row never deleted |
| Lane CL | `docs/outreach-error-scrub.md` + guard 17/17, **local only at `8d9f972`, branch absent on the remote** (guard count per lane report, UNVERIFIED by this lane). Historical cleanup + fresh own-inbox seed gate; a pre-scrub seed does not satisfy the gate |
| Lane CB | `docs/provider-log-scrub.md` + guard 15/15, **local only at `fb264cd`, branch absent on the remote** (guard count per lane report, UNVERIFIED by this lane). Brevo body-300 logging in transactional email, Sentry sink, shared allowlist; amend PR #109 preferred over standalone |
| PR #109 | Open, head `18c75dc`: transactional email. Still contains provider-body logging (300-char slice) — classification without scrubbing |
| PR #112 | Open, head `9e55c6e`: Sentry scrubbing. Not merged |
| PR #101 | Open, head `1241ed6`: outreach reliability + canonical migration `20261220120000`, **NOT APPLIED** |
| Seed prerequisites | SPF fixed (`include:spf.brevo.com`, verified per lane report; UNVERIFIED by this lane). `OUTREACH_ENABLED=true` is set in Vercel Production but takes effect only on the next production deploy. `sending_enabled=false`. Seed trigger needs the cron secret via Kyle's n8n credential — never handle, paste, or log secret values. Kyle approved SPF + seed on 2026-12-20, waiting out the Vercel limit |
| Seed route shape | `POST /api/cron/outreach` with cron auth; `{ seed: true }` runs the own-inbox seed and never touches the lead queue; dry run unless `dryRun` is exactly `false`; `{ scoreboard: true }` is read-only counts. Seed inboxes are fixed in code: support@scopeiron.ca and hello@scopeiron.ca only; the caller supplies no address |

CASL guardrails that bind every step below: documented consent only,
no scraped or purchased lists, sender identification plus mailing
address plus working unsubscribe in every message, suppression
honoured before any send, own-inbox seed first, and a small
Saskatchewan/Alberta electrical batch only on Kyle's explicit
say-so. $0 spend; no personal email or phone anywhere; the public
support address is support@scopeiron.ca.

## Blocked today, plainly

| Step | Blocked today by |
| --- | --- |
| (a) Land/deploy scrub code | CB and CL are local-only packs (branches absent; fresh push approval needed naming each write); PR #109 still logs provider bodies; PR #112 unmerged; and even merged code cannot deploy until the Vercel Hobby limit resets |
| (b) Historical cleanup | PR #155 is a spec, not a run; cleanup needs its own separate run approval, a count-only inventory, and a PITR backup first; scrub code (a) must land first so new rows stop leaking |
| (c) Migration `20261220120000` | PR #101 unmerged, migration NOT APPLIED; needs Kyle's per-migration approval plus backup |
| (d) Deploy with `OUTREACH_ENABLED` effective | Vercel Hobby daily deployment limit; production still `6d8587f` |
| (e) Dry seed | Meaningful only against the deployed scrub build from (d); against today's production it proves nothing about the scrub |
| (f) Real own-inbox seed | Blocked by (a)–(e); also must not run pre-scrub, because on current code a thrown seed failure writes the raw error message into the send log |
| (g) Proof/test-data wipe | Owed after final signed-in proof and before any outreach to people; not yet due, and must not delete outreach send-log or consent records |
| (h) Dry batch | Blocked by (d)–(f); a dry batch before the fresh post-scrub seed proves the wrong gate |
| (i) Flip decision | Kyle's explicit decision only, after (a)–(h) evidence exists. Not today |

## The gate sequence

Run in order. A step starts only when the previous step's evidence
exists; "merged in git" is never "live", and "live" is never
"proven" until signed-in production proof is captured. Each step
lists its exact precondition, command/route shape without secrets,
expected evidence, stop criteria, and rollback.

### (a) Land and deploy the scrub code

- Precondition: fresh approval naming each GitHub write for the
  local-only CB (`fb264cd`) and CL (`8d9f972`) packs; PR #155 spec
  reviewed. Decision recorded: CB amends PR #109 (preferred) versus
  standalone — amending #109 keeps one transactional-email change;
  standalone is acceptable only if #109 is abandoned, and either way
  #109 must not merge while it still slices 300 chars of provider
  body into the send result. CL lands as its own outreach PR (own
  transport, own outcome model). PR #112 (Sentry scrubbing, head
  `9e55c6e`) lands as defence in depth, never as a substitute for
  scrubbing at the source. One shared provider-code allowlist across
  transactional and outreach; two drifting lists fail this gate.
- Command/route shape: affected tests only per PR (canary redaction
  tests with a fake transport; no real email, no real addresses),
  then merge to `release/v1` through branch protection, then one
  production deploy to scopeiron.ca when the Vercel limit allows. No
  preview deploy counts as proof.
- Expected evidence: merged PR numbers with scrub canaries green;
  production build identifier newer than `6d8587f`; signed-in
  production check that the deployed build is the scrub build.
- Stop criteria: any PR still embedding raw provider body or thrown
  message text in a result, log, summary, database field, or Sentry
  event; allowlist entries unverified against Brevo documentation;
  Vercel limit still exhausted (wait, do not retry, do not pay
  without Kyle's say-so).
- Rollback: revert the scrub PR(s) on `release/v1` and redeploy the
  prior build; sending remains off throughout, so rollback never
  exposes a prospect.

### (b) Count-only inventory, backup, separately-approved historical cleanup

- Precondition: (a) deployed, so new rows are safe by construction;
  PR #155 spec accepted; **separate explicit approval for the
  cleanup run itself** — approving the spec or this checklist is not
  that approval.
- Command/route shape: count-only inventory of non-conforming
  `outreach_send_log.detail` and `outreach_leads.last_error` values
  by conformance class (canonical `HTTP <status>`, allowlisted-code
  form, `Network error`, null — everything else non-conforming).
  Counts only: never select, export, paste, or attach the stored
  values. Confirm a PITR backup point exists before any update.
  Then batched replace per PR #155: a value with a parseable leading
  `HTTP <status>` becomes exactly `HTTP <status>`; any other
  non-conforming value becomes `Scrubbed`. Idempotent; second run
  changes zero rows. The old seed row is never deleted, and status,
  outcome, timestamps, provider message id, and consent fields are
  untouched — the send log is the consent record.
- Expected evidence: before/after counts by class, backup point
  timestamp, batch sizes, zero non-conforming rows remaining, second
  run changing zero rows.
- Stop criteria: inventory would require reading values out; no
  verified backup; counts move between inventory and run in a way
  that suggests new leaks (return to (a)); approval does not name
  this run.
- Rollback: restore from the PITR backup point only on Kyle's
  explicit say-so (restore reintroduces the scrubbed text, so it is
  a last resort); the replace itself is forward-only by design.

### (c) Migration `20261220120000` apply gate

- Precondition: PR #101 (head `1241ed6`) reviewed and merged or its
  migration otherwise landed on `release/v1`; **Kyle's per-migration
  approval naming `20261220120000`**; backup/PITR point confirmed;
  (b) complete or explicitly sequenced before/after by Kyle — the
  migration must not be applied casually because it rode along in a
  PR.
- Command/route shape: apply exactly the canonical migration
  `20261220120000` through the normal Supabase migration path; no
  ad-hoc SQL edits, no other migration bundled in silently.
- Expected evidence: migration recorded as applied with timestamp,
  post-apply schema check matching the migration's intent, app
  still healthy signed-in.
- Stop criteria: approval absent or generic; backup unconfirmed;
  migration content differs from the reviewed PR #101 version.
- Rollback: forward-fix migration only, separately approved; never
  hand-edit production schema to undo.

### (d) Deploy with `OUTREACH_ENABLED` effective, `sending_enabled` still false

- Precondition: (a) merged; Vercel Hobby limit reset; Kyle's
  standing instruction to wait out the limit rather than pay still
  holds unless he changes it.
- Command/route shape: one production deploy of `release/v1` to
  scopeiron.ca. `OUTREACH_ENABLED=true` (already set in Vercel
  Production) becomes effective only on this deploy — setting the
  variable was not the same as it being live.
- Expected evidence: production build identifier for the new deploy;
  scoreboard route shape `{ scoreboard: true }` reporting
  `sendingEnabled: false` (counts only, no addresses); explicit
  verification that `sending_enabled=false` in `outreach_settings`
  after the deploy. The deploy must not flip the kill switch.
- Stop criteria: deploy fails or lands a stale build;
  `sending_enabled` reads anything but false; `OUTREACH_ENABLED`
  still not effective in the running build.
- Rollback: redeploy the prior production build; `OUTREACH_ENABLED`
  returning to ineffective is safe because sending stays off.

### (e) Dry seed

- Precondition: (d) evidence exists; cron trigger available through
  Kyle's n8n credential without anyone handling the secret value.
- Command/route shape: `POST /api/cron/outreach` with cron auth and
  body `{ seed: true, dryRun: true }` (dry run is also the default
  unless `dryRun` is exactly `false`). Optionally
  `checkSender: true` on the dry run to read whether Brevo has the
  sending address verified; that only reads.
- Expected evidence: seed summary with `dryRun: true`, both own
  inboxes (support@scopeiron.ca, hello@scopeiron.ca) as would-send
  results, empty blockers list (outreach enabled, Brevo configured,
  mailing address configured, template ready, unsubscribe
  configured), and no send-log row written for a real send.
- Stop criteria: any blocker named in the summary; any recipient
  other than the two own inboxes; template missing mailing address
  or unsubscribe placeholders.
- Rollback: none needed — a dry run sends nothing and writes no send
  record; fix the named blocker and re-run the dry seed.

### (f) Real own-inbox seed, with inbox and unsubscribe checks

- Precondition: (e) clean on the deployed scrub build; (b) cleanup
  done, so the seed row lands in a scrubbed log; Kyle's 2026-12-20
  seed approval still standing. A seed that succeeded before the
  scrub deploy does not satisfy this gate, even if a 30-day seed
  window still reads ready — the fresh post-scrub seed is the gate,
  and the old seed row is never deleted to force it.
- Command/route shape: `POST /api/cron/outreach` with cron auth and
  body `{ seed: true, dryRun: false }`, triggered via Kyle's n8n
  credential. Recipients are fixed in code to support@scopeiron.ca
  and hello@scopeiron.ca only; no address is accepted from the
  caller, and no prospect address is ever used as seed proof.
- Expected evidence: seed summary `sent` for both inboxes; messages
  found in the inbox, not spam, at both addresses; sender
  identification and mailing address present; unsubscribe link
  present and working end-to-end (one-click header and link);
  after unsubscribing one seed inbox, a re-seed reports that inbox
  as opted out and sends it nothing (suppression honoured), then the
  suppression state is restored only by an explicit, recorded
  operator action so the gate can be re-proven; send-log `detail`
  in canonical scrubbed form with no address, body, or token;
  summary JSON and server log line equally clean. Screenshots
  redacted before sharing.
- Stop criteria: either message in spam or missing; unsubscribe
  broken or suppression not honoured on re-seed; any raw provider
  body, thrown message, address, or token in `detail`, summary, or
  logs (return to (a)/(b)); seed attempted before the scrub deploy.
- Rollback: sending was never enabled, so rollback is procedural:
  keep `sending_enabled=false`, fix the failure, and re-run from
  (e). Seed rows stay as send records; they are not deleted.

### (g) Proof/test-data wipe and dashboard-zero

- Precondition: final signed-in production proof captured for the
  modules under test; (f) seed evidence recorded (the wipe must not
  erase the seed proof or any outreach send-log/consent record).
- Command/route shape: scoped, backed-up cleanup of Muse proof/test
  data in Kyle's Scope Iron company per the standing wipe plan,
  then signed-in dashboard check.
- Expected evidence: dashboard at zero for test clients/projects and
  proof records; outreach send log and consent records intact;
  seed-ready state still readable from the intact log.
- Stop criteria: wipe would touch send-log, consent, or suppression
  records; backup of the pre-wipe state unconfirmed; signed-in
  proof not yet captured.
- Rollback: restore wiped proof data from the pre-wipe backup only
  if Kyle asks; otherwise the wipe is intended to be final.

### (h) Dry batch, sent 0

- Precondition: (f) fresh post-scrub seed inside its 30-day window;
  (g) complete; lead queue contains only documented-consent leads
  (no scraped or purchased lists — a queue that cannot show consent
  basis and source per lead fails here, before any flip).
- Command/route shape: `POST /api/cron/outreach` with cron auth and
  body `{ dryRun: true }`. A dry run reads the queue and opt-out
  lists but never writes and never calls Brevo.
- Expected evidence: summary with `dryRun: true`, `sent: 0`,
  `seedReady: true`, `sendingEnabled: false`, would-send counts by
  sequence step matching the documented-consent queue, suppressed
  and domain-skipped counts explained, scoreboard counts-only and
  consistent.
- Stop criteria: `sent` anything but 0; seed not ready; any
  would-send lead without documented consent; suppression counts
  that do not reconcile.
- Rollback: none needed — nothing sent, nothing written; fix the
  queue or consent records and re-run the dry batch.

### (i) Kyle's explicit flip decision

- Precondition: evidence for (a)–(h) in hand, in order, with
  signed-in production proof; first batch scoped as a small
  Saskatchewan/Alberta electrical batch with documented consent,
  sender identification, mailing address, working unsubscribe, and
  suppression honoured.
- Command/route shape: only on Kyle's explicit say-so naming the
  flip and the batch scope, set `sending_enabled=true` in
  `outreach_settings`, then trigger one real batch
  (`{ dryRun: false }`) via the n8n credential. No agent flips this
  on inference, standing approval, or checklist completion — the
  flip decision is Kyle's alone.
- Expected evidence: recorded decision (date, scope, cap), first
  batch summary with sent/refused/uncertain counts, scrubbed
  `detail` values only, scoreboard movement, and inbox monitoring
  for replies, bounces, and complaints before any second batch.
- Stop criteria: Kyle has not explicitly said flip; batch scope
  larger or less consented than approved; any complaint, spam
  placement signal, or suppression failure in the first batch.
- Rollback: set `sending_enabled=false` immediately — the kill
  switch is re-checked during a batch, so flipping it off stops
  further sends; then return to the step whose evidence failed.

## What this checklist does not do

It does not merge PR #101, PR #109, PR #112, or PR #155; does not
push the local-only CB or CL packs; does not apply migration
`20261220120000`; does not run the historical cleanup, the seed, or
any batch; does not flip `sending_enabled`; and does not move any
checklist, including Kyle's own complete-build checklist, which this
lane never touches. Until steps (a)–(i) produce their evidence in
order, the honest status is: scrub specified, seed approved but not
run, sending off, nothing sent.

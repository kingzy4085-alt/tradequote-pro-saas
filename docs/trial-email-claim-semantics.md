# Trial-email claim semantics: thrown sends are uncertain

Lane BE decision pack. Docs + guard test only. This lane does not edit
`app/api/cron/trial-emails/route.ts`, `lib/email.ts`, `lib/cron.ts`, or any
file owned by PR #109 / PR #129, applies no migration, and sends no email.
The runtime behaviour below is a specification for the merge-time owners of
#109 and #129 to implement and pin with runtime tests; it is not claimed as
implemented or proven in production by this document.

## Why this decision exists

Base: `release/v1` at `acb856d`. Production was still on an older build
when this was written (Vercel Hobby deployment rate limit); nothing here is
live proof.

- PR #109 (head `39a528a`, lane/allday-transactional-email) made
  `sendEmail` fail-closed and classified. `SendResult` failure kinds are
  exactly `config`, `recipient`, `transient`, and `uncertain`, with an
  `uncertain` boolean that is true only for kind `uncertain`.
  `claimReleasable(result)` returns true only when the send definitely did
  not go and a later retry could work: `!result.uncertain &&
  result.kind !== 'recipient'`. Its stated rule: a timeout where Brevo may
  already have queued the mail must not release the claim, because
  "retrying a request Brevo may already have accepted is how a client gets
  the same email twice" and uncertain means "Do NOT resend blindly."
- PR #129 (head `b7a151d`, lane/allday-cron-reliability) wrapped the
  trial-email send in try/catch so one throwing send cannot crash the
  batch, and stated "thrown send releases claim". On its base, `sendEmail`
  returned only `{ ok: true } | { ok: false; error: string }`, so the
  catch result had no kind at all.
- Lane AW's rehearsed integration of #103-#139 hit the seam: the #129
  catch result does not satisfy #109's `claimReleasable(result:
  SendResult)`. The rehearsal tree (fix at `73f5c4c`, rehearsal-only, not
  merged) typed the catch result as kind `transient`, `uncertain: false`,
  which makes a thrown send claim-releasable and retryable.

That rehearsal typing is the thing being decided here, and this pack
recommends against it. A typecheck can be satisfied by either typing; only
the semantics differ, and the `transient` typing silently reverses #109's
no-double-send design for exactly the failure mode where the outcome is
least known.

## How the claim works today (both PRs agree)

The trial cron claims a step before sending: it upserts a `trial_emails`
row keyed on `(company_id, step)` with `ignoreDuplicates`, and only the
run that inserted the row sends. Losing that race means another run owns
the step. Deleting the row ("releasing the claim") is what makes a later
run eligible to send the same step again. There is one Vercel cron,
`GET /api/cron/daily` at 15:00 UTC (#129 inventory), with trial emails
inside the daily run, and `dueStep` sends at most one step per company, so
a released claim is retried on a later daily run if the step is still due
— never in an immediate loop, and `sendEmail` itself has no internal
retries (#109). The claim row is also the only durable "this step is done"
marker: a kept claim and a successful send look the same in the table
today. That limitation drives the operator-visibility section below.

## Recommendation

**A thrown or otherwise unknown send outcome is `uncertain`: keep the
claim, do not release it, and never auto-resend it. Release a claim only
on a provably pre-accept failure** — a classified result where nothing was
sent (`config`, `transient`), or a preparation failure that provably
happened before any send request was made.

Rationale, in order of weight:

1. A throw carries no stage information. `sendEmail` in #109 already
   catches fetch failures itself and returns `uncertain`, validates
   locally and returns `config`/`recipient`, and maps Brevo statuses to
   kinds. So a throw escaping `sendEmail` is by definition outside the
   classified contract: a bug, a future refactor, or a runtime failure at
   an unknown point — possibly after Brevo accepted the message and
   before the result was recorded. Classifying that as `transient`
   asserts "nothing was sent" with no evidence.
2. The costs are asymmetric. A double trial email (worst case, a repeated
   "trial ends tomorrow") reads as spam from a product asking for $299
   CAD/month, invites complaints and unsubscribes, and undermines the
   CASL-clean posture the rest of the email work is building. A lost
   trial step costs one onboarding nudge: the next due step still goes,
   the app itself still shows trial state, and nothing the owner paid for
   or signed depends on that one email. When in doubt, lose the nudge,
   not the trust.
3. It is the only choice consistent with the rest of #109. Timeout,
   dropped connection, and Brevo 5xx are already `uncertain` and keep the
   claim. A thrown send is at least as unknown as a timeout; treating it
   as safer than a timeout is incoherent.
4. Retry timing makes release less valuable than it looks. The next
   attempt is the next daily run, by which time a time-sensitive step
   (the ending notice, keyed to the final 24h in #129) may no longer be
   due at all. Releasing an uncertain claim mostly buys a chance to
   double-send a step whose moment may already have passed.

## Decision matrix

"Release" = delete the `trial_emails` claim row so a later run may retry
the step. "Keep" = leave the row; the step will not be sent again by any
automatic path.

| Failure mode | How it is known | Claim | Retry | Double-send risk if released | Lost-email risk if kept |
|---|---|---|---|---|---|
| Accepted: `ok: true` (Brevo messageId when returned) | Classified result | Keep (it is the sent marker) | Never for this step | Certain duplicate | None |
| Rejected before accept: kind `config` (missing/invalid key, sender, reply-to, unsubscribe URL; Brevo 401/403) | Classified result, nothing sent | Release | Next daily run after config is fixed, if step still due | None: provably not sent | Step waits for config fix; correct, since every send would fail the same way |
| Rejected before accept: kind `transient` (Brevo 429 rate limit) | Classified result, nothing sent | Release | Next daily run, if step still due | None: provably not sent | One day's delay on that step |
| Rejected before accept: kind `recipient` (invalid address, empty subject/body; other Brevo 4xx refusal) | Classified result, refused outright | Keep (`claimReleasable` already returns false) | Never automatically; retrying the same send fails the same way | None, but release only creates a daily failing retry | Step is lost for that address until the underlying data is fixed by a human |
| Thrown before send: preparation failure provably before any send request (rendering the email, building the unsubscribe URL) | Separate preparation phase, before `sendEmail` is called | Release | Next daily run, if step still due | None: no request was made | Avoidable loss if kept; also must not crash the rest of the batch |
| Thrown from `sendEmail`, stage unknown (thrown-after-possible-accept cannot be ruled out) | Catch around the send call only | **Keep. Classify as kind `uncertain`, `uncertain: true`** | Never automatically; manual release only after proof Brevo did not accept (see operator procedure) | Real: Brevo may already have queued it; release risks the same step arriving twice | One trial step may be lost. Accepted trade-off, per rationale |
| Timeout, dropped connection, or Brevo 5xx | Classified result, kind `uncertain` (#109) | Keep | Never automatically; manual release only after proof of non-acceptance | Real: may already be queued | One trial step may be lost. Same trade-off |
| Process crash/kill after claim, before or during send | No result at all; claim row remains | Keep (indistinguishable from sent or uncertain) | Never automatically | Real if it crashed after accept; unknowable from the row alone | Step may be lost if it crashed before send. Age of the claim does not prove which happened |
| Claim insert error (database error, not a lost race) | `claimError` from the upsert (#129 counts it failed) | No claim exists to release | Next daily run | None: nothing was sent | One day's delay; run must report failed, not clean |
| Duplicate cron run / lost claim race | Upsert inserted nothing | Keep (the other run owns it) | Never; count as already-sent, not failed | Release by the loser would break the winner's protection | None |
| Claim release itself fails (delete error after a releasable result) | Delete error (#129 logs "will not be retried") | Keep, by necessity | Never automatically; surface in log/summary | None | Step lost despite a provably-safe retry. Log must say so plainly |
| Dry-run / preview (if a trial preview is ever added) | Explicit preview mode | No claim written, nothing sent | Not applicable | A preview that claims or sends burns the real step | None if read-only |

Two rows deserve emphasis:

- **Double-send warning:** releasing a claim after an uncertain or thrown
  send is the one action in this table that can put the same trial email
  in an owner's inbox twice. Every other release is provably pre-accept.
  Any future change that widens release beyond provably pre-accept
  failures must argue against this document explicitly, in its PR body.
- The `recipient` row is "keep" for a different reason than `uncertain`:
  not double-send risk, but futility. Do not merge the two reasons in
  code comments or logs; an operator fixing an address needs to know the
  claim is kept because the address was refused, not because delivery is
  unknown.

## Exact merge-time code change spec (for #109 / #129 owners)

In `app/api/cron/trial-emails/route.ts`, when #109 and #129 are merged
together, the combined send block must behave as follows. This is a spec,
not code from this lane; the owners adapt it to the merged file's shape.

1. Type the result as #109's `SendResult` and classify a throw as
   uncertain:

   ```ts
   let result: SendResult;
   try {
     result = await sendEmail(config, { to, ...email, unsubscribeUrl: unsub });
   } catch {
     result = { ok: false, error: 'send threw; outcome unknown', kind: 'uncertain', uncertain: true };
   }
   ```

   Explicitly not `kind: 'transient', uncertain: false`. The rehearsal
   fix at `73f5c4c` must be changed to the above at real merge; it is
   rehearsal-only and must not be carried into `release/v1` as-is. The
   thrown error's message must not be copied into `result.error` if that
   string is ever logged: provider/runtime error text can echo the
   recipient address (#129's log-PII finding).
2. Release only through `claimReleasable(result)` from #109. No separate
   unconditional delete on failure (the #129-on-base behaviour), and no
   delete in the catch block. With the typing above, `claimReleasable`
   returns false for thrown/uncertain and recipient, true for config and
   transient, which is exactly the matrix.
3. Separate preparation from sending. Preferred: render the email and
   build the unsubscribe URL before claiming the step, so a preparation
   throw happens before any claim exists and cannot strand one (two runs
   rendering the same step is harmless; only the claim winner sends).
   If the merged shape keeps preparation after the claim, wrap
   preparation in its own try/catch that releases the claim, counts the
   company failed, and continues the batch. Either way, a preparation
   failure must never be classified `uncertain` (it is provably
   pre-send) and must never crash the remaining companies.
4. Keep #129's cron honesty: a thrown/uncertain send counts as failed
   (so the run verdict is not clean), never as sent and never as
   already-sent. Add an additive `uncertain` count to the summary so the
   number of kept-but-unknown claims is visible in the run response
   without reading logs.
5. Logging: one line per failed step carrying step id, company id, kind,
   `uncertain`, whether the claim was kept or released, and provider
   status only where a status exists (e.g. `Brevo 429`). Never log the
   recipient address, the raw provider error body/message, the
   unsubscribe URL or token, or any API key/secret. #129's status-only
   logging wins over #109's `result.error` log line in the merge.
6. If the release delete fails, keep #129's plain log ("could not be
   released; it will not be retried") and count it failed. Do not retry
   the delete in a loop and do not treat the step as sent.
7. `lib/email.ts` keeps #109's never-throws-for-classified-failures
   contract: fetch throw/timeout returns `uncertain`, local validation
   returns `config`/`recipient`, 429 returns `transient`, 5xx returns
   `uncertain`, other 4xx returns `recipient`, no internal retries. The
   route catch is belt-and-braces for contract violations, not a second
   classification path. If `sendEmail` ever gains a provably pre-accept
   throw (for example a typed validation exception raised before the
   fetch), it must be a distinguishable type the route can classify as
   releasable on purpose — a bare `Error` stays uncertain.

## Runtime tests to pin at merge time

These are owed by the merge-time owners, with a fake transport / stubbed
fetch and a fake claim store. No real email in any of them. This lane's
guard test pins this document only; it does not substitute for these.

1. Fake transport throws before accept (simulated pre-request failure
   escaping `sendEmail`): route classifies `uncertain`, claim row still
   exists afterwards, summary counts failed and uncertain, a second run
   does not send the step.
2. Fake transport throws after accept (fake records an accepted message,
   then throws): same assertions as (1), plus total accepted messages for
   the step across both runs is exactly one. This is the double-send
   regression test; it must fail against the rehearsal `transient`
   typing.
3. Timeout: fetch stub rejects with a timeout/abort error. `sendEmail`
   returns kind `uncertain`; claim kept; second run sends nothing.
4. Brevo 5xx and dropped connection: kind `uncertain`; claim kept.
5. Brevo 429: kind `transient`; claim released; next run retries the step
   once and, on success, sends exactly one email total.
6. Config failure (missing key / Brevo 401): kind `config`; claim
   released; after config is fixed the next run sends the step once.
7. Recipient refusal (invalid address / Brevo 4xx): kind `recipient`;
   claim kept; next run does not retry and does not count it sent.
8. Success: claim kept as the sent marker; duplicate cron run immediately
   after counts already-sent and sends nothing.
9. Duplicate/concurrent cron runs racing the same step: exactly one send
   total; the loser counts already-sent, not failed, and does not delete
   the winner's claim.
10. Preparation throw (render/unsubscribe failure): no send attempted,
    no claim left behind, company counted failed, later companies in the
    batch still processed.
11. Claim insert database error: counted failed (run verdict not clean),
    nothing sent, next run can claim and send.
12. Release delete failure after a transient result: counted failed, log
    states it will not be retried, no exception escapes the route.
13. Log hygiene across the above: captured logs contain step/company/
    kind/claim outcome and contain no recipient address, no unsubscribe
    token, and no provider error body.

## Operator visibility and manual release

Today a kept uncertain claim is indistinguishable in `trial_emails` from
a successful send: the row is the sent marker and carries no outcome,
attempt time, or provider message id that this lane can rely on. So
visibility comes from the run summary and logs, not from querying stuck
claims:

- The cron summary's `uncertain` count (merge spec item 4) plus #129's
  partial-failure verdict means an uncertain step makes the daily run
  report failed with the count in the body. That is the surfacing
  mechanism until schema exists.
- The per-step log line (merge spec item 5) names the company and step,
  which is enough to investigate without logging the recipient.
- Follow-up schema work (not this lane, no migration here): an outcome/
  status column, attempt timestamp, and provider message id on the claim
  would make uncertain claims queryable and distinguishable from sent.
  Until then, do not pretend a query over `trial_emails` can list stuck
  claims; it cannot.

Manual release procedure, for a human operator only:

1. Identify the company and step from the cron summary/log line and the
   approximate send time from the run.
2. Check Brevo's own dashboard/logs for that time window to determine
   whether a message to that owner for that step was accepted. Do this
   in Brevo's tooling; do not add recipient addresses to app logs to make
   this easier.
3. If Brevo shows acceptance: do nothing. The kept claim is correct and
   the step is done.
4. If Brevo provably shows no acceptance (no message in the window, and
   the window/account checked is certainly the right one): delete exactly
   that one claim row, scoped by company and step, and record the
   decision (company, step, evidence, date) wherever operator actions
   are recorded. The next daily run will retry the step if it is still
   due; if the trial has moved past the step, accept the lost step
   rather than forcing an out-of-sequence email.
5. If acceptance can neither be shown nor ruled out: keep the claim.
   Uncertainty resolves to keeping, every time.
6. Never bulk-delete claims by age, never release uncertain claims as a
   batch cleanup, and never auto-resend an uncertain step from a script,
   cron, or reaper. Manual, one row, with evidence, or not at all.

Public support contact for owners who report a missing or duplicate
trial email is support@scopeiron.ca (async). No personal address or phone
number belongs in this flow, in logs, or in any operator note template.

## Interaction with neighbouring work

- Digest claim expiry (Lane BA, migration `160000` in flight at the time
  of writing; no BA PR was open when this pack was written, so this is
  stated generically): digest claims are per-day, so an expiry/reaper
  that frees yesterday's digest claim is natural. Trial step claims are
  once-ever per step. A generic claim-expiry mechanism must not expire
  `trial_emails` claims by age: age does not distinguish crash-before-
  send from crash-after-accept, so expiring an old trial claim is
  releasing an uncertain claim with extra steps. If BA's migration adds
  outcome/state columns that trial claims can also use, expiry may only
  ever apply to rows whose recorded outcome is provably not sent.
- Cron dry-run (#136, head `a4ae644`, digest/status preview): #136 proved
  the pattern that a fake-transport "preview" still burns claims, because
  jobs claim before sending. Trial emails have no dry-run surface in
  #109/#129, and this pack does not add one. If one is added later, it
  must be read-only counts with zero claim writes and zero sends, in the
  #136 style — never a stubbed send against real claims.
- Outreach sending is a separate partition with its own claim/suppression
  design. Nothing here authorizes, enables, or changes outreach, and
  trial-email claim rules must not be copied onto outreach (or vice
  versa) without its own decision.
- Supabase auth email (confirmation/reset, including `auth.resend()`
  through Brevo SMTP) is untouched by #109, #129, and this pack.

## What this pack does not claim

- Not implemented: the merged #109+#129 route does not exist yet, and the
  rehearsal tree's `transient` typing contradicts this recommendation
  until the merge-time owners change it per the spec above.
- Not proven in production: no deploy, no signed-in proof, no own-inbox
  send. Proof owed after merge + deploy remains whatever #109 and #129
  already list (own-inbox trial step, Brevo dashboard sender/SPF/DKIM,
  daily run body, same-day rerun idempotency), plus one operator check
  that an induced uncertain outcome in a test company keeps its claim —
  induced only against a test company/own inbox, never a real owner.
- No checklist moves on the basis of this document. Checklists move only
  on signed-in production proof.

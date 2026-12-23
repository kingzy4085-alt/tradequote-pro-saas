# Proof batches part 5 — Batch M compiled (#133 listings, #134 closure, #136 digest dry-run) + Batch N intake

Compiled 2026-12-20 (Lane AZ, docs only) from PR bodies + checkpoint comments.
Base `release/v1` @ `acb856d`. Production live is still `6d8587f` (Vercel Hobby
deployment rate limit) — **nothing in this file is production-proven yet.**
This is a runbook, not proof. No row here checks anything off: the
verification / maximum-potential checklists move only on signed-in production
proof, and Kyle's own complete-build checklist is not touched by this lane.

## Fences (apply to every row)

- Do not merge from this lane; do not weaken branch protection; $0 spend.
- No DB apply, no Stripe change, no email/send, no secrets in evidence.
- No personal email or personal phone anywhere — public contact is
  `support@scopeiron.ca` only.
- Proof runs signed-in on production (scopeiron.ca) on the merged, deployed
  tip only. Preview deployments are a pre-merge check, never final proof.
  Record the deployed SHA in the evidence pack before starting; if the
  deployed SHA is not the merged tip, stop — rows run against the wrong build
  prove nothing.
- Every row: route/action, expected result, screenshot/evidence, and
  wipe-or-cleanup. A row without filed evidence is not done.
- One final proof-data wipe + dashboard-zero verification after ALL batches
  (parts 1–5) and before any outreach/sending to people. See "Final wipe".

## Sources compiled

| PR | Lane / branch | Head | What it is | Evidence cited at compile |
| --- | --- | --- | --- | --- |
| #133 | AQ `lane/allday-launch-listings` | `24b5687` | Launch listings / directory copy truth refresh (docs only, 3 files: `LAUNCH_LISTINGS.md`, `docs/directory-listings.md`, `tests/directory-copy.test.ts`) | `tests/directory-copy.test.ts` 10/10; nothing submitted/posted |
| #134 | AK `lane/allday-company-closure` | `1f9d04a` | Company closure completeness (9 files: closure lib/route/Close panel, job-photo sniff + 600s links, `docs/company-closure.md`, tests) | `tests/company-closure.test.ts` 57/57, `tests/record-wording.test.ts` 12/12, typecheck clean, no build |
| #136 | AP `lane/allday-digest-dryrun` | `a4ae644` | Digest/status cron dry-run preview + operator gate (4 files: digest route, status route, `docs/digest-status.md`, tests) | `tests/digest-status-cron.test.ts` 11 passed, `tests/automation.test.ts` 196 passed, typecheck clean, nothing sent, no production call |

PRs after #135 at compile time: **#136 only** (checked the open-PR list at
compile; highest PR was #136). #136 is compiled below as Batch M-C, not left
as intake. Lanes with no PR yet (testdb / stripe / apifix / rehearsal /
revokes / social / storage-orphan) stay in the Batch N intake template.

Overlap flag carried into proof: #136's body says "no Lane V PR open yet",
but #129 (Lane V cron reliability, part 4 Batch K-A) is open and both touch
the digest/status route files. Merge order must keep both changes; after
whichever lands second is rebased, re-run Batch K-A rows (part 4) **and**
Batch M-C rows below against the final merged tip — proof against either
branch alone does not cover the combination. Same caution for #134's
job-photo byte-sniff vs the attachments lane #121 file-head check (part 3
Batch I): reconcile at merge, then prove the merged behaviour.

## Sequencing vs parts 1–4

1. Parts 1–4 batches (A–L) run first, in their own stated order (incl.
   part 4: L-C Supabase dashboard checklist before Batch I auth sign-off;
   K-A timed around the scheduled 15:00 UTC daily; K-C digest single-owner
   decision before anyone enables n8n template 03).
2. Batch M-C (#136) runs with/just after Batch K-A/K-B, because it changes
   the same digest/status surfaces: previews first (M-C2–M-C4), then observe
   the next scheduled daily (M-C5, M-C7). Never fire a manual bare GET on
   digest/status to "test" — bare GET is live and sends real email.
3. Batch M-B (#134 closure) runs **last among the destructive rows**, on a
   dedicated throwaway test company created for closure proof only. It must
   not consume the shared proof company/data that earlier batches still
   need, and it must never run on Kyle's real company.
4. Batch M-A (#133 listings) is copy verification only and can run any time
   after merge; actual directory submission is a separate, later step gated
   on Kyle's exact approval per directory (M-A9) — it is not part of proof
   sign-off and must not happen during the proof pass.
5. Batch N rows are intake-only until their PRs exist and rows are filled
   from those PR bodies. Unfilled intake blocks sign-off for that lane only,
   not for Batches M-A/M-B/M-C.
6. Final wipe + dashboard-zero (below) closes the whole programme, parts
   1–5 together, before any outreach.

---

## Batch M-A — Launch listings copy truth (#133, head `24b5687`)

Scope: verify the rewritten `LAUNCH_LISTINGS.md` truth table and the
paste-ready COPY blocks in `docs/directory-listings.md` against live truth.
Nothing is submitted, posted, or account-created in this batch.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| M-A1 | Live landing/pricing page vs `LAUNCH_LISTINGS.md` truth table + every COPY block | Side-by-side compare price/trial wording | Every block says $299 CAD/month, whole crew, 7-day trial, no credit card; **no tax qualifier anywhere** (never "plus tax" — Kyle is not GST/PST registered); no placeholder/undeployed price, no fill-in pricing | Screenshot of live pricing + each copy block's pricing line, dated | None (read-only) |
| M-A2 | COPY blocks (G2/Capterra, AlternativeTo/SaaSHub, SK/AB association) | Check trades + geography in each block | Four trades only — electrical, plumbing, HVAC, general carpenter; SK/AB first, Canada-wide; no electrical-only positioning, no extra trades | Screenshot per copy block with trades/geography visible | None |
| M-A3 | COPY blocks + `LAUNCH_LISTINGS.md` contact lines | Check contact/channel wording | `support@scopeiron.ca` is the only contact; no personal email, no phone number, no call/demo CTA; faceless/async/self-serve framing only | Screenshot per block's contact line; grep evidence for phone/personal-email absence | None |
| M-A4 | All listing copy | Banned-claims sweep | No guaranteed/superiority/social-proof claims, no testimonial quotes, no stale fourteen-day trial, no invented customer counts | Guard-test output (M-A10) + manual read note per block | None |
| M-A5 | `docs/directory-listings.md` taglines / short descriptions | Count characters per block against the stated per-directory limits | Every tagline/short description within its limit as pasted (no truncation surprises at submission) | Character-count evidence per block (test output or counted paste) | None |
| M-A6 | Pricing/reference lines in copy | Check reference-pricing dating | Any reference pricing is dated; no invented live prices | Screenshot of dated reference lines | None |
| M-A7 | Kyle-decision placeholders | Confirm each owed decision is either recorded from Kyle or still an explicit placeholder: founding year, exact seat terms behind "whole crew", vendor/legal name, listed location granularity (city vs province), final category per directory | No invented founding year, seat count, or "unlimited" claim; unresolved items stay visibly marked Kyle-confirm and block submission of any block that needs them | Recorded decision note per item (who/when) or placeholder screenshot | None; placeholders remain until Kyle decides |
| M-A8 | `LAUNCH_LISTINGS.md` directory priority | Verify priority order and deprioritized list | G2/Capterra front door, then AlternativeTo/SaaSHub, then SK/AB associations; Google Business Profile / Product Hunt / app stores deprioritized and **not** submitted during proof | Screenshot of priority section | None |
| M-A9 | Submission gate (per directory, future step) | Before any submission: Kyle gives exact approval naming the directory and the final copy; only then submit that one listing | Nothing submitted without that exact approval; approval + final-copy draft screenshot filed **before** submitting; post-submission confirmation screenshot filed after | Approval record + draft preview screenshot per listing; submission confirmation if/when approved | If a directory account is created under approval, record it in the evidence pack (credentials in Secure Vault only, never in docs); no test accounts otherwise |
| M-A10 | CI on merged tip | Run `tests/directory-copy.test.ts` on the merged tip | 10/10 pass on the merged tip (not just the PR branch) | CI/test output filed | None |

Sign-off note: M-A1–M-A8/M-A10 can be production/doc-proven in the proof
pass. M-A9 is a standing gate, not a proof row to "complete" — listings
publish only on Kyle's exact approval, directory by directory.

---

## Batch M-B — Company closure completeness (#134, head `1f9d04a`)

**Hard rule: throwaway test company only. Never run closure on Kyle's real
company, and never on the shared proof company until every earlier batch is
finished with it.** No production closure/deletion was executed by the lane;
proof below is the first real run.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| M-B1 | Signed-in production, new throwaway test company | Seed it for closure: signed daily log with job photo, a record attachment (drawings/documents/site-vault type), company logo, proposal with public share link, a team member + pending invitation, and a **test-mode** subscription | All seeded items visible/openable before closure; share link opens logged-out | Screenshots of seeded records, attachment, logo, share link, team list | This company is disposable by design; it is consumed by M-B4 |
| M-B2 | Settings → account → Close panel (`owner-tools.tsx`) | Read the panel copy; try to proceed without the export-acknowledgment checkbox | Copy states: no grace period, export excludes photos/files/logo, what data is kept (unsubscribe suppression, anonymous counts), no refund; closure cannot proceed until the acknowledgment is checked | Screenshot of panel copy + blocked state | None yet |
| M-B3 | Close panel / `POST /api/account/close` | Attempt closure as a non-owner, and as owner with a wrong company name | Both blocked (owner-only + exact-name confirm enforced at route and DB); company untouched | Screenshots of both refusals | None |
| M-B4 | Close panel, owner, exact name, acknowledgment checked | Close the seeded test company | Billing cancelled first (test-mode subscription shows cancelled, idempotency keys used); records, proposal share link, team access and invitations gone; **`attachments` bucket emptied** as well as `job-photos`/`company-logos` (except the signed photo, M-B5); response reports left files by bucket (`files_left_by_bucket`); left paths present in the support log line | Before/after screenshots: dashboard, dead share link, cancelled test subscription, done screen with left-count by bucket, log line (no secrets/personal contact in evidence) | Company is closed; any left files go to the service-key sweep list (M-B13) and are verified gone or explicitly retained-with-reason before outreach |
| M-B5 | Signed/locked job photo from M-B1 | Check what remains and what the done copy claims | Signed photo remains and is reported left honestly; copy does **not** claim "nobody can open any more" — a pre-closure signed link is a bearer link until expiry (600s, M-B11); verify the old link dies at expiry | Screenshot of left-files report + expired-link failure | Signed photo/file removed via the final scoped wipe/sweep, not UI delete (signed/locked records resist UI delete) |
| M-B6 | Second throwaway company, lapsed (no active subscription) | Close it with files present | Closure succeeds for a lapsed company; files that stay are **reported left**, never silently kept | Screenshot of done screen + left report | Same sweep handling as M-B4 |
| M-B7 | Billing fail-closed gates (`needsStripeToClose` / `mayBillWithoutStripeIds`) | Stage (test company only): (a) billing row `canceled` with a Stripe customer but Stripe not connected; (b) `active` row with no Stripe ids. Attempt closure each time | Both stop with a 409 fail-closed refusal; nothing closed, nothing cancelled, retry path explained | Screenshots of both 409 messages | Restore test billing state / discard staging companies; if either state cannot be staged safely in production, mark the row **test-proven only** (57/57 suite) and say so in sign-off — do not force it |
| M-B8 | Incomplete file listing | Simulate/observe a listing failure (folder error/timeout) during the pre-close file check on a test company | Closure **stops** before anything is removed; message makes progress on retry possible; company still open and retryable; no orphaned uncounted files | Screenshot of stop message + company still accessible | Retry to completion or discard test company via final wipe |
| M-B9 | Partial-failure honesty | Review/trigger where safely possible: partial Stripe cancellation, files-removed-then-DB-failure, lost network response | Messages disclose what already happened (incl. already-cancelled ids); network-error copy never claims "nothing is closed until this page says so" | Screenshots of each message shown; rows that cannot be triggered safely in production are marked test-proven only with the covering test named | Any half-closed test company is finished or swept before sign-off; never leave one ambiguous |
| M-B10 | Job-photo upload (daily-log editor, record editor) | Upload: (a) a non-image renamed `.jpg`; (b) real JPEG/PNG/WEBP/HEIC; (c) a file over 10 MB | (a) rejected by first-byte sniff; (b) accepted with type/extension taken from the bytes, not the file name; (c) stopped by the 10 MB pre-check with honest copy | Screenshots of rejection, accepted photos, size refusal | Test photos belong to the throwaway company / final wipe |
| M-B11 | Signed job-photo links (daily-log editor, record editor, print view) | Open a fresh signed link at each of the three call sites; re-open after 600s | Links live 600s (`JOB_PHOTO_LINK_SECONDS`), not 3600s; expired link fails at all three sites | Timestamped screenshots: link works, then expired failure | None (links self-expire) |
| M-B12 | Retained-data disclosure (`docs/company-closure.md` vs privacy policy vs Close panel copy) | Cross-check kept data: unsubscribe suppression (CASL), outreach send log, `growth_events`, Stripe records, backups | Panel/docs/privacy policy agree; `growth_events` retention (company_id, sometimes email in `data`) explicitly checked against the privacy policy — flagged in #134 as owed, so this row is not signable until that check is recorded | Screenshot/note of the three-way comparison + growth_events verdict | None |
| M-B13 | Attachments orphan blind spot (known gap from #134) | Confirm the gap is tracked, not papered over: an attachment whose parent record was deleted and which has no `record_attachments` row is invisible/undeletable to the owner at closure | Gap recorded as owed (storage-policy change or service-role sweep; same sweep deletes left-behind protected files); closure is **not** signed off as "complete deletion" while this is open | Link to the tracking item / sweep list from M-B4–M-B6 | Sweep executed and verified before any outreach; orphan files from proof companies included |
| M-B14 | Sequencing vs final wipe | Confirm closure proof companies, left files, and signed-record traps are all on the final-wipe inventory | Signed/locked proof records are wiped via the scoped, backed-up cleanup (UI delete alone won't clear them), then dashboard-zero verified | Wipe inventory screenshot/list | See "Final wipe" — one wipe for parts 1–5, after this batch |

Test-proven already (from #134, stubbed Stripe/storage, no live calls):
`tests/company-closure.test.ts` 57/57 incl. PGlite DB closure suite
(every `company_id` table, 50+, asserted zero after `close_company`),
`tests/record-wording.test.ts` 12/12, typecheck clean. Rows M-B7–M-B9 may
legitimately end test-proven-only; the sign-off table must say which.

---

## Batch M-C — Digest/status cron dry-run + operator gate (#136, head `a4ae644`)

Compiled because #136 opened after part 4 (#135). Runs with part 4 Batch
K-A/K-B/K-C. **Bare GET on digest/status is live and sends real email** —
proof uses previews and observes the scheduled daily; it never fires a
manual live run to test.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| M-C1 | `GET/POST /api/cron/digest`, `GET/POST /api/cron/status` | Call each with missing/wrong cron credential, including preview variants | 401 fail-closed on every variant, preview included; nothing sent, nothing written | Response captures (status + body, credential redacted) | None |
| M-C2 | `POST /api/cron/digest` (default) and `GET /api/cron/digest?dryRun=1` | Authenticated preview in production | `dryRun:true`, `sent:0`, `claimsWritten:0`; counts only (eligible members, companies/open alerts, pending immediate, already-claimed-today by company-local date, opted-out, `wouldEmailUpperBound`, health/`wouldEmailOperator`); **no recipient addresses in the response**; counts match the dashboard | Response capture + dashboard screenshot with matching counts | None — preview writes nothing; verify no new `digest_sends`/alert rows appeared |
| M-C3 | `POST /api/cron/digest` with disagreeing dry-run flags | Send contradictory dry-run values | Preview wins; sends only on exact `dryRun:false` everywhere; `sent:0` | Response capture | None |
| M-C4 | `GET /api/cron/status?dryRun=1` / `POST /api/cron/status` (default preview) | Authenticated look-only preview, healthy and (if observable) unhealthy | 200/503 preserved, `wouldEmailOperator` reported, nothing written — no operator email, no operator-alert row | Response captures + before/after alert-row check | None |
| M-C5 | Scheduled daily (vercel.json `0 15` UTC = 09:00 America/Regina) | Observe the next scheduled run after deploy; do **not** trigger a manual bare GET | Daily still sends; live response labels `dryRun:false` with immediate summary; `ok:true, failed:[]` or honest partial failure per part 4 K-A | Run log/response capture + received digest evidence | Real digest mail from the scheduled run is expected behaviour, not proof data; no extra manual run |
| M-C6 | Operator gate (status live path) | Verify configured-operator behaviour from response labelling: source named (`OPERATOR_EMAIL` else `EMAIL_REPLY_TO`), address never returned | Live operator email only to a configured, well-formed address; malformed/unset = report-only; nothing hardcoded/personal | Response capture showing source label only | Malformed/unset cases are test-proven (11-test suite) unless safely stageable; do not break production env to prove them |
| M-C7 | Claim safety | Preview (M-C2) earlier the same company-local day, then observe the scheduled daily (M-C5) | Preview burned no claims: eligible members still receive the real digest; already-claimed counts were honest | Preview capture + daily send evidence for the same members | None |
| M-C8 | Merge overlap: #136 × #129 (Lane V) × #127 (n8n) | After merge order is settled and the second branch rebased: re-run part 4 K-A rows + M-C1–M-C4 on the final tip; point n8n template 03's preview at POST; confirm K-C single-owner decision still holds (Vercel daily is the one digest owner until Kyle picks otherwise) | Both lanes' changes survive (dry-run preview + operator gate **and** cron reliability/honest failures); template 03 cannot send on first test; exactly one digest owner enabled | Re-run evidence pack + template screenshot (inactive/dry-run state) | Deactivate any test workflow copies after proof |
| M-C9 | Known-gap honesty | Read `docs/digest-status.md` gaps against live labels: dedupe is read-then-send-then-insert (concurrent race, no unique constraint), keyed to UTC date (rolls 18:00 Regina) so "once a day" can be evening + next morning Regina time; crash between claim and send loses that member/alert for the day; no claim expiry | Responses carry `schedule`/`reginaNow` + `operatorAlertDedupe: once-per-utc-date`; gaps tracked as owed to lib/migration owners — observe-only, **not** signed off as fixed | Response capture showing the honesty labels + tracking link | None |

Test-proven already (from #136, fake transport/stubbed fetch/in-memory DB):
`tests/digest-status-cron.test.ts` 11 passed, `tests/automation.test.ts`
196 passed, typecheck clean. Production proof owed is M-C1–M-C8 above.

---

## Batch N — Intake template (no PR at compile time)

Fill each row from its PR body + checkpoint comment **before** that lane
merges; unfilled intake blocks that lane's sign-off. At compile time none
of these had a PR (highest PR #136). Re-check the open-PR list at merge
time — any PR numbered above #136 lands here first, gets rows compiled the
same way #136 was compiled into Batch M-C, and only then merges.

| Intake lane | Cautions that must appear in its compiled rows | Row template (per behaviour) |
| --- | --- | --- |
| testdb | Test database only, never production; no prod data copied in; teardown/wipe of the test DB recorded | Route/action · expected · screenshot/evidence · wipe |
| stripe | **Test-mode / read-only only** — no live charge, refund, or subscription change; copy truth $299 CAD/month, 7-day trial, no card, never "plus tax"; no secrets in evidence | Route/action · expected · screenshot/evidence · wipe |
| apifix | Fail-closed behaviour proven per route; wrong-credential and malformed-input rows included; no live-send side effects | Route/action · expected · screenshot/evidence · wipe |
| rehearsal | **Rehearsal branch only — never merge the rehearsal branch**; conflict list vs `release/v1` recorded; proof is the rehearsal report, not production sign-off | Route/action · expected · screenshot/evidence · wipe |
| revokes | Migration **written ≠ applied**; rows distinguish file-merged, applied-to-prod, and verified-live (e.g. the 6 missing-revoke tables handed over from #131 / part 4 L-C); no DB apply without its own approval | Route/action · expected · screenshot/evidence · wipe |
| social | **Post nothing without Kyle's exact approval** naming the platform and final copy; faceless/async, `support@scopeiron.ca` only, no personal contact, four trades, $299/7-day/no-card truth, no banned claims (same rules as M-A) | Route/action · expected · screenshot/evidence · wipe |
| storage-orphan | Orphan sweep is destructive: inventory first, scoped + backed-up, test-company files before any real-company file; ties into M-B13 blind spot; written ≠ applied for any migration/policy change | Route/action · expected · screenshot/evidence · wipe |
| any PR > #136 | Compile rows from its body/checkpoint before merge; state head SHA, partition, test evidence cited, and proof owed; flag overlaps with already-compiled batches | Route/action · expected · screenshot/evidence · wipe |

## Known gaps carried (not signed off by this file)

- #134 attachments orphan blind spot (M-B13) — needs storage-policy change
  or service-role sweep.
- #134 `growth_events` retention vs privacy policy (M-B12) — check owed.
- #134 true server-side job-photo check needs upload-through-API; current
  sniff is first-byte only (M-B10 proves what exists, not more).
- #136 dedupe race / UTC-date roll / crash-between-claim-and-send / no
  claim expiry (M-C9) — lib/migration fixes owed.
- #136 × #129 same-route overlap (M-C8) and #134 × #121 sniff reconciliation
  — merge-time, then re-prove the combination.
- #133 Kyle decisions (M-A7) — founding year, seat terms, vendor/legal
  name, location granularity, per-directory categories.
- Production is still `6d8587f`; every row above is owed until the merged
  tip is deployed and the deployed SHA recorded.

## Stop criteria

Stop the proof pass and fix/re-plan before continuing if any of these hit:

- Deployed SHA ≠ merged tip, or a row's surface behaves like the old build.
- Any preview/dry-run sends real email, writes claims, or returns recipient
  addresses (M-C2–M-C4), or a manual bare GET was fired by mistake.
- Closure touches, or could touch, Kyle's real company or the shared proof
  company early; a fail-closed gate (M-B7/M-B8) lets closure proceed; left
  files are unreported.
- Listing/social copy contains a personal email/phone, a tax qualifier, a
  fifth trade, or a banned claim — or anything was submitted/posted without
  Kyle's exact approval naming the destination and final copy.
- Evidence would require exposing a secret or personal contact.
- A Batch N lane tries to merge with unfilled intake rows.

## Sign-off table (fill during proof; nothing pre-checked)

| Batch | Source PR(s) | Production-proven rows (signed-in, deployed SHA recorded) | Test-proven-only rows (name the suite) | Blocked / gap rows | Evidence pack location | Signed off by / date |
| --- | --- | --- | --- | --- | --- | --- |
| M-A listings | #133 `24b5687` | ☐ | ☐ | ☐ | | |
| M-B closure | #134 `1f9d04a` | ☐ | ☐ | ☐ | | |
| M-C digest dry-run | #136 `a4ae644` | ☐ | ☐ | ☐ | | |
| N intake lanes | — (none at compile) | ☐ | ☐ | ☐ | | |

Production-proven means: run signed-in on scopeiron.ca against the merged,
deployed tip, with screenshot/evidence filed. Test-proven means: covered by
the named automated suite only. The two are never interchangeable in this
table, and neither moves Kyle's own complete-build checklist — only Kyle
checks that, after confirming on the live site himself.

## Final wipe (parts 1–5, once, before any outreach)

After every batch above is signed off or explicitly parked: wipe **all**
proof/test data in Kyle's Scope Iron company and the throwaway companies
(test clients/projects, proof estimates/proposals and their public share
links, invoices/draws/change orders, signed safety/log records, closure
leftovers and orphan files from M-B4–M-B6/M-B13, digest/alert test rows) via
the scoped, backed-up cleanup — several proof records are signed/locked or
sent, so UI delete alone will not clear them. Then verify dashboard-zero
(empty dashboard, no leftover share links, no left files unaccounted for)
and file the before/after screenshots. **No outreach or sending to people
until this wipe + dashboard-zero verification is done.**

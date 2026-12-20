# Proof batches part 9 — Batch Q compiled (BR/BS/BX/BY/export/CB/BW/BN) + Batch R intake

Compiled 2026-12-20 (Lane CM, docs only, exactly this one file) from
local lane docs and the open-PR list existing at compile time. Base
`release/v1` @ `acb856d` (verified via connector `list_commits`).
Production live is still `6d8587f` (Vercel Hobby daily deployment
limit, waiting it out — no retry) — **nothing in this file is
production-proven yet, no migration below is applied, no seed has
run, and nothing is merged by this lane.** This is a runbook, not
proof. No row checks anything off: the verification /
maximum-potential checklists move only on signed-in production proof,
and Kyle's own complete-build checklist is not touched. Parts 1–8 are
not edited here. Part 8 (Lane CC, 435 lines) is **local only**:
branch `lane/allday-proof-batches-8` was absent on GitHub at this
compile (404 via `list_commits`), as was part 7's
`lane/allday-proof-batches-7` (Lane BW, 328 lines) — Batch P rows
there (BK/BT/BL/BO, merge fold-ins, BQ/BU/BV) and Batch O rows in
part 7 remain owed exactly as written, and this file compiles the
Batch Q intake part 8 left open. Highest PR at compile: **#150**
(verified `list_pull_requests`, state=all and state=open; #149/#150
are the only PRs above #148, and no Batch Q lane has a PR).

## Fences (apply to every row)

- Do not merge from this lane; do not weaken branch protection; $0
  spend. Merge/deploy execution is governed by Batch N-J (#144 quota
  plan) and the part 8 P-D fold-ins — Kyle chooses the merge
  option/window from the read-backs before the window opens. Approval
  expiry on any write in this programme means stop and report
  branch/head; no silent retry, no routing around the approval, no
  alternate-tool routing.
- **Pending approval / local-only is not proof.** A lane with no PR,
  a local-only doc, or an expired approval card (almost all of Batch
  Q below; part 6 BN branch `09b1c0e` with no PR, part 7 BW and part
  8 CC files with no branch) has compiled rows here so proof is
  ready, but nothing about it is merged, deployed, applied, or
  proven until its PR exists, merges, deploys, and the rows run
  signed-in on production.
- **Migrations written ≠ applied.** The one new migration Batch Q
  specifies (explicit-export allowlists, Q-E) needs its own Kyle
  approval naming that timestamp, a fresh verified backup, saved
  pre-apply check output, its place in the part 8 P-A queue order
  stated before it applies, then post-apply proof (part 6
  "Universal migration gate" N-MIG1–N-MIG5, reused by reference).
  Approval for one migration is not approval for the next.
- **No seed runs on spec alone** (#149, part 7 O-B). No email/send
  in this batch: BY/CB rows use fake transport, test company, or
  own inbox only, never a real owner, client, lead, or prospect.
  **Outreach sending stays off** (`sending_enabled` stays false)
  through all of Batch Q. The own-inbox seed runs only after the
  final wipe + dashboard-zero (see "Final wipe").
- No secrets, no personal email, no personal phone in any evidence —
  public contact is `support@scopeiron.ca` only. Redact tokens,
  share-link URLs, webhook secrets, Stripe/provider ids paired with
  addresses, recipient addresses, and provider bodies in
  screenshots/responses/logs. Queue and summary evidence is
  counts/company/step only; scrub evidence is canary-absence, never
  the canary's real counterpart.
- Proof runs signed-in on production (scopeiron.ca) on the merged,
  deployed tip only; preview is a pre-merge check, never final
  proof. Record the deployed SHA before starting; if it is not the
  merged tip, stop. Test-company / throwaway / dedicated demo data
  only — never Kyle's real company for destructive, export, closure,
  or induced-failure rows.
- Every row: route/action, expected result, screenshot/evidence,
  wipe/cleanup. A row without filed evidence is not done.

## Sources compiled

Checked GitHub at compile time: highest PR **#150**; `release/v1` @
`acb856d`; `lane/allday-proof-batches-6` @ `09b1c0e` (BN, still no
PR); branches `lane/allday-proof-batches-7/8/9`,
`lane/allday-status`, `lane/allday-send-result`,
`lane/allday-provider-scrub`, `lane/allday-files-export`, and
`lane/allday-explicit-export` absent (404). Lane letters are stated
only where a lane's own doc or a later lane doc states them: BS is
identified as the files-export spec by the files-export
implementation checklist; the explicit-export and files-export-impl
docs do not self-identify a letter, so they are compiled by topic.
**BR remains unidentified** — no local doc, branch, or PR naming its
topic was found at compile (BX/CK list it pending/unverified) — so
BR stays intake-only in Q-A rather than being guessed at.

| Source | Lane / state at compile | What it is | Evidence cited at compile |
| --- | --- | --- | --- |
| Unidentified | BR, no PR/branch/local doc found | Unknown — do not invent topic from letter | BX/CK pending lists only |
| Local doc, no branch | BS files-inclusive export spec (489 lines) | Bundle format/manifest/checksums, owner-only, closure gate; spec + guard, nothing built | Guard 14 tests (per impl checklist); push approval expired |
| Local doc, no branch | BX all-day status snapshot (253 lines) | 59 open PRs max #150 queue snapshot; merges/applies/sends/approves nothing | Verified counts at its compile; push approval expired, not retried |
| Local doc, no branch | BY SendResult wiring (340 lines) | Classification wiring spec on #109 + BE/BM; spec only, no code | Guard 13/13 locally (per CB); push approval expired |
| Local doc, no branch | Explicit export columns (268 lines, topic) | Kill whole-row JSON (`export_timecards`, `job_cost_rollup`), hydrate owner export 17 columns; spec only | Guard result not stated — re-run before push |
| Local doc, no branch | Files-export implementation checklist (503 lines, topic) | Ordered build plan for BS design; checklist + guard only | Guard result not stated — re-run before push |
| Local doc, no branch | CB provider-log scrub (364 lines) | Scrub-at-source `error` contract + code allowlist; spec only, no runtime code | Guard result not stated — re-run before push; checkpoint bundle on file |
| Local only | BW proof batches part 7 (328 lines) | Batch O compiled (#149/#150/BI) + Batch P intake | Branch absent, approval expired — not on GitHub |
| Branch only | BN proof batches part 6 @ `09b1c0e`, no PR | Batch N compiled + Batch O intake (423 lines local) | PR creation still owed |
| Local only | CC proof batches part 8 (435 lines) | Batch P compiled + Batch Q intake | Branch absent at this compile |

Batch Q adds no migration of its own; Q-E specifies one future
migration (future timestamp after every queued migration, e.g.
`20261221090000`, re-checked at PR time) whose queue position vs
`190000` (BI) and `170000`/`200000` (hardening, part 8 P-A) must be
stated before apply. BY/CB depend on PR #109 classification; BS/
export depend on #108 v2 + #134; none of that dependency chain is
merged or deployed yet.

## Sequencing vs parts 1–8

1. Part 6 Batch N-J (#144 quota plan) + part 8 P-D fold-ins + the
   signed BE decision (P-D3) still gate the merge window. Nothing
   in Batch Q merges or deploys ad hoc ahead of those decisions.
   BN (`09b1c0e`, PR owed), BW part 7, and CC part 8 (branches
   absent) each need a fresh approval to land; expiry there blocks
   nothing except honest bookkeeping.
2. Q-C (BY) + Q-D (CB) sequence inside #109: classification + scrub
   together (amend #109 preferred, or scrub PR immediately after,
   back-to-back with nothing sending in between), then BM claim
   wiring on the scrubbed result, then BV queue (part 8 P-G). No
   claim wiring on the base `{ ok, error }` shape, and no sending
   to people before scrub lands.
3. Q-B (BS) + Q-E (export) sequence after #108/#134: explicit-
   column migration in P-A queue order with its own approval;
   files bundle built only after Kyle's BS §11 decisions; closure
   copy keeps saying the download excludes files until Q-B proof
   passes signed-in. Export-then-delete is never offered before
   the bundle exists and verifies.
4. Q-A (BX snapshot) is a record, not a gate: its counts must
   reconcile with the PR list at any resume, and a stale snapshot
   is superseded, never edited into truth. BR blocks only its own
   sign-off until identified from its own lane report.
5. Final wipe + dashboard-zero closes parts 1–9 together before any
   outreach seed; sending stays off until that wipe is verified
   and separately approved after seed proof (see "Final wipe").

---

## Batch Q-A — BR intake + BX status snapshot (local, no branch)

BR: topic, partition, and test evidence are **unverified**; BX and
its CK addendum list BR pending among BQ/BY/BZ/CA/CD/BS/BW/BP/BM with
an explicit do-not-guess instruction. BX itself is snapshot only:
59 open PRs, max #150, all based on `release/v1` @ `acb856d`,
production `6d8587f` parent-supplied/unverified in that lane,
branch list unverified there (its `list_branches` attempt was
interrupted and not retried). CK addendum (157 lines, local) sits on
BX, re-verified 59/max #150 and spot heads, and records more local
pending lanes; neither BX nor CK is in-repo truth until each lands
under fresh approval.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| Q-A1 | BR lane report (when it exists) | Identify BR from its own report: topic, head SHA, partition, test evidence, proof owed, overlaps with Batches A–Q | Rows compiled from that report before BR merges; until then BR sign-off blocked, nothing claimed | Intake record filed | — |
| Q-A2 | CI on merged tip (BX/CK) | Run `tests/allday-status.test.ts` (+ addendum guard if landed); re-run first, result was not stated here | Snapshot invariants pinned: counts, max PR, fences, no personal contact | Test output filed | None |
| Q-A3 | GitHub read-back at resume | Re-read open-PR list + `release/v1` head; reconcile against BX 59/max #150/`acb856d` | Any drift = snapshot superseded by a new dated snapshot, never silently edited; moved base = stop and re-verify | Read-back log filed | — |
| Q-A4 | Resume pushes (BX, then CK) | Fresh approval per push, exactly its partition files, PR vs `release/v1`, read-back, checkpoint comment; expiry = stop + record | Confirmed commit SHA from provider result; no retry on expired approval | PR link + checkpoint id | — |

## Batch Q-B — Files-inclusive export (BS spec + implementation checklist, local)

Spec + checklist only: no code, no migration, nothing built or
deleted. Builds on #108 JSON v2 + #134 closure buckets; exactly
three buckets (`job-photos`, `attachments`, `company-logos`), owner
rank 5 only, zip + manifest + SHA-256 checksums, streamed parts
(200 MiB / 1,000 files per part default), fail-whole inventory,
signed evidence original bytes flagged `signed_evidence: true`,
attachments blind spot stated (unrecorded attachments are invisible
without a service-role inventory — never claim completeness past
it). Kyle decisions owed (BS §11): build at all/when, part caps,
partial bundles, closure waiver, re-auth, EXIF copy, encryption,
async stored bundle, blind-spot funding, retention (BL/lawyer).

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| Q-B1 | CI on merged tip | Run BS guard (expect 14 tests) + `tests/files-export-implementation.test.ts` (re-run; result not stated) | Bundle/manifest/closure-gate invariants pinned; registry tripwire: export buckets = migration buckets | Test output filed | None |
| Q-B2 | Fixture/stubbed storage | BS §10 acceptance: owner-only (admin/PM/foreman/crew/signed-out refuse, lapsed owner succeeds), manifest totals, checksum tamper fails, no-secrets scan (`token_hash`, Stripe prefixes, signed URLs, email-shaped `exported_by` absent), inventory reconciliation, parts/caps, hostile path names | All pass on fixtures; recorded-but-missing fails whole; duplicate references bundle once | Fixture test output | Fixtures discarded |
| Q-B3 | Throwaway company, signed-in production | Owner downloads bundle with attachment + signed photo + logo; `unzip -t`, `sha256sum -c` clean; multi-part second part verifies independently; admin refused in UI and by direct part URL | Files open, checksums verify, inventory counts match closure report | Screenshots + checksum output (no signed URLs in frame) | Throwaway company on final-wipe inventory |
| Q-B4 | Closure on throwaway | Closure offers bundle first, blocks until verified/waived; waiver is its own unchecked acknowledgment naming counts/bytes; failed/partial export blocks closure | No delete before export verified/waived, asserted not assumed; done screen states files left by bucket; copy never implies files-inclusive until this passes | Screenshots per state | Throwaway leftovers on wipe inventory |

## Batch Q-C — SendResult classification wiring (BY, local, no branch)

Spec only; hard dependency PR #109 (`EmailFailureKind`
`config`/`recipient`/`transient`/`uncertain`, `claimReleasable`).
Thrown/unknown = `uncertain`, keep claim, never auto-resend (BE);
release only on provably-not-accepted (`config`/`transient`);
`recipient` keeps for futility, `uncertain` keeps for safety — do
not merge the reasons. No kind inferred from error string/HTTP text
in a message. BM claim-wiring is local-only (empty branch per part
8) and must re-push under fresh approval before either doc is
in-repo truth. Overlaps part 8 P-D F1/F4 and P-G; compile once,
cross-link, do not double-prove.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| Q-C1 | CI on merged tip | Run `tests/send-result-wiring.test.ts` (expect 13/13 per CB; stop if not) | Classification/truth-table/call-site inventory pinned; no personal contact | Test output filed | None |
| Q-C2 | Fake transport (wiring PR tests) | BY §6: classification matrix (preflight zero provider calls; 401/403 config, 429 transient, 400/422 recipient, 5xx/thrown uncertain), `trySend` throw keeps claim + second run sends nothing, releasable releases exactly the won claim, immediate-alert partial-delivery keeps, operator path no escape/no same-day resend, malformed result normalized uncertain | Each fails against base release-on-throw / thrown-as-transient behaviour where BY notes it; provider call count stays 1 per send | Test output filed | Fake data discarded |
| Q-C3 | User-facing surfaces (test company) | Proposal response `uncertain` only on uncertain failure with check-before-resending copy; breakdown uncertain wording ≠ "check the address"; portal `slow` triggers no resend; `tsc` clean, no second result shape | Never report `sent` on uncertain; never auto-retry | Screenshots (recipient redacted) | Test company on wipe inventory |
| Q-C4 | Own inbox only, after deploy | One proposal email + one trial step to Kyle's own test inboxes; provider dashboard sender/SPF/DKIM check; captured-log scrub check (Q-D) | Delivered once each; no prospect/client email for proof | Inbox + dashboard screenshots, addresses redacted | Proof data on final-wipe inventory |

## Batch Q-D — Provider-log scrub (CB, local, no branch)

Spec only; no runtime code. Leak on base: raw Brevo body sliced to
300 chars into `error`, thrown messages verbatim, every caller logs
`result.error`; #109 keeps the leak (`detail` 300 chars).
Scrub-at-source in `lib/email.ts`: `error` built only from fixed
sentence + kind + HTTP status + allowlisted provider code (exact
membership, verified against Brevo docs/fixture at implementation;
unverified codes drop out). Raw body/message/thrown text never
enters `error`, logs, Sentry, DB fields, or client responses; no
`detail`/`raw` smuggle field. Preferred: amend #109 pre-merge;
fallback scrub PR immediately after, before claim wiring/sending.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| Q-D1 | CI on merged tip | Run `tests/provider-log-scrub.test.ts` (re-run; result not stated) | Error contract/allowlist/log rules pinned; no personal contact | Test output filed | None |
| Q-D2 | Fake transport (implementing PR) | CB §7 canary tests: provider-body canaries absent (kind/status/code present), unknown/malformed codes omitted, thrown canaries → fixed string + `uncertain`, preflight names setting never value, caller-log capture per site, client response fixed copy only, allowlist frozen + fixture per entry | Each fails on base embed / #109 unamended where noted; canaries are fake strings asserted absent | Test output with canary assertions visible | Canary fixtures discarded |
| Q-D3 | Sentry surface | If `beforeSend` added: event with request data/headers/cookies/token URL stripped; else grep guard: no capture call passes send result/`error` | No address/body/token in any event; scrub is defence-in-depth, source fix is Q-D2 | Hook test or grep output | Test event discarded |
| Q-D4 | Own inbox only, after deploy | One controlled failure that cannot reach a real person; capture server log line (+ Sentry event if created) | Kind/status/code present; no address, body, or token; capture itself redacted before sharing | Redacted log/Sentry screenshot | Test rows on final-wipe inventory |

## Batch Q-E — Explicit export columns (topic, local, no branch)

Spec only; nothing applied. Holes: `export_timecards()` and
`job_cost_rollup()` whole-row `to_jsonb` (future sensitive column
auto-exports to rank ≥ 3), owner export omits all 17 withheld
columns (BQ inventory, part 8 P-E). Fix: one future-timestamp
migration with explicit allowlists (11-column timecard allowlist,
CSV byte-identical) + app-only owner hydration through rank-gated
functions, fail whole on hydration error. Overlaps P-E findings
1/3 — this is their implementer proof, not a second proof.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| Q-E1 | CI on merged tip | Run `tests/explicit-export-columns.test.ts` (re-run; result not stated) | Whole-row sites pinned to known set; rank gates/scope pinned; allowlist = `id` + ten `payrollCsv` fields | Test output filed | None |
| Q-E2 | Migration gate (pre-apply) | Future timestamp after all queued migrations, queue position vs `190000`/`170000`/`200000` stated, Kyle approval naming it, backup + pre-checks, dry-run list reviewed (N-MIG1–N-MIG5) | No backdate/reuse; surprise timestamp = stop; header states allowlists + CSV byte-identical expectation | Approval + dry-run output filed | — |
| Q-E3 | Role test logins, seeded test company | Explicit-export proof 1–8: PM CSV byte-identical + count unchanged; direct RPC keys exactly allowlist; rank 1–2 refused; job-costing figures unchanged; owner export all 17 present, `omitted_columns` = invitations token only; forced hydration error = 500 no file; admin refused; dummy sensitive column appears in neither payload | Pass/fail per row; no withheld figure below rank; Stripe ids never reach browser | Per-rank screenshots/payloads, test-company figures only | Seeded company on final-wipe inventory |
| Q-E4 | Post-apply guard update | Guard pin updated to safety-only whole-row set in the implementing PR | Definer whole-row count zero in latest definitions, proven by guard | PR + test output | — |

## Batch Q-F — Proof runbooks landing (BN part 6 / BW part 7 / CC part 8)

Runbooks, not proof. BN branch `09b1c0e` exists, PR owed; BW (328
lines) and CC (435 lines) local only, branches absent, approvals
expired. Landing them merges nothing and moves no checklist; their
Batch N/O/P rows stay owed exactly as written and are not restated
or weakened here.

| ID | Route / surface | Action | Expected result | Screenshot / evidence | Wipe / cleanup |
| --- | --- | --- | --- | --- | --- |
| Q-F1 | Pre-resume, per part | Re-read `release/v1` (`acb856d`), target branch state (BN `09b1c0e`; BW/CC absent), file absence on base, line count fingerprint (423/328/435) | Moved head / drift / existing file = stop and re-verify under fresh approval | Pre-resume log | — |
| Q-F2 | Fresh approval, per part | BN: create PR vs `release/v1` from `09b1c0e`. BW/CC: create branch from `release/v1`, single snapshot push of exactly 1 file, PR, read-back, checkpoint comment | Exactly 1 file per PR, docs-only stated honestly, merge nothing; expiry = stop + record branch/head, no retry | PR link + checkpoint id | — |
| Q-F3 | Checks read-back | Note `verify`/`secrets` vs expected Vercel-limit failure per PR | Red Vercel quota check named as quota, not code failure; no retry habit | Checks screenshot/log | — |

## Batch R — Intake template (not compiled here)

Fill each row from its PR body + checkpoint comment **before** that
lane merges; unfilled intake blocks that lane's sign-off only.
Re-check the open-PR list at merge time — any PR numbered above
#150 lands here first and gets rows compiled the same way BR–CB
were compiled into Batch Q. Local topics below were seen at compile
but are **not** compiled into proof rows here; their own docs'
proof sections are the intake source when they push.

| Intake lane | Cautions that must appear in its compiled rows | Row template (per behaviour) |
| --- | --- | --- |
| BR (unidentified) + BZ/CA/CD/BP/BM topics | Identify from own lane report first; state head SHA, partition, test evidence, proof owed, overlaps; pending approval ≠ proof; do not invent topic from letter | Route/action · expected · screenshot/evidence · wipe |
| CK status addendum + any newer snapshot | Snapshot only; counts reconcile with PR list at compile; stale snapshot superseded, never edited | Route/action · expected · screenshot/evidence · wipe |
| Audit-log implementation (CJ) / status-casing / migration-renumber / files-export implementer lanes seen locally | Spec/checklist state at push; overlaps Q-B/Q-E/P-A stated; implementer proof is Q-B3/Q-B4/Q-E3, not the checklist | Route/action · expected · screenshot/evidence · wipe |
| #109 scrub amendment; BM claim wiring; BV queue implementer | Q-C/Q-D/P-G rows are their proof; classification+scrub before sending; BE decision signed first | Route/action · expected · screenshot/evidence · wipe |
| #149 seed implementer; BS bundle implementer; Q-E migration lane | Part 7 O-B / Q-B / Q-E rows are their proof; Kyle approval before any production seed/delete/apply | Route/action · expected · screenshot/evidence · wipe |
| Any new migration | Universal gate N-MIG1–N-MIG5 per migration; written ≠ applied; queue position vs `190000` and `170000`/`200000`; O-A/P-E column-grant check if it touches the four tables | Route/action · expected · screenshot/evidence · wipe |
| Any social/listing publish step | Kyle exact approval per post/listing/account/timing (part 6 N-G4); publish nothing on proof sign-off alone | Route/action · expected · screenshot/evidence · wipe |
| Rehearsal/integration branches | **Rehearsal branch only — never merge the rehearsal branch**; proof is the rehearsal report, not production sign-off | Route/action · expected · screenshot/evidence · wipe |
| Any PR > #150 | Compile rows from its body/checkpoint before merge; flag overlaps with already-compiled batches and re-run touched earlier rows | Route/action · expected · screenshot/evidence · wipe |

## Known gaps carried (not signed off by this file)

- Production is still `6d8587f`; every row above is owed until the
  merged tip is deployed and the deployed SHA recorded. Highest PR
  at compile #150; no Batch Q lane has a PR. BX/BY/BS/CB/export
  branches absent; BW/CC runbooks local only; BN branch `09b1c0e`
  has no PR. Approvals expired across the batch.
- BR topic unknown — nothing about it is claimed here. BZ/CA/CD/
  BP/BM topics likewise unverified in the docs read. Letters for
  explicit-export/files-export-impl are not stated and not guessed.
- Guard results not stated for BX, CB, explicit-export, and
  files-export-impl — re-run before any push; BY 13/13 and BS
  14-test guard are cited from sibling docs, not re-run here.
- Kyle decisions owed: BS §11 export decisions, BE decision record
  signature, BT tooling option, branch-protection Vercel-check
  removal, Vercel wait-vs-pay, BL retention decisions, merge
  option/window, repo privacy/history cleanup. None is made here.
- BY/CB/Q-E compiled against #109/BQ as open/local; if those land
  changed, re-read Q-C/Q-D/Q-E against landed text before wiring.
  BX counts predate any PR above #150 by construction.
- All Batch N/O/P gaps from parts 6–8 carry unchanged (migrations
  written-not-applied, #149 spec-only seed, BI stamps spec-only,
  quota read-backs unverified, production grant state unverified).

## Stop criteria

Stop the proof pass and fix/re-plan before continuing if any of
these hit:

- Deployed SHA ≠ merged tip, or a surface behaves like the old build.
- A migration applies without Kyle's approval naming it, a fresh
  verified backup, saved pre-check output, or a stated P-A queue
  position — or the Q-E migration backdates/reuses a timestamp, or
  a dry-run lists an unapproved/out-of-order timestamp.
- Claim wiring is built on the base `{ ok, error }` shape, a kind
  is inferred from error text, thrown/unknown is typed `transient`,
  an uncertain/recipient claim is released, or a second run resends
  a kept unit.
- Scrubbing is regex-redaction/truncation/hash instead of
  scrub-at-source, an unverified provider code joins the allowlist,
  a code decides the kind, or any log/Sentry/client surface carries
  a recipient, provider body/message, thrown text, token, or secret.
- Sending to people is enabled before classification + scrub land,
  or proof email goes to anyone but Kyle's own test inboxes.
- Export bundle claims completeness past the attachments blind
  spot, bundles signed URLs/secrets/`token_hash`, partially
  succeeds silently, or closure deletes before export
  verified/waived; closure copy implies files-inclusive before
  Q-B proof passes.
- Owner hydration fails partially instead of whole, a whole-row
  definer function survives Q-E, or a withheld column reaches a
  below-rank payload.
- A snapshot/runbook resume edits stale counts into truth, pushes
  other than its exact partition, or retries on an expired
  approval; BR (or any letter) is compiled from a guessed topic.
- A seed runs without Kyle's approval naming the demo company, or
  figures/records violate part 7 O-B stop criteria.
- Anything is posted/submitted/account-created without Kyle's exact
  approval naming post + account + final copy + timing, or copy
  contains a personal email/phone, tax qualifier, fifth trade, or
  banned claim.
- Outreach sending is enabled, or the own-inbox seed runs, before
  the final wipe + dashboard-zero below. **Sending stays off.**
- Evidence would require exposing a secret or personal contact.
- A Batch R lane tries to merge with unfilled intake rows, or a
  pending-approval/local-only lane is reported as
  merged/deployed/proven.
- An approval card expires mid-write and the write is retried
  silently instead of stopping to report branch/head.

## Sign-off table (fill during proof; nothing pre-checked)

| Batch | Source | Production-proven rows (signed-in, deployed SHA recorded) | Test-proven-only rows (name the suite) | Blocked / gap rows | Evidence pack location | Signed off by / date |
| --- | --- | --- | --- | --- | --- | --- |
| Q-A BR intake + BX snapshot | BR unknown; BX/CK local, no branch | n/a — record proof (Q-A3) | ☐ | ☐ (BR unidentified) | | |
| Q-B files-inclusive export | BS + impl checklist local | ☐ (Q-B3/Q-B4) | ☐ | ☐ (Kyle §11 decisions) | | |
| Q-C SendResult wiring | BY local, no branch | ☐ (Q-C4 own inbox) | ☐ | ☐ (#109/BM/BE gates) | | |
| Q-D provider-log scrub | CB local, no branch | ☐ (Q-D4 own inbox) | ☐ | ☐ (#109 amendment) | | |
| Q-E explicit export columns | topic local, no branch | ☐ (Q-E3) | ☐ | ☐ (migration approval) | | |
| Q-F runbooks BN/BW/CC | branch `09b1c0e` / local only | n/a — landing proof (Q-F2) | ☐ | ☐ (fresh approvals) | | |
| R intake lanes | BR/BZ/CA/CD/BP/BM, CK, PR > #150 | ☐ | ☐ | ☐ (uncompiled) | | |

Production-proven means: run signed-in on scopeiron.ca against the
merged, deployed tip, with screenshot/evidence filed (migration rows
additionally require N-MIG1–N-MIG5 filed per migration). Test-proven
means: covered by the named automated suite / fixture rehearsal
only. The two are never interchangeable in this table, pending
approval is neither, and none of it moves Kyle's own complete-build
checklist — only Kyle checks that, after confirming on the live
site himself.

## Final wipe (parts 1–9, once, before any outreach seed)

After every batch above is signed off or explicitly parked: wipe
**all** proof/test data in Kyle's Scope Iron company and the
throwaway/demo/test companies (test clients/projects, proof
estimates/proposals and their public share links, invoices/draws/
change orders, signed safety/log/demo records, seeded Sample thread
leftovers, closure/throwaway-company leftovers and signed-photo
left counts, export bundles/fixtures and downloaded test bundles,
digest/trial claim and uncertain-queue test rows + audit entries,
role-login seeded company, own-inbox proof emails accounted for,
test-mode billing artefacts) via the scoped, backed-up cleanup —
several proof records are signed/locked or sent, so UI delete alone
will not clear them, and closure/sweep tooling is never the wipe
path. Then verify dashboard-zero (empty dashboard, queue counts
zero, no leftover share links, no left files unaccounted for) and
file before/after screenshots. **Only after this wipe +
dashboard-zero verification may the own-inbox seed run; outreach
sending stays off until separately approved after the seed proof.
No outreach or sending to people before then.**

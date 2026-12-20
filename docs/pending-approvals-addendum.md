# Pending approvals addendum — expanded queue (2026-12-20)

Status: **queue record only — nothing in this document is approved, pushed,
merged, or deployed by writing it.** Lane CF, 2026-12-20. Repository
`kingzy4085-alt/tradequote-pro-saas`, base `release/v1` @ `acb856d`
(full: `acb856d30711660921c51e0f0929637aef3bdf57`). Production still runs
`6d8587f` (parent-supplied; Vercel Hobby daily deployment limit, Kyle chose
to wait rather than pay — $0 guardrail). This addendum extends Lane BU
(`docs/pending-approvals.md`, itself still local: its own push approval
expired, so **BU joins the queue it recorded**). Since BU, many more lanes
finished locally and their push / PR-creation / comment approvals expired
(BP, BQ, BM, BY, BZ, CA, CD, BW, BN, BI, and more). Kyle's Muse usage limit
was reached 2026-12-20, resetting Dec 23 11:20pm CST, so approval cards may
keep expiring while he is away. An expired approval is dead; nobody retries
on it.

## Verified state (GitHub read tools, 2026-12-20, this lane)

- `release/v1` head is `acb856d`; open PRs are **59, max #150**, all based
  on `release/v1`. No PR above #150 exists, so every lane below has **no
  open PR** — verified by that read, not assumed.
- PR #149 (Lane BH, `lane/allday-demo-seed-spec`) head is still `3f00cc6`;
  its checkpoint comment is still not posted (per BU; re-read comments
  before posting, no duplicates).
- Empty branches exist at `acb856d` (branch created, snapshot push never
  landed): `lane/allday-migration-queue` (BK),
  `lane/allday-closure-retention` (BL), `lane/allday-testdb-adoption`
  (BO), `lane/allday-claim-wiring` (BM).
- Landed branches with no PR: `lane/allday-trial-outcome` (BI) @
  `cec188f24b5238760af10ed747e4c24883dcbea4` and
  `lane/allday-proof-batches-6` (BN) @
  `09b1c0e43f926d2e7f3ed2bcf7aeb2ffede9a3d4`. Only PR creation is owed.
- Candidate branches confirmed absent (404 on `list_commits`):
  `lane/allday-pending-approvals` (BU), `lane/allday-send-result` and
  `lane/allday-send-result-wiring` (BY), `lane/allday-uncertain-queue`
  and `lane/allday-uncertain-email-queue` (BV),
  `lane/allday-migration-tooling` and `lane/allday-migration-apply-tooling`
  (BT), `lane/allday-sensitive-columns` (BQ),
  `lane/allday-explicit-export` (BZ, local head `1fd2886`),
  `lane/allday-job-cost-shape` (local head `a8a9a2d`; lane letter
  UNVERIFIED here — do not assign it CA or any letter by guess),
  `lane/allday-provider-scrub` (CB, local head `fb264cd`),
  `lane/allday-proof-batches-7` (BW), `lane/allday-proof-batches-8` (CC),
  `lane/allday-files-export` (BS), `lane/allday-audit-log-spec` (BR),
  `lane/allday-status` / `lane/allday-status-snapshot` (BX),
  `lane/allday-status-addendum` (CK), `lane/allday-status-casing`
  (CE, local head `d73ac81`), `lane/allday-merge-fold-ins` (topic only;
  letter UNVERIFIED here).
- `docs/pending-approvals.md` and this addendum's two files are absent on
  `release/v1` (verified `get_file_contents` not-found).
- Local doc byte-size fingerprints (stop if a size differs at resume):
  BU 11245, BK 28091, BL 16841, BO 22079, BM 35317, BY 23142, BV 22067,
  BT 19093, BQ 23119, BZ 14802, CB 19847, BS 28222, BR 23153, BX 19011,
  CK 8646, CE 28069, BW 29136, CC 39276, BN 46690, merge-fold-ins 17805,
  job-cost-shape 32843.
- CD is local only at `3c8f7ba`, guard 9/9, push unauthorized (per CE's
  doc; CD's topic/partition are UNVERIFIED here). BP's topic, branch, and
  partition are UNVERIFIED here. **Do not guess either; identify each from
  its own lane report before any resume.**
- The full branch list is UNVERIFIED (the `list_branches` call is
  approval-gated and was not retried); only the specific refs above were
  read. This queue may not be exhaustive ("etc." in the handoff).

## Rules that govern every resume

1. **Approval is non-transferable.** An expired approval is dead. Approval
   for one lane, branch, manifest, PR, or comment covers nothing else, and
   Kyle's blanket build approval does not substitute for the connector
   write-approval card on the specific action. Each item below needs its
   own fresh approval naming that exact action, actioned while live.
2. **No retry without fresh approval.** If a resume approval expires
   again, stop, record it, move on. Do not loop, do not re-fire the same
   write, do not route around the approval through another tool, and do
   not retry Vercel deployments while the daily limit lasts.
3. **Stop if a head moved.** Before each item re-read heads and stop (and
   re-verify under fresh approval for the new state) if `release/v1` is
   no longer `acb856d`; if an empty-branch target is no longer `acb856d`;
   if BI is no longer `cec188f`, BN no longer `09b1c0e`, or PR #149 no
   longer `3f00cc6`; if a supposedly absent branch now exists; if a local
   head differs from the one recorded above (`1fd2886`, `fb264cd`,
   `d73ac81`, `a8a9a2d`, `3c8f7ba`); if a target file now exists on the
   base; if a manifest lists anything other than the lane's exact
   partition; or if a local byte size differs from its fingerprint.
4. **One item at a time, in queue order. Merge nothing** from this queue:
   merging is a separate Kyle-approved window per PR, after the
   branch-protection / Vercel decisions below. This queue only lands
   branches, PRs, and one comment. Merging a PR applies no migration and
   proves nothing in production.
5. **Checkpoint after every landing.** Record the commit SHA the provider
   confirms (not a later head lookup), append the snapshot-sync record
   beside the source dir, read the PR back (exact partition files, head
   SHA, base `release/v1`), note check state (Vercel failure expected
   while the limit lasts; `verify`/`secrets` are the meaningful gates),
   and post the checkpoint comment. If that comment's approval expires,
   the comment joins this queue — recorded, not forgotten, not retried.
6. Before each push, re-run that lane's single affected guard test in its
   source dir; stop if it fails or differs from a reported count (BO 14/14, BQ 10/10, BY 13/13, CD 9/9).
   Kyle's personal complete-build checklist is untouched; only Kyle checks boxes after confirming on
   scopeiron.ca. No DB write, no email, no secrets, no spend, no personal
   contact in any resume step. Public contact is support@scopeiron.ca.

## Exact resume order

Rationale: comment/PR-only items first (no push, closes records); then
empty-branch pushes in BU's order plus BM; then BU itself so the queue
record is in-repo; then absent-branch lanes in dependency order (BT after
BK, BY after BM, BV after BI, proof/status snapshots after the lanes they
compile); unidentified lanes last, on hold until identified.

| # | Item | Resume action (fresh approval each) | Stop head |
|---|------|-------------------------------------|-----------|
| 1 | BH checkpoint comment, PR #149 | Re-read comments; if checkpoint exists stop, no duplicate; else one `add_issue_comment`, body re-issued verbatim from BH report, never invented | #149 `3f00cc6` |
| 2 | BI trial-email outcome PR | Create PR `lane/allday-trial-outcome` → `release/v1`; migration written, NOT applied; merge nothing | `cec188f` |
| 3 | BN proof batches part 6 PR | Create PR `lane/allday-proof-batches-6` → `release/v1`, docs only | `09b1c0e` |
| 4 | BK migration queue push + PR | Guard test, single snapshot push of exactly `docs/migration-queue.md` + `tests/migration-queue.test.ts` to existing branch, then PR | branch `acb856d` |
| 5 | BO test-DB adoption push + PR | Guard test (expect 14/14), push exactly its 2 files to existing branch, then PR | branch `acb856d` |
| 6 | BL closure/orphan retention push + PR | Guard test, push exactly its 2 files to existing branch, then PR; spec only, nothing deleted | branch `acb856d` |
| 7 | BM claim-wiring push + PR | Guard test, push exactly `docs/automation-claim-wiring.md` + its guard to existing `lane/allday-claim-wiring`, then PR | branch `acb856d` |
| 8 | BU pending approvals push + PR | Create `lane/allday-pending-approvals` from `release/v1`, push exactly its 2 files, then PR | branch absent |
| 9 | BT migration apply tooling | Create branch, push exactly its 2 files, PR; decision pack, applies/renumbers nothing | branch absent |
| 10 | BQ sensitive columns | Create `lane/allday-sensitive-columns`, push exactly its 2 files (guard 10/10), PR | branch absent |
| 11 | BZ explicit export columns | Create `lane/allday-explicit-export`, push exactly its 2 files, PR; spec only | local `1fd2886` |
| 12 | BY send-result wiring | Create branch, push exactly its 2 files (guard 13/13), PR; after BM so neither cites the other as merged | branch absent |
| 13 | BV uncertain-email queue | Create branch, push exactly its 2 files, PR; after BI PR exists; builds no UI/route | branch absent |
| 14 | BR audit-log spec | Create `lane/allday-audit-log-spec`, push exactly its 2 files, PR; spec only | branch absent |
| 15 | BS files-inclusive export spec | Create branch, push exactly its 2 files, PR; spec only, deletes nothing | branch absent |
| 16 | CB provider-log scrub | Create `lane/allday-provider-scrub`, push exactly its 2 files, PR | local `fb264cd` |
| 17 | CE status casing spec | Create `lane/allday-status-casing`, push exactly its 2 files, PR; production casing unestablished | local `d73ac81` |
| 18 | BW proof part 7, then CC proof part 8 | Create each branch, push exactly its 1 doc, PR each; BW before CC (CC compiles BW-era state) | branches absent |
| 19 | BX status snapshot, then CK status addendum | Create each branch, push exactly its 2 files, PR each; snapshot counts re-verified at resume or stop | branches absent |
| 20 | Merge fold-ins; job-cost-shape | Identify letter/partition from own lane report first, then branch + push + PR | local `a8a9a2d` (job-cost) |
| 21 | CD; BP; CA if distinct | **HOLD — identity UNVERIFIED.** No resume until each is identified from its own report; CD local `3c8f7ba` guard 9/9 per CE | `3c8f7ba` (CD) |
| 22 | CF this addendum | Create `lane/allday-pending-addendum`, push exactly `docs/pending-approvals-addendum.md` + `tests/pending-approvals-addendum.test.ts`, PR; if its approval expires it joins this queue at the end | branch absent |

Each push is a single snapshot push of exactly the named partition — no
extra files, no deletions, no force-push, no branch recreation where a
branch already exists. PR bodies state honestly: docs/spec/guard only
where true, base `acb856d`, affected-test result, merge nothing yet.

## Decisions Kyle still owes (not made by this document)

1. **Branch protection on `release/v1`.** Suggested: remove only the
   Vercel required check, keep PR-required, `verify`, `secrets`,
   up-to-date-branch, force-push/deletion blocks. No decision recorded
   yet; merges stay blocked until he picks.
2. **Vercel: wait vs pay.** Current stance wait ($0); production stays on
   `6d8587f`. Paying for Pro is a separate spend approval.
3. **Fresh approval per queue item**, actioned while live; approvals
   cannot be banked or transferred. With the usage reset Dec 23 11:20pm
   CST, running the queue while Kyle is at the screen avoids re-expiry.
4. **Lane BE semantics** (PR #143): thrown/unknown trial-email send =
   `uncertain`, keep claim, never auto-resend — decision record signed
   before Batch 6 / F4 and before BV's implementer; nobody resolves it
   by merge order or default.
5. **BT migration-tooling option** (recommended C: renumber `170000` to
   `20261220200000`) and **BF quota merge plan** (#144, Option B vs D),
   both before the merge/apply window; one approval per migration row,
   written ≠ applied.
6. **Merge order after the queue lands** (and after decision 1), then
   production deploy → signed-in proof → wipe test data → dashboard-zero
   → own-inbox seed. Landing this queue merges nothing, applies nothing,
   and starts no seed; sending stays off until Kyle says otherwise.
7. **Repo privacy / history cleanup** for contact/prospect lists in the
   public repo: separate approval; no history rewrite, force-push, or
   visibility change bundled into any item above.

## What "done" means

Every numbered item landed and checkpointed (confirmed SHA or PR/comment
id recorded, PR read back with exact partition against `release/v1`), or
explicitly recorded stopped with reason (head moved, test failed,
approval expired again, identity unverified). Nothing here is live on
scopeiron.ca until merges + production deploy + signed-in verification,
and no checklist item moves before Kyle confirms it himself.

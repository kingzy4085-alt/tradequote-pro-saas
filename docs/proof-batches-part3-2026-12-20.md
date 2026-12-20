# Proof batches part 3 — Batch I (attachments/auth) + Batch J intake (newer PRs)

Compiled 2026-12-20 (Lane AM) while the Vercel daily deployment limit blocks
production (production still `6d8587f`; `release/v1` tip `acb856d`).
**This document is a runbook, not proof. No signed-in proof is claimed here,
nothing in it has been run against production, and no PR is merged by it.**

Part 1 is PR #118 (`docs/proof-batches-2026-12-20.md`, Batches A–E).
Part 2 is PR #123 (`docs/proof-batches-part2-2026-12-20.md`, Batches F/G/H).
Neither file is edited by this part. This part fills the intake rows those
parts left open — part 2's Batch G "auth/files/cron intake" and Batch H
"code-health/CI intake" — from the PR bodies and checkpoint comments of the
PRs that opened after part 2 compiled, and adds intake for the PRs newer
still. Where this part and parts 1–2 disagree on generic rules (evidence
naming, wipe sequence, checklist rules, stop criteria), parts 1–2 govern;
this part only adds rows.

## Intake snapshot (open PRs read at compile time)

| PR | Lane / title | Head | Base | Batch here |
| --- | --- | --- | --- | --- |
| #121 | Lane Y attachments: verify stored bytes/size/type, force non-inline downloads, honest delete | `133be3a` | `release/v1` @ `acb856d` | I (files half) |
| #122 | Lane Z auth/account recovery: enumeration-safe copy, scanner-proof links, honest resend cooldowns | `94ad4a9` | `release/v1` @ `acb856d` | I (auth half) |
| #123 | Lane AG proof batches part 2 | `7d0f3ab` | `release/v1` @ `acb856d` | cross-reference only (fenced) |
| #124 | Fix landing walkthrough video cut off on small screens | `fb67ada` | `release/v1` @ `acb856d` | J |
| #125 | Lane AE code-health / dead-code quarantine audit + guard tests | `d7f591c` | `release/v1` @ `acb856d` | J (fills part-2 H intake) |
| #126 | Lane AF test/CI health — timeout tiers, worker cap, config guard | `09dc387` | `release/v1` @ `acb856d` | J (fills part-2 H intake) |

Highest open PR at compile time: **#126**. Lanes still running at compile
time with **no open PR yet** — cron, merge-rehearsal, readme, n8n, closure,
supabase — are covered by the unfilled intake template at the end of this
document. Their rows **must** be filled from their PR bodies/checkpoints
before they merge; an unassigned PR stops proof planning (part 1 rule),
it does not get guessed rows.

Test evidence already in the PR bodies (not re-run here, no build in this
lane): #121 `tests/attachments.test.ts` 47/47, scoped typecheck clean, full
`tsc` OOM-killed under parallel lanes; #122 auth-flow 32 + auth-recovery 10
+ hardening-routes 86 = 128 passing (fake Supabase only), full `tsc` owed in
the merge queue; #124 affected tests only, CI `verify` is the gate, local
run flagged execution-risk and not run; #125 guard tests 14/14; #126 guard
8/8, outreach-sequence + guard 17/17, registry-sync rerun had no timeout
failure before a shared-box OOM kill. Full suite + full typecheck run once
on the merged tip per Lane G #99, not per lane.

## Rules inherited from parts 1–2 (not restated in full)

- **Precondition:** merged tip SHA = deployed production SHA on
  scopeiron.ca before any row runs. Preview deployments are not proof.
  If production is not the merged tip, stop — do not run rows against a
  stale deploy and call it proof.
- **Evidence:** every row files desktop + phone screenshots using part 1's
  evidence-pack naming; the Screenshot column below gives the row suffix.
  Screenshots must not show secrets, tokens, signed-link URLs, or personal
  contact details. Redact before filing if a URL bar captures a token.
- **Proof data:** only Kyle's own test account/company and test records
  created for proof. Every record created gets a wipe step in its row and
  is inventoried for the final wipe. **All proof/test data is wiped and
  dashboard-zero verified before any outreach or sending to people.**
- **Checklists:** update the verification and maximum-potential checklists
  only on filed evidence. Kyle's own complete-build checklist is his
  alone — never touched, never checked by the agent.
- **Guardrails:** no email/Stripe sending beyond the auth emails Batch I
  explicitly sends to Kyle's own test addresses; no secrets in evidence;
  no personal email/phone published anywhere (public support address is
  support@scopeiron.ca); outreach sending stays disabled — Batch I/J
  change nothing about the seed-proof gate in part 1 Batch D.
- **Pricing copy check (auth rows):** $299 CAD/month, 7-day trial, no
  credit card, never "plus tax", four trades only (electrical, plumbing,
  HVAC, general carpenter).

## Sequencing

1. Merge queue + one production deploy of the merged tip (Lane G #99 final
   full suite on that tip; Lane AA merge playbook governs order).
2. **Batch I auth half first** — it creates the fresh test account/company
   the attachments half then uses, so one wipe at the end clears both.
   If an existing proof company from Batches A–E is still alive and
   inventoried, attachments may run there instead; do not create a second
   test company without inventorying it.
3. **Batch I attachments half** signed-in as that test company owner,
   plus the lower-rank and other-company rows (needs a second test user /
   second test company — both inventoried and wiped).
4. **Batch J** any time after deploy: #124 is public/signed-out, #125/#126
   are docs/CI verification with no production behaviour to prove.
5. Final wipe + dashboard-zero verification (part 1 sequence), then
   sign-off below. Outreach remains gated on that wipe.

---

## Batch I — attachments (#121) + auth/account recovery (#122)

### I-A. Auth / account recovery (#122, head `94ad4a9`)

Signed-out, Kyle's own fresh test email addresses only. Two test addresses
minimum: one that completes signup, one left unconfirmed for the
enumeration rows. Both accounts and any company created are wiped at the
end (row I-A12).

| # | Route | Action | Expected | Screenshot | Wipe |
| --- | --- | --- | --- | --- | --- |
| I-A1 | `/signup` | Sign up fresh test email, password ≥10 chars | Check-email screen with conditional copy ("If this address can be registered…"), never claiming an email was sent unconditionally; trial truth visible: 7 days, full access, no credit card, then $299 CAD/month, four trades named, no "plus tax"; password rule shown | `I-A1-desktop`, `I-A1-phone` | Account inventoried for I-A12 |
| I-A2 | `/signup` (check-email screen) | Tap "send it again" immediately, then wait | Visible 60s cooldown counting down from the first send; no instant double-send; after cooldown, resend works and restarts cooldown | `I-A2-desktop`, `I-A2-phone` | — |
| I-A3 | Confirmation email link → `/auth/confirm` | Open the link once (GET only, do not continue), close, open again, then Continue | First open lands on confirm interstitial and does **not** spend the token; second open still valid; Continue completes confirmation → onboarding | `I-A3-desktop`, `I-A3-phone` (confirm page; redact token in URL bar) | — |
| I-A4 | Signed-in app, then browser restart | Close and reopen the browser after I-A3 | Still signed in (session cookie carries maxAge/sameSite; not a browser-session-only cookie) | `I-A4-desktop` | — |
| I-A5 | Sign out → `/login` | Sign out via the app | Lands on `/login` with signed-out notice copy (whitelisted code, no raw internals) | `I-A5-desktop`, `I-A5-phone` | — |
| I-A6 | `/login` | Three attempts: (a) real test email + wrong password, (b) unknown email, (c) unconfirmed test email + its password | All three show the **identical** failure message; nothing reveals which case it was; no raw provider error text | `I-A6a/b/c-desktop` (three shots, same copy) | Unconfirmed account inventoried for I-A12 |
| I-A7 | `/login` | Use "Email me a new confirmation link" for the unconfirmed test email | Conditional notice (confirms nothing about the address), 60s cooldown visible, support@scopeiron.ca shown as written contact | `I-A7-desktop`, `I-A7-phone` | — |
| I-A8 | `/signup` | Sign up again with the already-registered test email from I-A1 | Same conditional check-email screen as a brand-new signup; never "User already registered" or any confirmation the account exists | `I-A8-desktop` | — |
| I-A9 | Deep link → `/login` → `/reset-password` → email link → `/auth/confirm` → `/update-password` | Signed out, visit a job/record URL (redirected to login with destination), request password reset, open email link (GET), Continue, set new password (try a mismatch and a <10-char password first) | Login says sign in to continue; reset send shows cooldown; link lands on confirm page unspent; password rule shown, mismatch warned live, short password refused; after save, lands back on the original job/record destination | `I-A9-desktop`, `I-A9-phone` (redact tokens) | Test record/job inventoried if created |
| I-A10 | Reuse I-A9 reset link; crafted URLs | (a) Open the spent reset link again. (b) Visit `/login?error=Call%20me`. (c) Visit `/login?next=//evil.example` and `/login?next=/login`, sign in | (a) `link_expired` copy with recovery options, no internals. (b) No reflected "Call me" text anywhere. (c) Lands on dashboard both times — never off-site, never looping | `I-A10a/b/c-desktop` | — |
| I-A11 | Invite test teammate → invite email link → `/auth/confirm` | Invite a second test address; open invite link GET-only first (scanner-style pre-open), then Continue and choose password | Pre-open does not burn the invite; confirm page copy is invite-specific; password choice → onboarding; teammate visible in company at invited rank | `I-A11-desktop`, `I-A11-phone` (redact token) | Teammate account inventoried for I-A12; reuse as lower-rank user in I-B8 if rank fits |
| I-A12 | Phone width, `/login` + `/signup`; then wipe | On phone: focus email/password fields, toggle show/hide password, trigger an error. Then wipe: delete test company data, test accounts (confirmed, unconfirmed, teammate) per part 1 wipe sequence | No iOS input zoom (16px inputs), show/hide works with pressed state, error is announced and focused, tap targets usable. After wipe: dashboard zero, test accounts cannot sign in | `I-A12-phone`, `I-A12-wipe-desktop` | **This row is the wipe for I-A1–I-A11** (run after I-B if sharing the company) |

**Flags carried from #122 — verify or explicitly carry, do not silently
pass:**

- **Production Supabase dashboard settings are not in git.** Before I-A1,
  Kyle (or operator with dashboard access) checks by hand: password
  minimum = 10 (config.toml now says 10; dashboard may still allow 6) and
  email confirmations enabled (local config has
  `enable_confirmations=false` while signup copy assumes a confirmation
  email). Record the observed values in the evidence pack (values only, no
  keys/secrets in screenshots). If the dashboard minimum is still 6, I-A9's
  short-password refusal proves only the form rule — say so in sign-off.
- **Middleware session-expired reason code** is #103's partition, not in
  #122: an expired session redirecting to `/login?next=…` cannot yet be
  distinguished from a first-visit deep link. Do not claim "session
  expired" copy is proven; I-A9 proves destination preservation only.
- **Sign-out CSRF origin check** and cookie attributes beyond I-A4's
  restart test are unit-test-proven only (128 tests); no UI row can prove
  them. Sign-off must list them as test-proven, not production-proven.
- Rate-limit honesty ("Nothing was sent just now" + server-named wait) is
  proven only if a real 429 is hit during I-A2/I-A7 hammering; do not
  hammer production auth to force one. If not observed, mark test-proven.

### I-B. Attachments / file storage (#121, head `133be3a`)

Signed-in as the Batch I test company. Real files only: a real PDF, PNG,
DWG, and TXT prepared in advance, plus one renamed-program fixture (e.g. an
executable renamed `.pdf`) and one duplicate. Attach surfaces are the
modules that support attachments today: drawings, documents, site vault.
Create one test record per surface; inventory every file for wipe.
**Never claim virus scanning** — #121 verifies format/magic bytes only;
DOCX/XLSX internals are uninspected and EXIF/GPS is retained (documented
in `docs/attachments.md`).

| # | Route | Action | Expected | Screenshot | Wipe |
| --- | --- | --- | --- | --- | --- |
| I-B1 | Drawing record (attachments) | Attach real PDF, then real PNG, then real DWG | All three record with correct name/size/type; list survives page reload | `I-B1-desktop`, `I-B1-phone` | Files + drawing inventoried |
| I-B2 | Document record (attachments) | Attach real PDF | Records correctly; survives reload | `I-B2-desktop` | File + document inventoried |
| I-B3 | Site vault item (attachments) | Attach real PDF | Records correctly; survives reload; vault visibility rules unchanged | `I-B3-desktop` | File + vault item inventoried |
| I-B4 | Drawing record | Attach the renamed program (`.pdf` name, executable bytes) | Refused with a clear error; **not** in the attachment list after reload; operator confirms the object is gone from storage (bucket listing by name only — no signed URLs or keys in evidence) | `I-B4-desktop`, `I-B4-phone` | Nothing to wipe if refusal is clean; if an orphan object remains, record it as a stop-criteria failure and remove it in the wipe |
| I-B5 | Drawing record | Attach the same PDF (same name + size) a second time | Server refuses as duplicate (409-class error copy); only one copy listed after reload | `I-B5-desktop` | — |
| I-B6 | Attachment open/download (from I-B1/I-B2) | Open the PDF, open the PNG, attach and open a real TXT | PDF renders inline; PNG renders inline; TXT **downloads** under its own name instead of rendering inline (same forced-download class: CSV/DWG/DXF/DOCX/XLSX) | `I-B6-pdf-desktop`, `I-B6-txt-desktop`, `I-B6-phone` | TXT inventoried |
| I-B7 | Drawing record | Delete one attachment; reload; try its old open link | Row gone after reload; old signed link no longer serves the file (allow for the 300s signed-link window — wait it out or record the wait as unproven); no error state left in list | `I-B7-desktop` | Deleted file struck from inventory |
| I-B8 | Site vault item, as lower-rank test user (I-A11 teammate if rank is below vault access) | Sign in as lower-rank user; try to open the I-B3 vault attachment (direct link and via UI/search) | Cannot open it; no file name/content leaked in search results for that rank | `I-B8-desktop`, `I-B8-phone` | — |
| I-B9 | Second test company | Sign in as a different company's user; try to open I-B1 attachment by direct link | Refused/not found; no cross-company access | `I-B9-desktop` | Second company + user inventoried for wipe |
| I-B10 | Company settings / logo | Upload a normal logo image; then attempt an oversized-dimension image (>25 MP) as logo | Normal logo saves and displays; oversized image refused with clear copy; previous logo unchanged | `I-B10-desktop`, `I-B10-phone` | Logo removed / test company wiped in I-A12 |

**Honest limits carried from #121 — sign-off must not overclaim:**

- No virus scanning; format check ≠ safe file. No per-company storage
  quota (25 MB/file × 100/record; company unbounded — needs a DB
  aggregate/trigger, parked DB lane). Duplicate check has no DB
  uniqueness (simultaneous uploads can both land — I-B5 proves the
  sequential case only). No orphan sweep. Signed links are bearer links
  for 300s. EXIF/GPS retained. CSV formula injection not rewritten.
- **Flagged adoption, not in #121:** company closure does not empty the
  `attachments` bucket (closure covers job-photos + company-logos only) —
  closing a company leaves drawings/documents/vault files in storage.
  This is the closure lane's intake row below; until it lands, the I-A12
  wipe must delete attachment files explicitly (I-B inventory) **before**
  any company closure/deletion, and verify the bucket folder is empty.
- Job photos have no server byte check and 3,600s signed links — not
  proven by this batch; do not claim photo uploads are byte-verified.
- Image-bomb caps (200 MP / 100k px per side on attachments) and
  name-disguise stripping (bidi/zero-width marks, Windows device names)
  are unit-test-proven (47/47); I-B10 proves only the logo cap in
  production. Mark the rest test-proven in sign-off.

---

## Batch J — newer PRs intake (#124, #125, #126)

### J-A. Landing walkthrough video (#124, head `fb67ada`)

Public/signed-out. Kyle reported the second (walkthrough) video cut off by
the screen; the fix makes the grid shrink below the video's intrinsic
1280px width, whole frame visible (`object-contain`, never cropped),
poster fallback same treatment.

| # | Route | Action | Expected | Screenshot | Wipe |
| --- | --- | --- | --- | --- | --- |
| J-A1 | `/` landing, phone width (~390px) | Scroll to walkthrough video section | Whole video frame visible, nothing cut off at either edge, no horizontal page scroll | `J-A1-phone` | — |
| J-A2 | `/` landing, small tablet / narrow desktop (~768px and ~1024px) | Same section at both widths | Whole frame visible at both widths; chapter list not overflowing | `J-A2-tablet`, `J-A2-narrow-desktop` | — |
| J-A3 | `/` landing, desktop | Play/pause walkthrough; check poster fallback state before play | Video plays, poster/fallback not cropped, layout unchanged from before the fix at desktop width | `J-A3-desktop` | — |
| J-A4 | `/` landing, phone width | Check first (hero) video and page edges top to bottom | No regression: hero video whole, no section causes horizontal scroll | `J-A4-phone` | — |

Note: #124's local test run was flagged execution-risk and not run; CI
`verify` on the merged tip is the test gate. J-A rows are the production
proof; do not sign off on preview deployment screenshots.

### J-B. Code-health audit (#125, head `d7f591c`) — docs/tests only

No app behaviour changed, nothing deleted. There is **no signed-in
production proof** for this PR; proof is document + guard verification.
Do not sign off any cleanup as done — the cleanup order in
`docs/code-health.md` is queued work, not landed work.

| # | Route | Action | Expected | Screenshot | Wipe |
| --- | --- | --- | --- | --- | --- |
| J-B1 | Repo: `docs/code-health.md` on merged tip | Read inventory/classification/cleanup order against merged tree | Doc present; headline numbers still true or deltas noted (967/1,743 `.next-test/` artifacts, dead trio `lib/assistant-system-prompt.ts` + `lib/is-public.ts` + `lib/assistant-provider.ts`, outreach JSON coupling) | n/a (record commit SHA in evidence) | — |
| J-B2 | CI on merged tip | Confirm `tests/code-health-guards.test.ts` ran in final full suite | 14/14 guard tests pass on merged tip (not just lane head) | CI run link/ID in evidence | — |
| J-B3 | Repo: `README.md` / `STATUS.md` / `LAUNCH_LISTINGS.md` | Check trial claims | Known-stale 14-day trial claims are **still present** until cleanup step 4 / readme lane fixes them — record as carried gap, not as fixed; live truth is 7-day | n/a | — |
| J-B4 | Cleanup queue | Confirm cleanup steps are tracked, in doc order, none silently done | Order stands: 1 `.next-test/**` + gitignore, 2 dead trio + its test (coordinate #97), 3 root sweep, 4 trial-claim fix, 5 marketing/sales/outreach fate with #103, 6 history rewrite only with separate explicit Kyle approval | n/a | — |

### J-C. Test/CI health (#126, head `09dc387`) — config/docs/guard only

No app/lib code; required check names `verify`/`secrets` untouched. The
`ci.yml` half is **blocked**: snapshot push including
`.github/workflows/ci.yml` failed 403 (GitHub App lacks workflows
permission); the exact patch is in the PR body. `docs/ci.md` describes
that patch as intended state — it is not live until applied.

| # | Route | Action | Expected | Screenshot | Wipe |
| --- | --- | --- | --- | --- | --- |
| J-C1 | GitHub Actions, merged tip | Final full-suite run (Lane G #99 gate) with per-file durations | `verify` + `secrets` green under those exact names; no test skipped/weakened; registry-sync completes without the old 5s-default false timeout, on an unloaded runner | CI run link/ID + duration summary in evidence | — |
| J-C2 | Repo: `vitest.config.ts`, `tests/ci-config-guard.test.ts` on merged tip | Confirm timeout tiers (60s test / 120s hook), worker cap env, guard present | Guard 8/8 in final run; config matches PR body | n/a (commit SHA) | — |
| J-C3 | `.github/workflows/ci.yml` | **Gate:** patch from #126 body applied by Kyle or a workflows-permitted route before/with merge — or `docs/ci.md` trimmed to match reality | One of the two is true before sign-off; if applied: push triggers only on `release/v1`+`main`, PR concurrency cancels superseded runs, Next/tsbuildinfo cache present, job ids unchanged, audit comment refreshed (next 15.5.29). If not applied: docs no longer claim it | Actions run showing single (not double) verify per PR commit, if applied | — |
| J-C4 | CI audit step | Recheck `continue-on-error` on dependency audit | Either dropped because audit passes, or kept with the refreshed reason recorded — not silently carried | CI run link in evidence | — |

Do not matrix-shard `verify` (renames required checks). Structural fix if
verify time bites (template-DB clone instead of migration replay) is its
own future lane, not a Batch J row.

---

## Unfilled intake — lanes running at compile time, no PR yet

Fill one block per PR from its body + checkpoint comment **before merge**.
Until filled, the PR is unassigned and proof planning stops for it
(part 1 rule). Copy the table shape from Batch I/J: every row route /
action / expected / screenshot / wipe, plus flags and honest limits.

| Lane | PR | Head | Rows filled from body/checkpoint? | Lane-specific proof cautions |
| --- | --- | --- | --- | --- |
| cron | — | — | **No — unfilled** | Prove schedule/trigger behaviour without sending anything to people; outreach sending stays disabled and the 30-day own-inbox seed gate (part 1 Batch D) is not bypassed by a cron proof; no secret values in evidence (names only) |
| merge-rehearsal | — | — | **No — unfilled** | Rehearsal only: no merge to `release/v1`, no production deploy claimed as proof; record rehearsed order/conflicts against Lane AA playbook + #99 final-run gate |
| readme | — | — | **No — unfilled** | Docs only: every claim checked against live truth ($299 CAD/month, 7-day trial, no credit card, never "plus tax", four trades, support@scopeiron.ca, no personal contact, no demo/call promises); fixes the stale 14-day claims flagged in J-B3 if in scope — verify, don't assume |
| n8n | — | — | **No — unfilled** | No webhook/event proof against real customers; test events only to Kyle's own endpoints/inbox; no credentials or webhook secrets in evidence; sending guardrails unchanged |
| closure | — | — | **No — unfilled** | Must answer #121's flag: does company closure now empty the `attachments` bucket (drawings/documents/vault), not just job-photos + company-logos? Proof uses a throwaway test company only, files inventoried before closure, bucket verified empty after, signed/locked records handled per wipe plan; irreversible — backup first |
| supabase | — | — | **No — unfilled** | Any migration follows part 2 Batch F rules: Kyle explicit apply-approval per migration, fresh backup, apply one at a time, read-only verify queries, rollback named; dashboard-only settings (password minimum, confirmations — see I-A flags) recorded as observed values, no keys in evidence |

## Known gaps carried into sign-off (from PR bodies, not new findings)

1. #121: no virus scan, no per-company quota, EXIF retained, duplicate
   race without DB uniqueness, no orphan sweep, job photos not
   byte-checked, closure leaves attachments bucket (closure intake).
2. #122: dashboard password minimum + confirmations unverified from git;
   middleware session-expired reason code owed by #103; full `tsc` owed
   in merge queue.
3. #124: local tests not run (execution-risk flag); CI is the gate.
4. #125: all cleanup queued, none landed; stale 14-day trial claims live
   in README/STATUS/LAUNCH_LISTINGS until fixed; history rewrite needs
   separate explicit Kyle approval (contact/prospect lists in history —
   do not rewrite, force-push, or change repo privacy without it).
5. #126: `ci.yml` patch blocked on workflows permission; `docs/ci.md`
   describes intended, not live, state until J-C3 gate clears;
   registry-sync full rerun owed unloaded at final gate.
6. Cron / merge-rehearsal / readme / n8n / closure / supabase lanes: no
   PR at compile time, intake unfilled above.

## Stop / fix criteria

Stop the batch and file a failure (do not continue rows, do not sign off)
if any of these occur; fix on a new lane PR, re-merge, re-deploy, re-run
the failed row plus its neighbours:

- Deployed production SHA ≠ merged tip SHA at batch start.
- Any enumeration leak in I-A6/I-A8 (messages differ, existence confirmed),
  any reflected text in I-A10b, or any off-site/looping redirect in I-A10c.
- A confirmation/invite/reset link is spent by a GET-only open (I-A3,
  I-A9, I-A11) — scanner-burn regression.
- Renamed program attaches successfully, or is refused but its object
  remains in storage (I-B4); TXT/CSV-class file renders inline (I-B6);
  lower-rank or other-company user opens a file (I-B8/I-B9).
- Landing video still cropped or page scrolls horizontally at phone
  width (J-A1/J-A4).
- `verify`/`secrets` renamed, a test skipped/weakened to pass, or the
  final full suite not run on the merged tip (J-C1).
- Proof data cannot be fully wiped, or dashboard-zero cannot be verified
  — outreach stays blocked until it can. Signed/locked proof records
  that UI delete cannot clear follow the scoped, backed-up cleanup in
  the wipe plan; never force-delete production data outside it.
- Any row would require sending email/Stripe charges to anyone other
  than Kyle's own test addresses, publishing personal contact details,
  or exposing a secret in evidence. Stop and escalate instead.

## Sign-off

| Batch | PRs | Rows run | Evidence filed (desktop+phone) | Wipe verified | Signed off by / date |
| --- | --- | --- | --- | --- | --- |
| I-A auth | #122 | I-A1–I-A12 | ☐ | ☐ (I-A12) | |
| I-B attachments | #121 | I-B1–I-B10 | ☐ | ☐ (inventory + bucket empty) | |
| J-A landing video | #124 | J-A1–J-A4 | ☐ | n/a | |
| J-B code health | #125 | J-B1–J-B4 | ☐ (SHA + CI run) | n/a | |
| J-C CI health | #126 | J-C1–J-C4 | ☐ (CI run) | n/a | |
| Intake lanes | cron / merge-rehearsal / readme / n8n / closure / supabase | unfilled | ☐ | ☐ | |

Sign-off notes must state, per batch, which items are production-proven
vs test-proven only (I-A CSRF/cookie/rate-limit items, I-B image-bomb and
name-disguise items), the observed Supabase dashboard values, and every
carried gap above that remains open. Kyle's own complete-build checklist
is updated by Kyle only, after he confirms on scopeiron.ca.

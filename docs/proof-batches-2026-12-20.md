# Signed-in proof batches / evidence pack — 2026-12-20 lane PRs

Lane AC (docs/scripts only). Compiled 2026-12-20 from the open lane PR
bodies + checkpoint comments on `kingzy4085-alt/tradequote-pro-saas`
(base `release/v1` @ `acb856d`, production still `6d8587f` at compile
time, Vercel daily deployment limit blocking production). Nothing in this
doc is proof. It is the runbook that turns "merged in git" into "proven
live" once the batch merge + one production deploy lands.

Cross-references (not duplicated here): Lane G #99
`docs/end-to-end-final-run-checklist.md` (final full-suite run once on the
merged tip, batch-merge order, seed gate) and the Lane AA merge playbook
(workspace file, merge mechanics). This doc owns only: what to click
signed-in, what must be seen, what to screenshot, and what to wipe.

Regenerate the PR→batch manifest offline any time the open list changes:

```bash
node scripts/proof-manifest.ts prs.json        # saved list_pull_requests JSON
node scripts/proof-manifest.ts prs.json --json
```

Exit 3 = an open PR landed in no batch. Assign it here first; never guess
a batch mid-proof, and never drop a PR from the manifest to make it pass.

## Rules that govern every batch (Kyle)

1. A module/lane is checked **only after signed-in production proof on
   scopeiron.ca + screenshot, desktop and phone width (~390px)**.
   Preview deploys, CI green, and merged-in-git are not proof.
2. **Affected tests only** while building; the **final full suite runs
   once** on the merged tip (Lane G #99 checklist), before/at the batch
   deploy — not per batch here.
3. **All proof/test data is wiped before any outreach/sending**, and the
   wipe is verified (dashboard zero, §Wipe). No batch is "done" if its
   proof rows are still sitting in Kyle's company.
4. Own-inbox / own-company proof only. No prospect or client email, no
   live Stripe payment, no personal email/phone anywhere in screenshots
   or records (public support is `support@scopeiron.ca`).
5. Faceless/async/self-serve: nothing here needs a call, video, or face.

## Preconditions — do not start Batch A until all are true

- [ ] Batch merge done per Lane AA playbook + Lane G #99 order; branch
      protection untouched; `release/v1` tip recorded here: `_______`
- [ ] Final full suite run once on that tip (Lane G), result recorded.
- [ ] **One** production deploy of that tip is READY and scopeiron.ca
      serves it (record deployed SHA: `_______`). If production SHA ≠
      merged tip, stop — proof against the wrong build is worthless.
- [ ] Signed in as Kyle (owner). Crew/electrician + admin test logins
      ready for the role steps (B1.4, B2/D/E role rows); if a role login
      does not exist, mark those rows BLOCKED, do not fake them as owner.
- [ ] Phone (real device preferred) or 390px device toolbar, signed in.
- [ ] Evidence folder ready (naming below). Screenshots show the URL/
      route and the record name; crop out anything personal.
- [ ] Proof-data naming: every record created starts `PROOF-1220-`
      (e.g. `PROOF-1220-Client`, `PROOF-1220-Project`) so the wipe can
      find it by search. Log each created record in the inventory (§Wipe)
      **as you create it**, not from memory at the end.
- [ ] Outreach `sending_enabled` still **off**; seed not yet run (Batch D
      runs it in order, last).

### Evidence pack naming

`proof-2026-12-20/<batch><step>-<pr>-<desktop|phone>-<slug>.png`
e.g. `proof-2026-12-20/A3-94-desktop-invoice-guard.png`. One screenshot
per table row minimum; refusal/error rows screenshot the refusal message,
not just the happy path. Keep the manifest output + this doc with the
screenshots so Kyle can match claim → picture without asking.

### How to run a batch

Work top to bottom; later rows reuse records from earlier rows/batches
(that is the point — one proof company, built up once, wiped once).
Each row: **Route → Action → Expected**. Screenshot column says what the
picture must show. Wipe column says the row's cleanup; `inventory` =
leave it, it is wiped in the final wipe; `delete now` = remove before
moving on. A row passes only if Expected is seen **after a reload**
(save/reload, not just optimistic UI) unless the row says otherwise.

## Batch A — Money / controls / resources / header
PRs #94 (money), #84 (controls-2), #91 + #93 (resources), #89 (header).
Creates the proof client/project/money chain Batches B/D/E reuse.

| # | Route | Action | Expected | Screenshot | Wipe |
|---|---|---|---|---|---|
| A0 | `/` signed in, desktop + phone | Look at header/sidebar (#89) | Logo never overlaps alerts bell; wordmark truncates, bell+search fully tappable on phone | Both widths, header close-up | — |
| A1 | `/crm`, `/projects` | Create `PROOF-1220-Client` + `PROOF-1220-Project` (SK, contract value set) | Both save, reload, appear in lists + project hub | Desktop project hub | inventory |
| A2 | `/estimates` → proposal | Estimate with priced lines → Create proposal → send/share to own test inbox only | Totals carry through; share link opens signed-out (full portal proof is D3) | Desktop estimate + proposal | inventory |
| A3 | `/invoices`, `/change-orders`, `/progress-billing`, `/receivables` (#94) | Try to jump a Draft invoice straight to Paid via status picker/API-shaped edit; approve CO; create draw; part-pay invoice | Jump refused in plain words; workflow buttons are the only path; draw/invoice/receivable figures reconcile; part-payment leaves correct balance + overdue count behaviour (see B4) | Refusal + reconciled figures, desktop + phone invoice | inventory (locked/sent rows: final wipe) |
| A4 | `/payables`, `/purchase-orders`, `/vendors`, `/sub-compliance`, `/job-costing` (#94) | PO Draft→Issued, bill To Approve→Approved→Paid, reopen paid bill with reason, vendor Preferred with lapsed paperwork | Create-start guards hold (no PO born Issued, no bill born Approved); reopen demands reason; lapsed-paperwork Preferred refused; cross-links bill↔PO/vendor, job-costing↔money lists land filtered to the job | Guards + one cross-link landing, desktop | inventory |
| A5 | `/rfis`, `/submittals`, `/drawings`, `/documents`, `/site-vault`, `/commissioning`, `/cable-testing`, `/quality-control`, `/non-conformance`, `/punch-list` (deficiencies), `/warranty`, `/rfq`, `/rfp` (#84) | On 3–4 registers (min. RFI, drawing, deficiency, warranty): create `PROOF-1220-` record, open `?view=attention`, use template where offered, try past-dated chase/visit | "Needs attention" chip + view flag stuck/failed/missing-evidence records; record facts read true; past-dated guarded step refused; templates exist for drawings/documents/vault/deficiencies/warranty/RFQ/bid + plumbing/HVAC/carpenter where added | Attention view + one refusal, desktop + phone register | delete now (disposable) or inventory if locked |
| A6 | Global search (Ctrl+K) (#84) | Search a deficiency severity / NCR disposition / vault confidentiality value | Select-field values match; Site Vault results PM-only (absent as crew if login available) | Search results | — |
| A7 | `/hiring`, `/equipment`, `/equipment-rentals`, `/fleet`, `/maintenance`, `/warehouse-inventory` (#91) | One record each: try past interview/offer, $0 wage, rental return before start, future call-off, fleet whole-km violation, warehouse write-off + reorder point | Each guard refuses with reason; valid saves reload; findings (shop-late, stale pickup, never-counted…) appear where seeded | Two refusals + findings, desktop + phone one register | delete now |
| A8 | Same registers (#93 server layer) | Equipment On Site with no location; rental On Rent $0/no supplier; duplicate asset tag/serial, fleet unit/plate, warehouse SKU (case-varied); fleet odometer backwards | Server refuses each (reload to confirm nothing saved); duplicate identity refused case-insensitively; legacy unrelated edit still saves | Refusals, desktop | delete now |
| A9 | Print view of proposal/invoice (#89) | Print-preview a document | Watermark clearly visible in print, not faint/invisible; no header clipping | Print preview | — |

Batch A pass = A0–A9 seen live. Money figures from A3 are the reference
numbers for B4 (dashboard), D3 (portal totals), E2 (exports).

## Batch B — AI / calculators / calendar / dashboard
PRs #97 (AI), #102 (calc core), #100 (calendar), #107 (dashboard/search).

| # | Route | Action | Expected | Screenshot | Wipe |
|---|---|---|---|---|---|
| B1 | `/assistant` (#97) | Ask: "Which of our estimates are still in draft?"; "Price a 200 A service upgrade in Calgary"; "What size copper for a 60 A subpanel 40 m away?"; Ontario labour chip; 600 V MCC clearance chip | Each answers in-app (no "busy"); Ontario labelled Ontario (not company province); code answer claims **no web search**, carries AHJ caveat; usage line shows used/limit | Each answer, desktop + phone one | — (history clears itself; no records) |
| B2 | `/assistant` (#97) | Long-answer question then follow-up; reload; Stop mid-answer → Try again; Copy answer | No 400 on follow-up; history restored after reload; retry/copy work | Reloaded history | — |
| B3 | `/assistant` as crew (#97) | Costing question + records question | Costing refused/unpriced; records limited to role | Refusal | — |
| B4 | `/` dashboard + Ctrl+K + `/alerts` (#107) | Search exact invoice number (with newer near-misses), two-word `client number`, phone digits unpunctuated, fleet unit / warehouse SKU / receivable client; repeat as electrician. Check dashboard receivables overdue vs outstanding vs A3 part-payment; punch count incl. Ready for Review; alerts bell order + snooze/dismiss + module-filter clear | Exact hit first; multi-word + phone match; newly covered modules found as owner, **no finance/people groups as crew**; dashboard reconciles with A3; no dollar figures as crew; undated critical tops its alert group | Search + dashboard + alerts, desktop + phone dashboard | — |
| B5 | Calculators in estimate + `/tools/*` (#102) | Drywall calc; plumbing calc disclaimer; deck-framing; conductor-size empty takeoff; estimate with a $0 line → Create proposal; $0 estimate → Create proposal | "Labour only" (not Price pending); plumbing disclaimer has **no CEC**; deck-framing shows price-pending count; conductor-size explains empty takeoff/Add disabled; $0-line estimate prompts naming the lines; $0 estimate blocked with reason | Each state, desktop + phone one calc | delete now (throwaway estimates) |
| B6 | `/calendar` Month/Week/Day/Agenda (#100) | Seed/observe overdue + due-today items (A3 invoice, A5/A7 dates); tap summary chips; project filter; search filter; open signed tailgate item; phone: month badge, day sheet quick-add Book crew | Overdue/today labels + counts correct for loaded range; chips filter; filters survive view/date navigation; signed tailgate shows Completed; phone overdue badge visible; crew booking prefills start **and** end that day | Desktop 4 views (min. Month+Agenda) + phone month/day-sheet | delete now (seeded items) |

Only after B1–B3 pass may the verification checklist's
"AI Assistant tools wiring" box be checked (§Checklists).

## Batch C — People / landing / help / mobile
PRs #98 (people), #103 (landing/SEO), #105 (help), #106 (mobile/PWA).
Signed-out rows first (clean profile), then signed-in.

| # | Route | Action | Expected | Screenshot | Wipe |
|---|---|---|---|---|---|
| C1 | Signed out: `/plumbing`, `/hvac`, `/general-carpenter`, `/pricing`, `/free-calculators`, one job page, one `/tools/*` page (#103) | Load each; check trial CTA; view-source canonical/OG on one trade page; `/sitemap.xml`, `/robots.txt` | All render; four trades balanced (not electrical-led); sample prices dated + labelled, permit/utility excluded; CTA "$299 CAD/mo, 7 days, no credit card", never "plus tax", no phone/demo CTA; sitemap/robots list+allow new pages | Each trade page desktop + phone pricing (sticky CTA clears home indicator, no h-overflow) | — |
| C2 | Signed out `/support`, then signed-in `/help` (#105) | Search "proposal link", "holdback"; category chips phone width; open support mailto; keyboard-only pass | Ranked results filter correctly; async expectations up front (written only, no response-time promise); mailto to `support@scopeiron.ca` with subject+template body, warns never send passwords/card/links; in-app links open without sign-in bounce; visible focus | Support desktop + phone, help desktop | — (do not send the mail) |
| C3 | Dashboard sample-only state + `/crm/import` (#98) | First-win checklist on sample-only company; paste CSV: 1 clean client, 1 duplicate (phone as +1…), 1 bad-email row → Preview → Confirm → re-import same file | Sample labelled/deletable + Import link; preview saves nothing (list unchanged), rows ready/duplicate/problem with line numbers; confirm imports only clean row; re-import previews all duplicates, imports 0; nobody emailed | Preview + result, desktop | delete imported `PROOF-1220-` client now |
| C4 | `/crm`, `/projects`, Settings → Team (#98) | Near-duplicate/sample/bouncing-email findings; Planning project no start + backwards-dates project; expired invitation; invite own email; admin tries invite/promote admin; re-trigger starter sample | Findings/facts flag each, never auto-merge; expired reads expired + Clear (not pending); self-invite refused, no email sent; admin blocked, owner allowed; no second Sample estimate stacks | Findings + refusals, desktop + phone clients | fix dates / delete now |
| C5 | Phone signed-in: dashboard, estimates, record editor with checkboxes (#106) | Tap through; focus small-text field (iOS Safari if available); alerts bell first tap | Checkboxes square/tappable (not 48px-tall); no iOS focus zoom; bell shows Loading alerts briefly then panel, count updates | Phone editor + bell | — |
| C6 | Phone PWA (#106) | Airplane mode → reload → reconnect → Try again; Add to Home Screen / install prompt; long-press shortcuts | Offline page says nothing saved/queued, save did not reach server; Try again recovers; install name "Scope Iron", icon uncropped, screenshots in dialog (Android); shortcuts open Calculators + Pricing signed-out | Offline page + install dialog | remove installed app if unwanted |

## Batch D — Outreach seed / transactional email / client portal
PRs #101 (outreach), #109 (transactional email), #111 (portal).
**Order matters and D is last of the sending-adjacent work:** portal +
own-inbox email first, seed second, prospect sending never in this doc.
`sending_enabled` stays off throughout; flipping it is Kyle's explicit
separate say-so after the wipe.

| # | Route | Action | Expected | Screenshot | Wipe |
|---|---|---|---|---|---|
| D1 | Proposal email to own test inbox (#109) | Send A2 proposal email to Kyle's own test inbox; read it | Expiry line with real date in company timezone; "use the newest link" line; reply-to is company/support (never personal); plain-text part present; no "plus tax"/phone CTA | Inbox message (address cropped) | delete message optional |
| D2 | Trial email step to test-company owner inbox (#109) | Trigger one trial step to a test company owner inbox; check Brevo dashboard | Price/support/unsubscribe present and true ($299, 7-day, no card, nothing auto-charged); Brevo shows send from verified sender, SPF/DKIM aligned | Message + Brevo row | inventory (test company in wipe) |
| D3 | Portal share link signed-out, phone (#111) | Open A2-style test proposal link: sign with a dot/tap; sign properly → confirm step; reopen; answer again via API; second proposal decline with reason; third link revoke/expire | Dot refused; proper signature → confirm → recorded banner with **local** date; reopen shows accepted, no form; re-answer 409 already answered; decline recorded; revoked link = closed recovery page, tappable company contact, **no proposal details**; totals reconcile on screen vs A2 | Phone sign + recorded + closed pages | inventory (shares die in wipe; retest dead) |
| D4 | Outreach seed dry-run (#101 checkpoint steps 1–4) | Confirm prod SHA, `OUTREACH_ENABLED` effective, `sending_enabled=false`; apply canonical migration by hand only if Kyle/DB lane approves (optional for seed, required before reply storage); `POST /api/cron/outreach {seed:true,checkSender:true}`; `{scoreboard:true}` | `dryRun:true, blockers:[], senderVerified:true`, both own inboxes `would send`; scoreboard `seedReady:false, sendingEnabled:false, stuckProcessing:0`, counts 0. Any blocker: stop, fix cause, never flip switches to force it | API responses (no secrets in shot) | — |
| D5 | Outreach seed real, own inboxes only (#101 steps 5–7) | `{seed:true,dryRun:false}`; check both inboxes; unsubscribe in one; re-run seed; dry-run batch `{}` | Both `support@`/`hello@scopeiron.ca` `sent`, two `seed_test` log rows; arrival not spam, sender/address/unsubscribe correct; unsubscribed inbox returns `opted out`, other `sent`; batch dry-run `seedReady:true, sent:0`, wouldSend only consent-proven leads, `stuckProcessing:0` | Inboxes + responses | remove test opt-out before any future seed; seed proof expires in 30 days |
| D6 | Signed-in scopeiron.ca (#101) | Confirm production matches deployed SHA; sending still off | No prospect email sent at any point in Batch D | Dashboard | — |

## Batch E — Security / exports / price book / observability / analytics / formatting
PRs #104, #108, #110, #112, #114, #113. Mostly read-only; do E before
the wipe so exports/analytics include the A–D proof records, then wipe.

| # | Route | Action | Expected | Screenshot | Wipe |
|---|---|---|---|---|---|
| E1 | Settings → Company, Settings → Billing (#104) | Save valid profile; tax number `yes`; labour rate `99999`; open Billing with `?checkout=success` while trialing; Subscribe / Manage Billing (stop at Stripe page) | Field errors, no save on bad values; banner says no active subscription confirmed, status still Free trial (URL flag alone claims nothing); buttons reach `checkout.stripe.com`/`billing.stripe.com` only. **Do not complete a live payment** | Errors + banner, desktop | restore profile values |
| E2 | Role + public checks (#104) | As electrician/foreman open `/settings/billing`, `/settings/team`, PATCH `/api/company`; admin invite own email / invite admin; revoke pending invite; signed-out `/legal/privacy`, `/legal/terms`; response headers | Not-found/403 for crew; self/admin invite refused (owner can); revoke works; legal pages show `support@scopeiron.ca` only; COOP + X-Permitted-Cross-Domain-Policies present | Refusals + headers | revoke test invite |
| E3 | Settings → Account export + `/exports` (#108) | Owner: Download all company data, open JSON. Admin: both CSVs. Below-admin: nav + CSV routes; non-owner account export | JSON v2, `currency: CAD`, contract/labour/markup money present, **no token/token_hash/Stripe ids**, `exported_by: "company owner"`, filename = SK date; CSV CAD headers, cent amounts, Payments Recorded column, totals reconcile vs A3 (part-paid + hand-marked-Paid); empty company = header-only; below-admin/non-owner refused | Exports page + file headers (no client data beyond proof rows) | delete downloaded files after check |
| E4 | `/price-book` + estimate price-book panel (#110) | Read reference rows; save company price $0; save >50%-from-reference; remove it; API save mismatched unit; CSV import duplicate code and `"3,10"`; clean CSV lowercase catalog code; estimate panel precedence | Source + "checked 2026-11, … ago" + "Reference only, not a live supplier quote"; region named; four-trade filter; $0/deviation warnings; removal returns estimates to reference; unit mismatch 400; bad CSVs blocked with line numbers, nothing imported; lowercase saved upper-case and used; company > synced vendor > reference | Price book + warnings, desktop + phone | delete proof prices/imports now |
| E5 | Vendor-prices cron dry run (#110) | n8n workflow, still `dryRun`, incl. future-dated + EECOL-plumbing rows | Report accepted/rejected/outliers/warnings/duplicates, **written 0**; bad rows rejected. Never run live without a real supplier feed | Report | — |
| E6 | `/api/health` + error boundaries (#112) | `GET https://scopeiron.ca/api/health`; force app error boundary signed-in → Try again; portal link error path; (only with deploy approval) controlled Sentry test event; preview traces check | `200 {status:"ok",checks:{app:"ok",backend:"ok"}}`, monitor green — **do not break prod to prove degraded**; boundary plain-English + digest + `support@scopeiron.ca`, Try again recovers; portal error has **no Command Center button**; Sentry event has no email/UUID/token/query, environment production, release = deployed SHA; preview sends no traces | Health JSON + boundaries | resolve/delete test Sentry event |
| E7 | Funnel/scoreboard (#114, per `docs/funnel-scoreboard.md` on that branch) | Clean-profile tagged calculator visit (`utm_campaign=proof-1220` style slug); repeat visit; `?sip_self=1` self-marked visit; read scoreboard/activation JSON | Landing/started/completed increment **exactly once** under proof campaign; repeat/self-marked/bot-UA do not; activation = real cohort or `null` + reason (never fake zeros); no ids/addresses/names in JSON; splits sum to total | Scoreboard JSON (redact nothing—there should be nothing to redact) | proof events wiped in final wipe |
| E8 | Formatting spot-checks (#113) | Evening-SK record date on dashboard/module/print; due date viewed SK vs NL; empty vs real-zero money; credit line; phone field | Evening date stays that evening (not tomorrow); due date same day both provinces; empty `—`, real zero `$0.00`; credit `-$…`, never `-$0.00`; phone `(306) 555-0142` form. Note: call-site migrations flagged in `docs/formatting.md` may still show old formatting on unmigrated pages — log as gap, don't pass the row on helper tests alone | Desktop + phone | delete now |

## Proof-data inventory + wipe (after A–E screenshots, before any outreach)

Kyle's rule: **all** Muse proof/test data in his company is wiped before
sending to people. Several records are signed/locked/sent, so UI delete
alone will not clear them — this is a scoped, backed-up cleanup of
Kyle's own company only, never a database reset, and anything not
clearly proof data stays.

### Inventory (fill in during batches; pre-existing rows from 2026-12-20 proof)

- [ ] Pre-existing: "Muse calculator proof test - delete me" estimate
      ($11,749.65) + concrete-slab proof estimate ($5,079.00)
- [ ] Pre-existing: proposal from that estimate + live public share link
- [ ] Pre-existing: "Muse Proof Project — Cost, Billing & Holdback"
      ($100,000 / revised $102,310) + its test client
- [ ] Pre-existing: Change Order #2 (approved/locked, $2,310), draw
      ($26,000, 10% holdback), Invoice #1002 (sent, $28,310 / $2,831
      holdback) + receivable, PO-1001 + payable + vendor + sub-compliance
- [ ] Pre-existing: signed LOTO / Tailgate / Safety Inspection records;
      dashboard task/RFI/submittal proof rows
- [ ] Batch A: `PROOF-1220-Client/Project`, estimate, proposal+share,
      invoice/CO/draw/receivable, PO/bill/vendor (list numbers: ______)
- [ ] Batch B/C/D/E leftovers marked `inventory` above (list: ______)
- [ ] Funnel proof events (E7 campaign), seed `seed_test` log rows +
      test opt-out (D5 — seed rows are the 30-day seed proof; Kyle
      decides keep-vs-wipe, but prospect sending needs seed proof
      **valid**, so do not wipe seed proof and then send)
- [ ] Downloaded export files (E3) deleted from the proof machine

### Wipe sequence

1. Fresh checkpoint/backup of production data + repo bundle. Record it.
2. Export/list every record matching the inventory + search every module
   for `PROOF-1220`, `Muse`, `Proof`, `test`, `delete me`. Company-scoped
   only. Unclear row = stop and ask Kyle; never guess-delete.
3. Delete in dependency order: proposal/token → estimates →
   invoice/draw/receivable/payable/PO → change order → job-costing
   budget/other costs → project → client → signed safety records →
   remaining proof rows → funnel proof events.
4. **Dashboard-zero verification, signed in:** dashboard totals all $0,
   every module 0 records (or only real data Kyle confirms in writing),
   public proposal link returns dead/not-found (retest D3 link),
   setup-checklist state sane for a fresh company, search for the proof
   names returns nothing.
5. Screenshot the clean dashboard (desktop + phone) for Kyle.
6. Only then: outreach seed validity check (D4/D5 if expired), then
   Kyle's exact approval before any batch/prospect sending.

## Checklist update rules

- **Verification checklist** (Muse-maintained,
  `workspace/your_files/scope-iron-module-verification-checklist.md`):
  check a module/lane only when its batch rows pass signed-in on
  production with desktop+phone screenshots filed. "AI Assistant tools
  wiring" checks only after B1–B3. "Outreach seed" checks only after
  D4–D5. Note the deployed SHA + date beside each newly checked item.
- **Maximum-potential checklist** (Muse-maintained,
  `workspace/your_files/scope-iron-maximum-potential-checklist.md`):
  check only when the lane's depth rows above pass *and* no flagged
  call-site/gap from that PR body remains open for that module (e.g.
  #113 formatting call-sites, #114 dashboard denominator display).
  Verified-working ≠ maximum; when in doubt leave maximum unchecked and
  name the remaining gap.
- **Kyle's own complete-build checklist**
  (`workspace/your_files/scope-iron-complete-build-checklist.md`):
  **never touch, never check items.** Kyle checks only after confirming
  on scopeiron.ca himself. Send him the evidence pack; his confirmation
  is the gate, and confirmed items get locked per his checkpoint rule.
- A failed/blocked row updates nothing. Record FAIL/BLOCKED + screenshot
  in the evidence pack instead of quietly leaving the box unchecked with
  no trace.

## Stop / fix criteria

Stop the batch (and do not start the next) when any of these hit:

- Production SHA ≠ merged tip, or scopeiron.ca errors/5xx, or health
  (E6) is degraded. Proof against a broken/wrong build proves nothing.
- A guard that should refuse **saves** (money jump, duplicate identity,
  $0-wage hire, dot signature, self-invite, bad CSV import): data-
  integrity failure — screenshot, note record id, fix lane reopens.
- Money does not reconcile across A3 → B4 → D3 → E3 to the cent.
- Role leak: crew sees dollars/finance/people data anywhere (B3/B4/E2),
  or a personal email/phone appears on any public/portal/legal surface.
- Email would go to anyone but Kyle's own/test inboxes, a Stripe live
  payment would complete, or `sending_enabled` would flip. Hard stop,
  no exceptions for "just to prove it".
- Seed dry-run shows any blocker (D4). Fix the cause; never force it.
- Wipe finds a row that might be real data. Stop, ask Kyle.

Fix loop: failing row → owning lane PR/branch (or new fix PR on
`release/v1`), affected tests only, redeploy production once per fix
batch (conserve deployments), re-run **the failed row + its batch's
money/role rows**, new screenshot supersedes the old (keep both, dated).
Do not re-run whole batches for a copy fix; do re-run A3/B4/D3/E3
together for any money-math fix. Final full suite re-runs only if the
fix touches shared money/auth/RLS code (Lane G call).

## Known gaps carried into proof (from PR bodies — verify, don't assume)

- #97: daily AI allowance not refunded on provider failure/abort (needs
  DB migration); assistant tombstone files still need real deletion.
- #101: canonical outreach migration written, **not applied**; reply
  classification storage depends on it.
- #102: radiant-loop / deck-framing / heat-pump-backup honestly
  price-pending on defaults; conductor-size/box-fill no takeoff by design.
- #103: unpublished `marketing/`/`sales/` still claim 14-day trial/demo
  calls (quarantine-flagged; deletion needs normal commit + Kyle).
- #104: `sales/prospect-research.md` email patterns remain in the public
  repo; history-cleanup/private-repo decision is Kyle's, still owed.
- #106: `lang="en"` vs `en-CA`, slate-500 AA contrast sweep, table
  wrappers — flagged for owning lanes.
- #108: price-book/payroll CSV flags belong to those lanes; company JSON
  builds in memory (honest timeout, no partial file).
- #109: transactional bounce not flagged in-app; Brevo marketing
  blocklist vs later transactional mail must be verified before outreach;
  Supabase auth templates audited separately in dashboard.
- #110: no live supplier feed — vendor sync stays dry-run.
- #111: no invoice payment link / CO remote e-sign exists or is claimed.
- #113/#114: call-site migrations / dashboard denominator display owed
  by owning lanes; helper/scoreboard proof alone is not module proof.
- #84/#91: parked DB items (project_id columns, attachments, fleet alert
  migration not applied) stay parked; proof must not claim them.

## Batch sign-off (fill in live; blank = not proven)

| Batch | PRs | Deployed SHA | Date/time (CST) | Desktop shots | Phone shots | Result | Wipe rows logged |
|---|---|---|---|---|---|---|---|
| A | #84 #89 #91 #93 #94 | | | | | | |
| B | #97 #100 #102 #107 | | | | | | |
| C | #98 #103 #105 #106 | | | | | | |
| D | #101 #109 #111 | | | | | | |
| E | #104 #108 #110 #112 #113 #114 | | | | | | |
| Wipe | dashboard zero + dead link | | | | | | |

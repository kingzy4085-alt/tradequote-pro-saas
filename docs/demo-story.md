# Scope Iron Pro — canonical demo story (fictional, labelled demo data)

**Purpose.** One fictional story that every screenshot, video, and proof batch
uses, so frames never show proof/test records, real clients, or numbers that
disagree between screens. This file creates no data and authorizes no post:
posting still needs Kyle's exact approval of the actual post, account, and
timing (see `docs/social-content.md`, PR #139). Guarded by
`tests/demo-story.test.ts`.

## Fixed facts (never improvise)

- **Offer:** Scope Iron Pro — **$299 CAD/month for the whole crew**, **7-day
  trial, no credit card**. Never add a tax qualifier to the subscription
  price. The GST/PST lines in the story below are the fictional contractor's
  own quote taxes charged to their client; they are not Scope Iron Pro
  subscription taxes and must never be described that way.
- **Who:** electrical, plumbing, HVAC, and general carpenter contractors.
  Four trades only. **Saskatchewan/Alberta first** (SK/AB), then Canada-wide.
- **Model:** faceless, asynchronous, self-serve. No face on camera, no
  phone/video selling or support, no call/demo CTA — the trial is the demo.
- **Contact:** support@scopeiron.ca and https://scopeiron.ca only. Never a
  personal email or personal phone number, in frame or in copy.
- **Prices in frame:** material prices are dated reference prices (source and
  month shown below), never live supplier prices. Show only features
  verified live on scopeiron.ca the day the asset is made.

## The fictional company and job

- **Company:** Prairie Current Electric — a **fictional demo company** in
  Moose Jaw, Saskatchewan. It is not a real business, not a customer, and
  must always be labelled demo/sample data wherever it appears.
- **Client:** Sample Client (the same label the product's starter sample
  uses). No real client name, address, email, or phone number ever appears.
- **Job:** Sample: Panel change — swap an old panel for a new 200 A
  loadcentre, 24 circuits, in Saskatchewan.
- **People in frame:** crew first names only if a screen requires a name
  (for example "Demo Tech"); no real person's name, face, email, or phone.

## Where the starting numbers come from (match code, do not invent)

The opening estimate is exactly the product's existing electrical starter
sample, not a second set of numbers:

- `lib/starter-estimate.ts`: electrical sample = `panel-change`, title
  prefixed `Sample: ` (`SAMPLE_PREFIX` in `lib/first-win.ts`), client name
  `Sample Client`.
- `components/marketing/job-templates.ts`: Panel change, default region SK,
  default markup 20%, default size 24 circuits, takeoff lines listed below.
- `lib/costbook/catalog-electrical.ts`: dated reference prices, checked
  2026-11 (sources in the catalog: homedepot.ca, covalin.ca, gescan.com).
  `lib/costbook/regions.ts`: Saskatchewan material factor 1.02, applied to
  each reference unit cost and rounded to the cent (`priceTakeoff`).
- Labour rate $109/h: the engine's suggested SK electrician billing rate
  (`billingRate` in `lib/costbook/labour.ts`; burdened cost $44.03/h from a
  $37.50/h Job Bank median wage, grossed up by the billing defaults and
  rounded to the dollar). If the live screen shows a different rate, the
  catalog or labour data changed: stop, update this file and its guard test
  in the same PR, and recapture. Never caption around a mismatch.
- Tax 11%: Saskatchewan electrical contract tax in `lib/costbook/tax.ts` —
  5% GST + 6% PST on the total contract price. The engine applies the
  combined 11% (`estimateTotals` in `lib/estimate-math.ts`); the GST/PST
  split below is arithmetic decomposition for the checker, and a screen
  showing one combined tax line is correct.
- **Known gaps, flagged not hidden:** (1) In base `release/v1` the sample is
  a starter estimate only; there is no seeded sample company, project,
  change order, invoice, or job-costing record. PR #98 makes the starter
  sample idempotent and labelled; until a seeding lane lands, downstream
  demo records are created by hand in the demo company from this file and
  labelled Sample. (2) The public `/demo` autoplay switches to an EV charger
  job and an Alberta region; do not mix those frames into this story.

## The numeric thread (every figure reconciles)

Rounding: unit costs and every money line rounded to the cent, half up, at
each step the engine rounds (`cents()` in `lib/billing-math.ts`,
`estimateTotals`, `invoiceTotals`). Percentages apply to the rounded base
shown. A checker with a calculator must land on the same cents.

### 1. Calculator/template takeoff → estimate lines

Quantities: fixed lines as listed; per-circuit lines rounded up
(0.45 × 24 = 10.8 → 11; 0.20 × 24 = 4.8 → 5; 0.15 × 24 = 3.6 → 4;
0.25 × 24 = 6). Unit cost = dated reference price × 1.02 SK factor, to the
cent. Line material = quantity × unit cost.

| Line | Qty | Reference | Unit (× 1.02) | Line material | Labour h |
|---|---:|---:|---:|---:|---:|
| Loadcentre 200 A, 40/80 circuit, main breaker | 1 ea | $339.00 | $345.78 | $345.78 | 5.50 |
| Breaker 15 A 1-pole | 11 ea | $14.97 | $15.27 | $167.97 | 1.10 |
| Breaker 20 A 1-pole | 5 ea | $14.75 | $15.05 | $75.25 | 0.50 |
| Breaker 15 A combination AFCI | 4 ea | $90.57 | $92.38 | $369.52 | 0.60 |
| Breaker 30 A 2-pole | 1 ea | $32.95 | $33.61 | $33.61 | 0.15 |
| Breaker 40 A 2-pole | 1 ea | $32.95 | $33.61 | $33.61 | 0.15 |
| RW90 stranded copper building wire 6 AWG | 4 m | $5.97 | $6.09 | $24.36 | 0.10 |
| Bare copper ground wire 6 AWG | 3 m | $4.91 | $5.01 | $15.03 | 0.06 |
| EMT set-screw connector 3/4 in | 6 ea | $0.59 | $0.60 | $3.60 | 0.42 |

Reference prices checked 2026-11; label them dated reference prices in any
caption that mentions price. Material total:
345.78 + 167.97 + 75.25 + 369.52 + 33.61 + 33.61 + 24.36 + 15.03 + 3.60
= **$1,068.73**. Labour hours: 5.50 + 1.10 + 0.50 + 0.60 + 0.15 + 0.15 +
0.10 + 0.06 + 0.42 = **8.58 h**.

### 2. Estimate totals (Sample: Panel change)

- Material $1,068.73
- Labour 8.58 h × $109.00/h = $935.22
- Subtotal $1,068.73 + $935.22 = $2,003.95
- Markup 20% × $2,003.95 = $400.79
- Before tax $2,003.95 + $400.79 = **$2,404.74**
- Contractor's quote tax 11% × $2,404.74 = $264.52
  (GST 5% = $120.24; PST 6% = $144.28; $120.24 + $144.28 = $264.52)
- **Estimate / proposal total $2,404.74 + $264.52 = $2,669.26**

### 3. Signed proposal

Proposal carries the estimate unchanged: before tax $2,404.74, tax $264.52,
**total $2,669.26**, signed by Sample Client. Any other total on the
proposal screen means the estimate was edited after sending: stop and reset
(see Reset/reseed), do not capture.

### 4. Approved change order (Sample: add two circuits)

Demo input, labelled sample: add a dedicated freezer circuit and a garage
receptacle circuit. Same rate, markup, and tax as the estimate.

- Material (demo input) $180.00
- Labour 2.00 h × $109.00/h = $218.00
- Subtotal $180.00 + $218.00 = $398.00
- Markup 20% × $398.00 = $79.60
- Before tax $398.00 + $79.60 = **$477.60**
- Tax 11% × $477.60 = $52.54 (GST 5% = $23.88; PST 6% = $28.66)
- **Change order total $477.60 + $52.54 = $530.14**, approved/signed by
  Sample Client before the work is shown as done.

### 5. Revised contract

- Before tax $2,404.74 + $477.60 = **$2,882.34**
- Tax $264.52 + $52.54 = **$317.06** (check: 11% × $2,882.34 = $317.06)
- **Revised contract total $2,882.34 + $317.06 = $3,199.40**

### 6. Progress draw 1 with 10% holdback → invoice / receivable

Draw 1 bills 50% of the revised contract before tax. Holdback and tax follow
`invoiceTotals` in `lib/billing-math.ts`: tax on the draw subtotal, holdback
withheld from the amount due.

- Draw subtotal 50% × $2,882.34 = $1,441.17
- Holdback 10% × $1,441.17 = $144.12
- Tax 11% × $1,441.17 = $158.53
- **Invoice total due $1,441.17 + $158.53 − $144.12 = $1,455.58**
- Receivable after issuing: **$1,455.58** due from Sample Client, plus
  **$144.12** holdback receivable tracked separately.
- Still to bill before tax: $2,882.34 − $1,441.17 = $1,441.17. The final
  draw and holdback release are not part of this story's captures unless a
  later revision of this file adds them with the same arithmetic shown.

### 7. Timecards, safety, and job costing (actuals)

Demo actuals, labelled sample: timecards on the same job total 9.50 h
(day 1: 5.50 h, day 2: 4.00 h; 5.50 + 4.00 = 9.50), one completed safety
form on the same job, material actuals $1,150.00.

- Quoted material $1,068.73 + $180.00 = $1,248.73; actual $1,150.00
- Quoted hours 8.58 + 2.00 = 10.58 h; actual 9.50 h
- Actual labour cost 9.50 h × $44.03/h burdened cost = $418.29
- Actual cost total $1,150.00 + $418.29 = $1,568.29
- Gross margin before tax $2,882.34 − $1,568.29 = **$1,314.05**
- Margin 1,314.05 ÷ 2,882.34 = **45.59%**

Margin here is contract-before-tax minus recorded material and burdened
labour only. It excludes overhead and everything else, so captions must not
call it profit or use it as an outcome claim for any real contractor.

## Shot list: AX S01–S10 mapped to this story

Capture signed in on scopeiron.ca, in the fictional demo company only, after
verifying each screen live that day. Every frame must show demo/sample
labelling where the screen carries it, and the figures must match this file
to the cent.

| Shot | Screen / record | Figures that must be in frame |
|---|---|---|
| S01 | Estimate Sample: Panel change, line items | Lines from §1; material $1,068.73; total $2,669.26 |
| S02 | Estimate converting to proposal, send-for-signature | Proposal total $2,669.26, client Sample Client |
| S03 | Signed proposal state | Signed by Sample Client; total $2,669.26 |
| S04 | Change order Sample: add two circuits, priced, sent/approved | Before tax $477.60; total $530.14 |
| S05 | Progress billing draw 1 | Subtotal $1,441.17; holdback $144.12; due $1,455.58 |
| S06 | Timecard entry on the job | Day entries 5.50 h and 4.00 h (9.50 h total) |
| S07 | Completed safety form on the same job | Sample job name; no real person named |
| S08 | Job costing quoted-vs-actual | Contract $2,882.34 before tax; actual $1,568.29; margin $1,314.05 (45.59%) |
| S09 | Calculator/template takeoff feeding the estimate | 24 circuits, SK, lines from §1, dated reference prices |
| S10 | Pricing/trial screen | $299 CAD/month whole crew; 7-day trial, no credit card |

Proof batches (signed-in production verification) use the same records and
figures; a batch that needs a different job or trade gets its own revision
of this file first, not an ad-hoc record. S09 rotates by trade in the social
pack, but this story is electrical only: other-trade calculator frames must
not be captioned with this job's numbers.

## Never in frame

- Proof/test records from verification work, or any record not labelled
  Sample/demo. If a list screen shows one, stop: capture from a clean demo
  company or crop is not a fix — recapture after cleanup.
- A personal email address or personal phone number, Kyle's or anyone's.
  The only contact shown anywhere is support@scopeiron.ca.
- Real client names, addresses, emails, or phone numbers; real business
  names presented as customers.
- Proposal/invoice share-link tokens or URLs containing them, browser
  address bars with tokens, notification popups, other tabs, or account
  menus showing a real login email.
- Any price presented as a live supplier price; reference prices carry
  their 2026-11 date. Any subscription price other than $299 CAD/month, or
  the subscription price with a tax qualifier attached.
- Faces, licence plates, or paperwork with real names in any photo/video
  background. Screen recordings only, faceless.

## Reset / reseed

1. Use a dedicated demo company (Prairie Current Electric, fictional) that
   holds no real work. Never build demo records inside a company that also
   holds proof/test or real records.
2. Starter sample: onboarding sample creation is idempotent and labelled
   `Sample: ` (PR #98 behaviour: a retried submit returns the existing
   labelled sample instead of stacking copies). If duplicates exist, delete
   the extras and keep one Sample: Panel change estimate at $2,669.26.
3. Downstream records (proposal, change order, draw, invoice, timecards,
   safety form, job-costing actuals) are created by hand from §3–§7 until a
   seeding lane lands; label each one Sample. Signed/locked records cannot
   be edited back: if a figure is wrong, void/delete where the product
   allows and recreate; never caption around wrong figures.
4. Before any capture session: open each record, check its total against
   this file, check lists for unlabelled records, and confirm the pricing
   screen still shows $299 CAD/month with the 7-day trial and no credit
   card. After capture, leave the demo company as found so the next session
   starts from the same state.
5. If catalog, labour, region, or tax data changes any figure, update this
   file and `tests/demo-story.test.ts` together in one PR before capturing
   again. The guard test failing is the signal, not a nuisance.

<!-- guard:do-not-claim:start -->
## Do not claim (banned copy — guard test scans everything outside this block)

- No invented proof: no testimonials, "trusted by", "contractors love",
  star ratings, customer/user/company counts, logos, or case studies. The
  fictional demo company is never presented as a customer or a result.
- No superlatives or guarantees: no "#1", "best", "fastest", "cheapest",
  "guaranteed", "guarantee", "save X hours", "increase profit", ROI or
  payback numbers, or competitor name-and-shame / unverified comparisons.
  The demo margin (45.59%) is never an outcome claim.
- No price qualifiers on the subscription: never "plus tax", "tax
  included", "+ GST", "+ PST", or any subscription price other than
  $299 CAD/month; no discount, founding, locked-in, or limited-time pricing.
- No call funnel: never "book a demo", "book a call", "schedule a call",
  "talk to sales", a phone number, or a personal email address.
- No scope creep: no trades beyond electrical, plumbing, HVAC, and general
  carpenter; no feature, integration, or roadmap date not verified live.
- Demo is labelled demo: fictional names, Sample Client, dated reference
  prices (2026-11), and sample records are identified as such in every
  caption or voiceover that shows them.
<!-- guard:do-not-claim:end -->

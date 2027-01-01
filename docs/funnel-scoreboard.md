# Funnel scoreboard and activation metrics

First-party only. No third-party tracker, no fingerprinting, no cookie, and no person
in any number this produces. It runs on what already exists: browser events to
`/api/events`, the `growth_events` sweep over real records (`lib/growth-events.ts`,
contract in `docs/n8n-events.md`), and the `growth_scoreboard` view. **No new migration
is needed** — this lane only adds computation (`lib/funnel.ts`), scrubbing
(`lib/attribution.ts`), exclusion rules, and fields inside the existing `data` jsonb.

## Reading it

`GET /api/cron/scoreboard?days=30` with the cron secret as a bearer token. `days` is
1–366, default 30. The answer is aggregate-only: counts, rates with denominators,
medians, daily totals. No email address, name, phone, IP, or company id appears in it,
including in split keys (keys are scrubbed again on the way out, in case a row was
written before scrubbing existed).

For fixed dates use `?from=2026-12-01&to=2026-12-31`. Both days are included, in Regina time. It replaces `days`.

```
curl -s -H "Authorization: Bearer $CRON_SECRET" "https://scopeiron.ca/api/cron/scoreboard?from=2026-12-01&to=2026-12-31"
```

## Cold email, from send to trial

`outreach` in the answer has one row per campaign (`step1-electrical`, with its step and trade), a `total`,
`other_traffic` for visitors no outreach email brought, and `biggest_drop_after_click`: the step after the click that
loses the most, with both counts. It compares only what was recorded over the same time: `drop_basis` gives the start
date, the counts, and any step left out. `small_sample: true` means fewer than 30 reached the step before it. If a table
can't be read, `outreach` is `null` and `outreach_error` says so. Code: `lib/outreach-funnel.ts`.

| Field | One count is |
|---|---|
| `sent` | An email our sender sent in the window. Seed tests are left out. |
| `delivered`, `bounced` | An email, however often it happened. |
| `opened` | An email opened by a person, a minute or more after delivery. Someone quicker, or with images off, is missed: read it as "at least". |
| `automatic_opens` | An email opened only by a mail scanner: within a minute of delivery, or within 3 seconds of a scanner's click. Never in `opened`. If a person clicked the page link, the open is theirs however fast it came. |
| `opened_incl_proxy` | An email opened by anything: people, scanners and mail-privacy proxies. |
| `clicked` | An email whose page link was clicked a minute or more after delivery. |
| `automatic_clicks` | An email clicked only within a minute of delivery, or with the page and the unsubscribe link opened within 3 seconds of each other: a mail scanner opening every link. Never in `clicked`. |
| `unsubscribe_clicks` | An email whose Unsubscribe link was clicked by a person. Never in `clicked`. |
| `site_visits`, `trial_button`, `signup_started`, `signup_submitted` | A browser tab. |
| `automatic_visits` | A browser tab opened up to 30 seconds after a scanner clicked the same campaign's page link, with no person's click in between, that then used nothing: a scanner that runs a real browser. Never in `site_visits`. |
| `calculator_used` | A browser tab. Shown, but not a step: people can start a trial without it. |
| `trial_started` | A company. |

- A visit belongs to the visitor's latest tagged link if that was an outreach email, else to their first one. Someone who
  followed two emails and then an ad counts under the first email, because only the first and latest links are kept.
- Opens and clicks count for emails sent in the window whenever they came. Site steps count when they happened in it.
- Recording started on 2026-12-26 for email events and 2026-12-28 for the signup form. The trial buttons on the calculator
  pages, where the emails lead, were first counted on the evening of 2026-12-29. Before that a 0 means not measured, and
  `partly_measured` lists what this applies to.
- Links in our own seed tests carry `sip_self=1`, so opening one is not counted, and neither is that browser afterwards.
- Scanners can only be told apart from 2026-12-26, when email events began. A visit before that may be one.
- Brevo's own open and click totals, the daily report and the subject line test still count scanners as people.
- Emails sent outside this sender, by hand or by an older workflow, are not in it. Brevo's own totals include them.

## The funnel, step by step

| Step | Proved by | Unit | Notes |
|---|---|---|---|
| `landing_viewed` | Browser event | Tab session | Once per tab, not per page and not per person. A second tab is a second count. |
| `calculator_started` | Browser event | Tab session + tool | First change to a free calculator. |
| `calculator_completed` | Browser event | Tab session + tool | Changed answer left alone for 10 seconds. Opening a calculator and reading it does not count. |
| `lead_captured` | `leads` row | Lead record | Email capture: calculator breakdown form or founding form. `data.source` in the event says which; the scoreboard does not split by source yet (see call-sites owed). |
| `trial_started` | `companies` row | Company | Trial signup = company created. Carries the signup campaign tags. |
| `first_quote_created` | `estimates` row | Company | First **non-sample** estimate. This is the activation milestone. |
| `proposal_sent` | `proposal_shares` row | Proposal | First share link for a proposal. |
| `proposal_signed` | `proposal_shares` | Proposal | Client decision = accepted. |
| `subscription_started` | `companies` | Subscription | Paid. Status became `active`; the timestamp is when the sweep first saw it, at most one sweep late. Stripe holds the exact time. |

`demo_completed`, `change_order_signed`, `progress_invoice_created`, `payment_failed`
and `subscription_cancelled` are reported under `auxiliary`, never mixed into funnel
conversion rates.

### Rates are period counts, not a cohort

There is deliberately no person id joining a landing view to a trial, so
`conversion_from_previous` divides this window's count of step B by this window's count
of step A. It answers "is this step keeping up with the one before it, and did something
break", not "what share of these visitors converted". Consequences, stated rather than
hidden:

- A step can out-count the previous one in a window (a trial from before the window
  signs inside it). That is flagged as `exceeds_previous: true`, never capped at 100%.
- A rate is `null`, not 0, when the denominator is 0. Unknown is not zero.
- Early on, with single-digit counts, one company moves a rate by a lot. Read the
  totals beside the rates; the totals are always in the answer.
- Browser steps count tab sessions; company steps count companies. The
  landing→trial rate mixes those units and is a direction signal only.

The cohort-true view is **activation**, below.

## Activation (signup cohort)

`activation` covers companies created inside the window, computed read-only from
`companies`, `estimates`, and `proposal_shares` at read time — so it is correct even
for companies the event sweep's 7-day look-back never saw, and it needs no new table.

Milestones: `first_estimate` (activated: first non-sample estimate), `proposal_sent`,
`proposal_signed`, and `paid`. For each: `reached`, `rate` over the cohort,
`median_hours` from signup, and `within_24h` / `within_7d` rates.

- **Censoring is handled honestly:** a within-7d rate only counts companies at least
  7 days old (`of_mature` is that denominator, numerator from the same set), so
  yesterday's signups cannot drag the rate down before they have had their week.
- `paid` has no honest timestamp in these tables, so its median/window fields are
  `null`/`0` rather than invented. Paid = status `active`, or `past_due`/`canceled`
  with a Stripe subscription on file (it was paid at some point). A canceled trial with
  no subscription never paid and does not count.
- Records dated before signup are ignored and reported as `ignored_before_signup`
  instead of producing negative times.
- If activation cannot be read, `activation` is `null` and `activation_error` says why.
  The funnel still returns. Null is never dressed up as zeros.

## Attribution: first-tagged and last-tagged, honestly

Attribution lives in the visitor's own browser (`localStorage`, 90 days) until they
capture an email or sign up, then travels with that record. Two touches are kept side
by side; neither overwrites the other:

- **First-tagged** (`utm_*`): the first campaign tags ever seen. If the first visit was
  untagged and a tagged link came later, the tags fill in but `first_tagged_at` records
  when the campaign actually arrived and the original `landing`/`first_seen` stand — the
  scoreboard's campaign split is therefore labelled `first_tagged_touch`, not pure
  first-touch, because that is what it is.
- **Last-tagged** (`last_utm_*`, `last_tagged_at`, `last_landing`): the most recent
  tagged arrival, whole: a link with fewer tags clears the ones it lacks. Untagged browsing never erases it.

Which channel each trial came from, with the trials behind each number, is on the operator page `/operator/signups`:
see `docs/signup-sources.md`.

The scoreboard splits by first-tagged campaign. Last-touch rides in each event's
`data`, so first-vs-last can be compared from `growth_events` when there is enough
volume to mean anything. Outreach links already tag `utm_source=outreach`,
`utm_medium=email`, `utm_campaign=step{n}-{trade}`, `utm_content=subject-{a|b}`, so
step/trade/subject read straight off the campaign split.

### Scrubbing: a tag is a slug, never a person

Enforced in `lib/attribution.ts` for every caller (browser, lead forms, signup
metadata, `/api/events`, and again on scoreboard output):

- Campaign tags must be short lowercase slugs (`step1-electrical`, `subject-a`).
  Anything with an `@`, a run of 7+ digits (a phone number), a URL, or spaces is
  dropped, not stored. Never put an email, name, or phone in a UTM tag — it will be
  discarded, by design.
- `referrer` is a host name only; a full URL is cut down to its host, IPs are dropped.
- `landing`/`last_landing` are paths only; query and fragment are stripped.
- `trade` must be one of electrical/plumbing/hvac/carpentry; `province` a 2-letter code.
- The saved quote parameters are never sent with an analytics event.
- Split keys fold past the top 10 into `other`, and anything unusable into `unknown`,
  so junk cannot grow the response or leak through a key. Splits always sum to the total.

## Who is not counted

Decided in the browser (`lib/track.ts`) **and again on the server**
(`classifyVisit` in `lib/funnel.ts`, applied in `/api/events`), because the browser
code is not the only caller:

- **Do Not Track** (`navigator.doNotTrack`, `DNT: 1` header) and **Global Privacy
  Control** (`navigator.globalPrivacyControl`, `Sec-GPC: 1` header): not counted, and signup sends no tags from them.
- **Bots and automation:** known crawler/preview/monitor/headless user agents, an empty
  user agent, and `navigator.webdriver` (automated browsers, including proof runs).
- **Kyle's own traffic:** visit any page once with `?sip_self=1` and that browser is
  marked self-traffic in `localStorage` and never counted again (`?sip_self=0` clears
  it). Do this on every browser/device used to check the live site, or proof clicks
  will read as demand. A `self: true` flag in an event body is also dropped server-side.
- **Duplicates:** browser events dedupe per tab session and the stored key
  (`type:visit[:tool]`) is unique in `growth_events`, so retries and double-fires are
  one count. Swept events key on the record that proves them, so re-running the sweep
  adds nothing.

What this cannot do: a determined scraper with a real browser user agent will count as
a landing view. Landing counts are therefore an upper bound; calculator completion,
email capture, and every company step are record-backed and much harder to fake.

## Call-sites owed by owning lanes (not done here, by partition)

- **Landing/calculator lane:** nothing required — `CaptureAttribution` + `track()`
  already fire; last-touch and self-exclusion ride inside `track()`. Optional: split
  `lead_captured` by `data.source` (breakdown vs founding) in the scoreboard once the
  email lane confirms the source values are stable.
- **Outreach lane:** keep UTM values slug-only (they already are). One campaign per
  step/trade is what makes the split readable; do not add per-recipient tags.
- **Dashboard lane:** if a scoreboard page is built, render `basis.note` and the
  denominators (`of_mature`, totals) beside every rate. A bare percentage from these
  numbers would overstate what is known.
- **Anyone adding an event:** add it to `lib/growth-events.ts` and `docs/n8n-events.md`
  together (a test enforces the doc), key it on the proving record, and put no address
  in `data` unless the consent that allows using it travels with it, as `lead_captured`
  already does.

## Proof steps after merge (live proof owed)

1. Merge to `release/v1`, deploy production, confirm scopeiron.ca serves the new build.
2. In a clean browser profile (not self-marked, DNT off), open a tagged calculator URL
   (`?utm_source=proof&utm_medium=test&utm_campaign=proof-check`), change an input,
   wait 10+ seconds. Then read the scoreboard with the cron secret: `landing_viewed`,
   `calculator_started`, `calculator_completed` each +1 under campaign `proof-check`.
3. Repeat in the same tab: no further increase (dedupe). Repeat with `?sip_self=1`
   first in another profile, and with a bot user agent via curl: no increase.
4. Confirm `activation` returns the real cohort (or `null` + reason), and that no
   address/company id appears anywhere in the JSON.
5. Wipe the proof events (`campaign = 'proof-check'`) with the rest of the test data
   before outreach, per the standing wipe rule.

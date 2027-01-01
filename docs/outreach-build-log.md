# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

## 2027-01-01: checkout can add sales tax, and stays off until the numbers exist

- **Changed:** once `GST_HST_NUMBER` or `SK_PST_NUMBER` is set, checkout turns on Stripe's automatic tax, asks for a billing address and prints the numbers on every invoice. With both blank it does exactly what it did before. If Stripe does not hold the same number, checkout stops instead of charging tax without it. Go-live steps, provinces and filing are in `docs/sales-tax.md`.
- **Tests:** the checkout, billing and wording tests, 152 passed, 0 failed; type check clean. The full suite runs in the GitHub check. No real Stripe checkout has been run: that needs a Stripe test account.
- **Live:** nothing until this is merged and deployed, and no tax even then. No migration, setting or secret.
- **Blocked:** the GST/HST and Saskatchewan PST numbers, and a Stripe test account for the Saskatchewan, Alberta and Ontario check.

## 2027-01-01: electrician, and price wording that is ready for sales tax

- **Changed:** the site and the first electrical email call Kyle an electrician, not a journeyman electrician, at Kyle's request. This replaces the 2026-12-31 wording below. Every price still reads "$299 CAD a month". It changes to "$299 CAD a month + tax" everywhere at once, emails included, in the first deploy after a tax number is set (`GST_HST_NUMBER` or `SK_PST_NUMBER`). A mistyped number stops the build. The unused `STRIPE_AUTOMATIC_TAX` setting is gone from the docs.
- **Tests:** full suite 4,897 passed, 2 skipped, 0 failed; type check clean.
- **Live:** nothing until this is merged and deployed. No migration, setting or secret, and no tax is charged.
- **Blocked:** nothing. Do not set a tax number until the checkout change in the next pull request is live too, or the site would say "+ tax" before checkout adds it.

## 2027-01-01: start an estimate from a template

- **Changed:** "Start from template" on the Estimates page opens a draft estimate with its lines filled in. Six electrical jobs are built in and read only: 200 A service upgrade, panel swap, basement rough-in, hot tub circuit, EV charger, shop or garage wiring. Prices come from the company's own saved prices first, then the cost book for its province. "Save as template" in an estimate keeps a company's own, edited and deleted on the Assemblies page. New companies now start on their province's sales tax instead of 5%. See `docs/estimate-templates.md`.
- **Tests:** full suite 4,657 passed, 2 skipped, 0 failed; type check clean.
- **Live:** nothing until this is merged and deployed. No migration, setting or secret.
- **Blocked:** nothing. Still to do by a person: an electrician looks over the basement, hot tub and shop lists, and someone times signup to sent proposal (goal: under 10 minutes).

## 2027-01-01: reminders on proposals nobody answered

- **Changed:** a client who was emailed a proposal and has not answered gets one reminder on day 2 and one on day 5, from the company, with replies to the company and the same link. They stop when the client signs or declines, the proposal expires or the client asks. On by default, with a company switch and a pause on each proposal, and the proposal shows what was sent. See `docs/proposal-follow-ups.md`.
- **Tests:** full suite 4,715 passed, 2 skipped, 0 failed; type check clean.
- **Live:** nothing until this is merged and deployed. It adds 12 scheduled jobs, 12:00 to 23:00 UTC.
- **Database:** `20270101061128_proposal_follow_ups.sql` was applied live on 2027-01-01 with Kyle's approval, and is named after the version the live database recorded.
- **Blocked:** nothing.

## 2027-01-01: four plain emails during the free trial

- **Changed:** a new trial gets up to four short emails from Kyle. At signup: a welcome that offers to build their cost book and first estimate from their price list. Day 2, only if they have made no estimate of their own: the same offer. Day 5: when the trial ends and what they have made so far. Last 24 hours: a link to continue. Replies go to support@scopeiron.ca. They replace the older trial emails. They stop on a paid subscription, a cancellation, an unsubscribe or a do-not-email entry. The billing link opens a page; checkout starts only from the button there.
- **Tests:** full suite 4,688 passed, 2 skipped, 0 failed; type check clean.
- **Live:** nothing until this is merged and deployed. No migration, setting or secret. It adds 12 entries to the scheduled jobs, so that, with the daily job, one runs every hour from 14:00 to 02:00 UTC.
- **Blocked:** nothing. For Kyle to build a customer's cost book, the customer has to invite support@scopeiron.ca under Settings > Team.

## 2027-01-01: every trial shows where it came from

- **Changed:** a new company is kept with the link, site and first page that brought it, and the answer to a new optional question, "How did you hear about us?". A private page, `/operator/signups`, counts trials, estimates, proposals and subscriptions for each channel. See `docs/signup-sources.md`, which also has the links to paste in posts and listings.
- **Tests:** full suite 4,723 passed, 2 skipped, 0 failed; type check clean.
- **Live:** nothing until this is merged and deployed. Only the address in `OPERATOR_EMAIL` can open the page; to open it with another sign-in, add that address as `OPERATOR_LOGIN_EMAIL`.
- **Database:** `20270101061143_company_signup_sources.sql` was applied live on 2027-01-01 with Kyle's approval, and is named after the version the live database recorded.
- **Blocked:** nothing.

## 2026-12-31: outreach@send.scopeiron.ca starts on January 4

- **Changed:** `outreach@send.scopeiron.ca` is switched on in `lib/sending-domains.json`, with its first day on 2027-01-04. It warms up from 20 a day. New companies hear from it first while it has room; `outreach@scopeiron.ca` finishes its own follow-ups and takes the rest.
- **The ramp:** all senders together stay at 30 a day until January 11 at the earliest, then 60, then 90 from January 18 at the earliest. Each step needs 7 full days with under 2% bounced and no spam complaint (`totalRamp` in `lib/sending-domains.json`). `daily_cap` in the live settings is 30, so nothing more goes out until it is raised to 90 once, with Kyle's yes. Raised late, the week at 60 still comes first.
- **Fixed first, or this would have stopped the outreach:** with a second address on, the code only lets an address send if Brevo lists it as a verified sender. Brevo does not list `outreach@scopeiron.ca`: it accepts it because the whole domain is authenticated. The check now accepts an address on an authenticated domain, and is not made at all before the second address's first day. If Brevo's answer can't be read, nothing is sent, as before.
- **Also:** the hourly log now names an address that is held back while the other goes on, says which question Brevo didn't answer, and says when a test email was skipped because every test inbox is on the do-not-email list.
- **The test email:** sent 2026-12-31, 3:51 p.m. Saskatchewan time, delivered to the inbox (Promotions tab), not spam. Gmail's own record shows SPF, DKIM and DMARC as pass. The first try that day sent nothing, because both test inboxes were on our do-not-email list: support@ since the unsubscribe test of 2026-12-21, hello@ since it bounced that day. Kyle approved clearing support@, which is enough. hello@ is still blocked.
- **Tests:** 18 new tests. Full suite 4,632 passed, 2 skipped, 0 failed; type check clean.
- **Live:** nothing until this is merged and deployed, and no change in what goes out until January 4. No migration or secret.
- **Blocked:** the merge, and raising `daily_cap` to 90, both need Kyle's yes. The approved contacts on hand run out before 90 a day is reached, so more are needed first.

## 2026-12-31: the live database matches the repository again where it mattered

- **Broken:** the live database had drifted from this repository. Only 6 of the 45 alert rules were on, signed tailgate meetings and safety inspections could still be changed, a project could be deleted from under its daily logs and safety records, a project could not be saved without a price, and some access rules were looser than they should be.
- **Changed:** two database files, both already live, put those back: `20261231200000_production_access_and_links.sql` and `20261231200302_production_alerts_and_locks.sql`. They change no existing row and no Job Costing code. `CLAUDE.md` and the migration skill no longer say live estimate ids are bigint; they have been uuid since `20261217100200`.
- **Checked:** on a private copy of the live structure first. On live afterwards, read only: the text on the server matches these files, every table has the same number of rows as before except the 39 added alert rules, all 30 alert triggers are on, and there are no errors in the logs.
- **Tests:** a new test takes these things away from a fresh database, runs both files and checks they return (7 tests). Full suite 4,614 passed, 2 skipped, 0 failed; type check clean.
- **Live:** the database part since 2026-12-31, 2:03 p.m. Saskatchewan time, approved by Kyle. Merging adds the files, the test and the notes only.
- **Blocked:** nothing.

## 2026-12-31: small fixes from the module check

- **Changed:** (A) Sentry gets error reports only, no page timings. The clean-up step for timings was a setting that the installed Sentry version ignores. (B) An invitation on the first screen names the company it is from; it was blank. (C) On a client or project page, a refused edit now marks the field that needs fixing. (D) The $0 rental message no longer suggests leaving the rate blank, which was refused too. (E) "Skip to main content" works on the demo page. (F) The n8n campaign file uses the picture's real address.
- **Tests:** full suite 4,607 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged and deployed. No migration, setting or secret.
- **Blocked:** nothing.

## 2026-12-31: seed tests send and renew themselves

- **Changed:** the hourly job now sends a seed test from any address whose line says `seedTest: true`, and renews the test of each address that is on every 23 days. It only writes to support@ and hello@scopeiron.ca, needs the same switches as a batch, and tries at most once a day. Without it, all sending would stop on 2027-01-20, because the last successful test was on 2026-12-21 and a batch refuses to run on one over 30 days old. See `docs/sending-domains.md`.
- **Tests:** full suite 4,607 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged and deployed. Then one test email goes out from `outreach@send.scopeiron.ca`, to our own two inboxes. The daily cap (30) and who gets emailed don't change.
- **Blocked:** `outreach@send.scopeiron.ca` stays off until that test is seen outside spam and Kyle says yes.

## 2026-12-31: the button in signup, invite and password emails works

- **Broken:** links with a `token_hash` open `/auth/confirm`, which asks for one more click ("Confirm email", "Continue"). That click was always refused with "link invalid". The page told browsers to hide where the click came from (`no-referrer`), and the server refuses a click with no origin. In the code since 2026-12-20. It started to matter on 2026-12-30, when the three Supabase email templates moved to `token_hash` links: from then on nobody could finish signing up, join a crew or reset a password from an email. No signups are known to be lost: no account has been created since 2026-12-23.
- **Changed:** one setting on `/auth/confirm`, from `no-referrer` to `strict-origin`. The server's check against other sites is unchanged.
- **Checked in a real browser:** on a production build with a pretend sign-in server, signup, reset, invite and magic links all sign in. With the old setting on the same build, the browser sends `Origin: null`, which is what the server refuses. The one-time code goes only to our own site, as before.
- **Tests:** a new test fails on the old setting and passes on the new one; type check and production build clean. Full suite 4,599 passed, 2 skipped, 0 failed.
- **Live:** since 2026-12-31, 1:27 p.m. Saskatchewan time (#207).
- **Blocked:** nothing.

## 2026-12-31: the electrical email says journeyman electrician

- **Changed:** the first electrical email introduces Kyle as "a journeyman electrician in Saskatchewan", the same trade the website gives. Kyle confirmed it on 2026-12-30. Only the body changed, so no subject test starts over. A test keeps the email and the website the same.
- **Tests:** full suite 4,598 passed, 2 skipped, 0 failed; type check clean.
- **Live:** nothing until this is merged and deployed.
- **Blocked:** nothing.

## 2026-12-31: emails that ask a question, scoreboards that count people, calculator fixes

- **Changed:** (A) A follow-up can no longer go to the same person twice when two batches overlap: the claim now also checks the last send time. (B) The basement calculator read square feet as square metres and sized a whole house of wiring. It now lists basement wiring, so an 800 sq ft basement in Saskatchewan opens at about $28,500 with tax, not $39,200. (C) Both scoreboards leave out mail scanners, and their notes say when each count started: email events December 26, signup form December 28, trial buttons the evening of December 29. (D) The emails open with a question about the reader's own quoting and have one link. Step 2's first subject changed, so step 2's subject test starts over. Step 3 no longer says the holdback numbers carry into the app. (F) City pages name the Altus index behind the city difference. The holdback calculator knows Manitoba's 7.5%, and number fields are easier to use on a phone.
- **Tests:** full suite 4,597 passed, 2 skipped, 0 failed.
- **Live:** since 2026-12-30, 9:12 p.m. Saskatchewan time (#205). No migration, setting, secret, schedule or sending limit changes.
- **Blocked:** (E) the signup confirmation email only works in the browser that signed up. The fix is one Supabase setting, in the README's email template table.

## 2026-12-30: hourly sending without n8n

- **Changed:** Vercel now starts the hourly outreach batch: 13 schedules in `vercel.json`, 5 a.m. to 5 p.m. Saskatchewan time, calling `GET /api/cron/outreach`. The n8n subscription lapsed and its last run was at 11 a.m. on 2026-12-30. The daily cap (30), the 3 emails a run, the local-time window and every stop rule are unchanged.
- **Tests:** full suite 4,581 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged and deployed. No new cost, setting, secret or migration.
- **Blocked:** automatic reply and opt-out recording still needs an inbox connection (`n8n/scopeiron-support-inbox-replies.json`), so replies are read by hand each day. The unsubscribe link keeps working by itself.

## 2026-12-30: several sending subdomains

- **Changed:** `lib/sending-domains.json` lists the sending addresses, the warm-up stages and the pause limits. Each subdomain warms up from 20 a day, pauses itself on any spam complaint or on 2 or more bounces over 2% in 7 days (3 or more for `outreach@scopeiron.ca`), and keeps its own follow-ups. It can't send until a seed test from it has gone out. A spam complaint from someone who had already unsubscribed now stops all sending too; before, it was missed. The daily report shows each sender. See `docs/sending-domains.md`.
- **Tests:** full suite 4,371 passed, 2 skipped, 0 failed.
- **Live:** still one sender, `outreach@scopeiron.ca`, and still 30 a day in total. New for it: the pause above. Its 2 bounces in 123 emails don't trigger it. A third would.
- **Blocked:** `outreach@send.scopeiron.ca` is set up in Brevo and DNS (Muse, 2026-12-30). It stays off until a seed test from it, sent through the app once this is live, lands outside spam and Kyle says yes.

## 2026-12-30: subject line test with an automatic winner

- **Changed:** each template's two subjects are now compared by open rate. A clear winner gets about 80% of new emails; until then it stays 50/50. The daily report shows the counts and the state. Step 3's second subject made a claim ("The holdback math most quotes miss"), so it is now a question: "Does your quote allow for the 10 percent holdback?". Webhook events are filed under the subject that really went out.
- **Tests:** full suite 4,349 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged and deployed. No migration and no setting is needed. The daily cap is unchanged.
- **Blocked:** nothing. A first winner needs 100 delivered emails per subject on one template, so expect weeks, not days. Open tracking is imprecise.

## 2026-12-30: Lead pipeline: carpenters, and nobody emailed twice

- **Changed:** Discovery and import now cover carpenters, framers, renovators and finish carpenters, who get the carpenter email. Every new lead is checked against all leads, the send log, opt-outs and the hand-sent history, in one spelling per mailbox. A missing, empty or unreadable list stops the import and is named. Published addresses must come from the business's own website, and many more "no solicitation" wordings are caught. The two older ways to import (SQL, and the old script) are gone because they skipped these checks.
- **Tests:** full suite 4,422 passed, 2 skipped, 0 failed.
- **Live:** Nothing. These are scripts run by hand on Kyle's PC. No discovery or import was run, and no email settings changed.
- **Blocked:** A real import needs the hand tracker at `C:\ScopeIron-Local\outreach_tracker.csv` and `data/suppressed_recipients.txt`. Sends before Nov 30, 2026 are not in the provider history, so they are only caught if they are in the tracker, the database or a `--history` file.

## 2026-12-30: city calculator pages, 13 of them (PR #198)

- **Changed:** 13 pages under `/free-calculators/city/`, one job each, opening on that city in the calculator, with their own trial-button placement (`calc-city-<slug>`). Linked from the calculators index and the matching job page, and in the sitemap.
- **Corrected before review:** the first copy said Calgary, Edmonton, Regina and Winnipeg have their own prices. In the cost book they share their province's figures, and the labour rate is the province's in every city. Each page now states where its figures come from, worked out from the cost book.
- **Permit facts:** 12 of the 13 pages say who issues the permit, the fee, one local rule and the official source, read on 2026-12-30. They are text only and never enter the price. Fees marked as the 2026 rate need a recheck in January. Hamilton has none: its page does not settle whether a water heater swap needs a permit.
- **Calculator wording:** labour now names the province everywhere, and materials name a city only where its prices differ. The demo page too.
- **Held back:** `winnipeg-electrical` is written but stays off the site, because no official fee for a service-only upgrade was found.
- **Tests:** full suite 4,337 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged.
- **Blocked:** nothing.
- **Not doing the full 80:** Kyle approved these 8 and up to 6 more on 2026-12-30. In a draft of all 80, pages for the same trade shared 64% of their wording on average. Google treats pages like that as doorway pages, which can hurt the whole site. Each new page needs something real of its own.

## 2026-12-30: the funnel from email to trial, in one read-only answer

- **Changed:** `GET /api/cron/scoreboard` takes `from` and `to`, and returns sent, delivered, opened, clicked, site visits, trial button, signup started, signup submitted and trials started by campaign, step and trade. It names the step after the click that loses the most, comparing only what was recorded over the same time, and lists what was not measured for the whole window. Our own seed test links no longer count as visits. Clicks within a minute of delivery are counted apart as mail scanners.
- **Tests:** full suite 4,331 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged.
- **Blocked:** nothing. Kyle's step: none.

## 2026-12-30: replies and opt-outs stop the sequence by themselves (PR #199)

- **Changed:** `POST /api/email/inbound-reply` records a reply or an opt-out and ends that lead's follow-ups. An n8n workflow reads mail sent to `hello@`, `support@` and `outreach@` and feeds it. Opt-outs are heard in English and French, however they are signed or placed, and also stop trial emails. Address matching is exact and ignores capitals. Out-of-office answers, customers' mail and second messages change nothing.
- **Tests:** full suite 4,347 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged and the workflow is switched on.
- **Blocked:** the Gmail account that receives support mail has to be connected in n8n.
- **Declined by Kyle on 2026-12-30:** forwarding support mail to a second mailbox (`docs/reply-handling.md`).

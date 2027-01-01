# Outreach

Everything the cold email sender uses. This repository is public, so never commit a real lead list. Git ignores every CSV except `leads-template.csv`, plus the tracker, the database snapshot and the opt-out list. The best place for them is `C:\ScopeIron-Local`, outside this folder.

| File | What it does |
| --- | --- |
| `leads-template.csv` | The columns to fill in. Copy it, don't edit it. |
| `import-leads.cjs` | Checks a CSV, removes opted-out people and loads the rest. |
| `discover-leads.cjs` | Finds new businesses and writes a list for you to review. Imports nothing. |
| `known-contacts.cjs`, `own-site.cjs`, `refusal.cjs`, `trades.cjs` | The shared rules: who was emailed before, what counts as a business's own site, "no solicitation" wording, and the four trades. |
| `templates/step-1-*.{txt,html}` | First touch, one per core trade plus a general one. Change the wording here, then deploy. |
| `templates/step-2-followup.*` | Follow-up, due 4 days after step 1. Sent automatically, see Sequence. |
| `templates/step-3-breakup.*` | Last touch, due 7 days after step 2. Sent automatically, see Sequence. |
| `warmup-schedule.json` | Daily caps, sending hours and time zones. |
| `../lib/sending-domains.json` | The sending addresses, each one's warm-up stages and pause limits. See `docs/sending-domains.md`. |

## Lead columns

| Column | Required | Notes |
| --- | --- | --- |
| `email` | yes | |
| `first_name` | no | Blank becomes "Hi there," |
| `company_name` | no | Used in the subject line. Blank becomes "your crew" |
| `trade_category` | no | Electrical, plumbing, HVAC or carpenter. Everyday spellings work: `framing`, `framer`, `renovations`, `finish carpentry` and `general contractor` are all saved as `carpenter`, and get the carpenter email. Other trades, such as roofing, are refused |
| `province` | yes | Two letters, such as `SK` or `ON`. It sets the recipient's time zone. `QC` rows are refused until there is French copy. |
| `city` | no | |
| `website` | for free-mail addresses | The business's own website. Needed when the address is `@gmail.com` or similar, or on a different domain than the page. It stays in your CSV |
| `source` | yes | Where you got the address: the page URL or how you met |
| `found_on` | yes | The day you found it, such as `2027-01-15` |
| `casl_basis` | yes | One of the values below |
| `relevance` | yes | Why this email is about their work |
| `refusal_checked` | yes | `yes` once you have looked for a "no solicitation" note and found none |
| `status` | yes | `pending` to import. Anything else is skipped, so the two example rows never load. |

`casl_basis` is your reason the email is allowed under Canada's anti-spam law:

| Value | Use it when |
| --- | --- |
| `published_business_address` | They publish the address themselves, with no "no solicitation" note, and the email is about their work |
| `disclosed_business_address` | They gave you the address, such as on a business card, without asking for no marketing |
| `existing_business_relationship` | They bought from you or asked about buying. The law allows 2 years after a purchase and 6 months after an inquiry. The sender can't tell which it was, so it stops 180 days after `found_on`. Use the date they bought or asked |
| `express_consent` | They said yes to marketing email |

A bought or scraped list is not a reason by itself. The source, date, basis, relevance and check are saved with the lead. **The sender never picks a lead without them**, and that includes every lead imported before `20261217130000_outreach_consent_and_log.sql`. Until that file is applied, the sender can't read the proof of consent and sends nothing. Keep each CSV as well.

## Import with the script

```
node outreach/import-leads.cjs outreach/my-leads.csv
node outreach/import-leads.cjs outreach/my-leads.csv --write
```

The first line only previews and saves nothing. The script needs `.env.local` and prints counts, row numbers and reasons, never addresses. It ends with a summary of refused rows by reason, then one line: new, opted out, already contacted, same business, refused, then how many were left out for each exact reason. Rows are also refused when: a published address's `source` is not a page on the business's own website (see below), the proof is over a year old (re-check the source), `relevance` is under 15 characters, or `trade_category` is not electrical, plumbing, hvac, carpenter or general. An optional `personalized_line` column becomes the greeting.

It removes:

- anyone in `email_unsubscribes` with `scope = 'marketing'`, and any address or domain in `outreach_suppressions`;
- anyone already in `outreach_leads` or ever in `outreach_send_log`;
- everyone in the hand tracker (`outreach_tracker.csv`) and in `data/suppressed_recipients.txt`, because most people emailed by hand are not in the database. An old tracker still on the Desktop or OneDrive Desktop is read as well;
- anyone marked do-not-contact in `outreach_prospects`, and every other address at that business (free mail like gmail.com only blocks the one address);
- **other addresses at a business already queued or emailed**: the same company domain (not free mail like gmail.com or sasktel.net), the same company name, or an address found on the same business website. Within one file only the first address per business is kept. One business gets one sequence.

Addresses are compared in one spelling, so `Info+web@Shop.ca` is the same person as `info@shop.ca`. Capitals, spaces and `+tags` never matter, and neither do dots at Gmail. The address itself is saved as you typed it, in lower case.

**This check can't be skipped.** If a database list can't be read, or a history file is missing, empty or unreadable, `--write` stops, saves nothing and names the one at fault. A preview still runs, and says that a real import would be refused.

| What you see | What to do |
| --- | --- |
| `the hand tracker (...) was not found` or `is empty` | Put `outreach_tracker.csv` back, or rebuild it (below) |
| `an old hand tracker (...) is empty` | Move that old file somewhere else, such as a folder of its own. Don't delete it |
| `the suppression file (...) was not found` | Put `data/suppressed_recipients.txt` back. An empty file is fine if nobody opted out by hand |
| `... could not be read` | Open the file and save it again as plain text or CSV |
| `outreach_send_log could not be read` (or another table) | Check the internet connection and the keys in `.env.local`, then run it again |

Have another record of past sends, such as an export you recovered? Add it, as many times as needed: `--history C:\ScopeIron-Local\old-sends.csv`. Any text or CSV file with the addresses in it works.

`--no-send-history-exists` tells the import that nobody was ever emailed outside this system, so a missing or empty tracker is expected. **Don't use it for Scope Iron: people were emailed by hand before the database existed.** It excuses nothing else: a tracker that is there is still checked, and a `--history` file you name must be there and have addresses in it.

**Where an address may come from.** Only the business's own website. The importer refuses directories, review sites, social pages, job ads, news stories, permit and tender sites, and contact databases, even if you put one in `website`. It also refuses a site that several different businesses in the file claim as their own, because that is a list. Those places can tell you a business exists. Then go to its own site for the address.

Re-running a file is safe: anything already imported counts as "already contacted", and the insert skips existing addresses. A real import is recorded in `automation_runs` (job `lead-import`, counts only).

**The hand tracker is required for `--write`.** It lives at `C:\ScopeIron-Local\outreach_tracker.csv`, on this PC and outside OneDrive, so prospect addresses never sync to the cloud. `OUTREACH_TRACKER_PATH` overrides it, but a path inside OneDrive is refused unless you add `--allow-onedrive` (or set `OUTREACH_ALLOW_ONEDRIVE=1`). If the tracker isn't there, `--write` refuses before it touches the database. If an old tracker is still on the Desktop or OneDrive Desktop, where the desktop sender kept it, `--write` and the rebuild stop and ask you to move it; nothing is moved or deleted for you.

### If the tracker is lost

The desktop sender sent through Resend, then Brevo (from early December 2026), so their send history is the record of who was emailed by hand:

```
node outreach/rebuild-tracker.cjs            (preview: counts only)
node outreach/rebuild-tracker.cjs --write    (creates C:\ScopeIron-Local\outreach_tracker.csv; never overwrites one)
```

It reads `RESEND_API_KEY` and `BREVO_API_KEY`, and stops if either is missing or can't be read, so it never writes a partial tracker. Providers keep limited history: on Dec 27, 2026 Resend listed sends from Nov 30 and Brevo from Dec 6. Anything the desktop sender sent before Nov 30 is not covered.

### Recovering older prospects

`outreach_prospects` holds the earlier prospect list. To turn what still qualifies into a lead file for review:

```
node outreach/recover-prospects.cjs          (writes outreach/recovered-leads.csv, git-ignored; imports nothing; an output path inside OneDrive is refused)
```

It carries over only addresses published on the business's own site (`implied_conspicuous_publication` becomes `published_business_address`). It skips test records, do-not-contact rows and other consent bases, then loads each source page today: the address must still be there and the site must not ask for no unsolicited email. If one of its pages can't be read, it is left out. `website` is filled in only when the address is on the same domain as the page. Otherwise the import refuses the row until you check whose site it is and fill it in. Rows that pass get today's `found_on`. Review the companies (is each one a business that does the work?), then run the file through `import-leads.cjs`, preview first.

### Finding new businesses (OpenStreetMap)

`outreach/discover-leads.cjs` finds electrical, plumbing, HVAC and carpentry contractors in BC, AB, SK, MB, ON, NB, NS, PE and NL. Quebec is left out until the French copy exists, and the importer refuses `QC` rows. It reads only: nothing is imported.

```
supabase db query --linked -f outreach/discovery-snapshot.sql > C:\ScopeIron-Local\known-snapshot.json
node outreach/discover-leads.cjs --snapshot C:\ScopeIron-Local\known-snapshot.json
node outreach/discover-leads.cjs --snapshot C:\ScopeIron-Local\known-snapshot.json --trades carpenter --out C:\ScopeIron-Local\carpenters-1.csv
```

`--trades` picks from `electrical,plumbing,hvac,carpenter`. Left out, it looks for all four. `--provinces SK,AB` and `--limit 50` narrow it further.

The snapshot query only selects. Delete the snapshot after the run, because it holds addresses. With `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, leave out `--snapshot` and the script reads the database directly (selects only).

1. **Find.** OpenStreetMap (Overpass API, one query per province with a pause between) lists businesses tagged `craft=electrician`, `plumber`, `hvac`, `carpenter`, `joiner` or `builder`, or as a construction company, that have a website. The map has no tag for framing or renovation, so builders and construction companies are looked at too, and most of the big ones are turned down in step 3. OpenStreetMap is used only to find that a business exists. Social and directory pages are not counted as the business's own site.
2. **De-duplicate before fetching anything.** Like the import, it stops if the tracker or the opt-out file is missing, or the tracker is empty. It skips businesses already in leads, the send log, prospects, suppressions, unsubscribes or the hand tracker: same website, email domain (not free mail) or company name.
3. **Check the business's own site.** It honours robots.txt: a missing file allows all, and a server error allows nothing. It makes at most one request a second per site, as `ScopeIronLeadCheck/1.0`, and reads only the home page, `/contact` and `/contact-us`. A site is turned down if any of those pages asks not to be sent unsolicited or marketing email (about 40 wordings are tested, in English and French, including notices in picture text and form hints), if one of the pages can't be read (blocked, an error, or robots.txt says no) so a notice can't be ruled out, or if it doesn't use at least two words for its trade. A carpenter's site must name carpentry, framing or renovation itself: decks or drywall alone are not enough. The address must be shown on the page: a `mailto:` link or visible text, including `[at]` and `&#64;` forms. It must be on the business's own domain; free mail counts only when the business's own page shows it, and other domains never count. Role addresses (`info@`, `office@`) come first.
4. **Write.** It writes at most 100 rows, with the exact page URL, today's UTC date and a relevance line from what the site lists. They go to `C:\ScopeIron-Local\discovered-leads-batch-1.csv`, or `--out`, which is refused inside OneDrive. An existing file is never overwritten. Every row passes `checkRows` before it is written. It prints counts, company names and page URLs, never addresses.

**What you see:** how many businesses the map listed, how many were skipped as already known and why, how many sites were turned down and why, then one line per business that passed, with its page.

**Before importing, open each page.** The script reads at most three pages, so a notice on another page, such as a terms page, is yours to catch. Delete any row that isn't right.

Review the list, then run it through `import-leads.cjs`, preview first. Business listings © OpenStreetMap contributors, ODbL.

## No other way in

`import-leads.cjs` is the only way to add leads. The SQL and n8n import that used to be described here is gone, and `scripts/import-leads-to-supabase.cjs` now refuses to run: neither could see who was emailed by hand, so both could email someone twice.

The sender checks the opt-out lists again right before every email, so someone who unsubscribes after the import is still skipped.

## Warm-up and limits

| Week | Emails a day | Per run |
| --- | --- | --- |
| 1 | 30 | 3 |
| 2 | 75 | 8 |
| 3 | 150 | 15 |
| 4 and later | 250 | 25 |

- **Hours:** every day of the week, holidays included (by choice: `weekdays` lists all seven days and `skipFederalHolidays` is false in `warmup-schedule.json`), 8:00 a.m. to 4:00 p.m. in the recipient's province or territory, in every one except Quebec (no French copy yet, so `QC` is left out of `provinceTimezones`). Set `skipFederalHolidays` to true to skip Canadian federal holidays again. The warm-up counts a week as 7 sending days (`sendingDaysPerWeek`), so a cap still lasts a calendar week.
- **Runs:** Vercel calls the sender once in every hour from 5:00 a.m. to 5:00 p.m. Saskatchewan time (America/Regina), at any minute of that hour, every day of the week (13 schedules in `vercel.json`, written in UTC), and the site's daily job makes one more call: 14 calls a day, which is `runsPerDay` in `warmup-schedule.json`, so each run sends at most the daily cap divided by 14. Saskatchewan does not change its clocks, so every province gets 8 of those runs inside its own 8-to-4 window all year (8:00 a.m. to 3:00 p.m. local, 8:30 to 3:30 in Newfoundland). It replaced the hourly n8n workflow (`n8n/scopeiron-outreach-engine.json`) on 2026-12-30. Keep that one unpublished: with both on, the daily cap still holds, but the day's emails go out in half the time. If the schedules change, set `runsPerDay` to the new number of calls a day so the cap still spreads over the day. The cap is checked again before every email. Two runs at the same moment could pass it by one.
- **The lower cap wins:** `daily_cap` in `outreach_settings` still applies. If it is 50, week 2 and later send 50.
- **Weeks move on sending, not the calendar:** a week is 7 days (`sendingDaysPerWeek`) that each reached at least half the cap. Pausing doesn't jump you to a bigger cap. Sends before `countSendsFrom` don't count.
- **Skipped automatically:** marketing opt-outs, suppressed addresses and domains, and anyone Brevo reports as a hard bounce or spam complaint in the last 90 days.
- **If Brevo refuses an email:** the run stops. A problem with the key, credits or rate limit puts the lead back in the queue; anything else marks that lead `uncertain` with the reason in `last_error`. Neither counts toward the cap.
- **Stops for review:** one spam complaint in the last 7 days, or two or more bounces that are over 3% of the last 7 days' sends. It starts again by itself once they are 7 days old, so switch `sending_enabled` off if you want it to stay stopped.
- **One sender can pause on its own:** any spam complaint, or over 2% of its emails bounced with at least 2 bounces (3 for `outreach@scopeiron.ca`), in 7 days. With one sender on, that stops all sending. See `docs/sending-domains.md`.
- **Every send is logged:** `outreach_send_log` has the template, subject, consent basis, source and outcome. If the log can't be written, the email doesn't go.
- **Caps count the log, not the lead row:** the daily cap, warm-up, domain cap and bounce stop-rule all count `outreach_send_log` rows (`attempted`, `sent` and `uncertain` count; `refused` and seed rows don't). A follow-up overwrites `outreach_leads.sent_at`, so counting that column used to erase earlier steps from the cap.
- **Stranded claims heal themselves:** claiming a lead sets `status = 'processing'` and `sent_at = now`. If a run crashes after claiming, the next real run reaps claims older than 30 minutes before sending anything, from send-log proof only: no log row means nothing was sent, so the lead goes back in the queue; a `sent` row restores `sent`; a `refused` row goes back to pending/`sent`; an `attempted`/`uncertain` row may have gone out, so the lead becomes `uncertain` and is never retried automatically. Dry runs and the scoreboard report `stuckProcessing` without writing. If stranded claims can't be read or healed, the run sends nothing.
- **Fails safe:** if a list, the cap, the template or Brevo's bounce report can't be read, the run stops and sends nothing.

Sending needs all of these: `dryRun` false in n8n, `sending_enabled` true in `outreach_settings`, `OUTREACH_ENABLED` set to exactly `true` (missing or anything else blocks sending), a successful seed test in the last 30 days (the sender refuses without one, and dry runs report `seedReady`), `BREVO_API_KEY`, `BUSINESS_MAILING_ADDRESS`, a valid `sending-domains.json`, and each sender in use verified in Brevo (a new one also needs one successful seed test from its own address). The site's daily job has its own preview switch, `OUTREACH_DRY_RUN`. **Once `sending_enabled` is true, the daily job sends even if n8n is still on dry run.**

## Seed test, before the first real batch

`POST /api/cron/outreach` with `{ "seed": true, "dryRun": false }` sends the real email to support@scopeiron.ca and hello@scopeiron.ca only. It takes no other address and works while `sending_enabled` is false. It needs `OUTREACH_ENABLED=true` and the send log table.

1. Run it and check that both emails arrive, not in spam.
2. Press unsubscribe in one of them and run it again. That inbox must come back as `opted out`.
3. Only then switch `sending_enabled` on, and only with leads that have proof of consent. A dry run with `{ "seed": true, "checkSender": true }` reports readiness (`outreachEnabled`, `brevoConfigured`, `addressConfigured`, `senderVerified`, and `sendersVerified` for each listed sender) without sending.

`scripts/send-outreach.cjs` is retired as a sender (preview only): it bypassed the caps, hours, bounce pull, seed gate and send log. The site engine above is the only sender.

## Templates

Every template must keep `{{UNSUBSCRIBE_URL}}`, `{{BUSINESS_ADDRESS}}` and `{{CTA_URL}}`; the sender refuses one without them, and the seed test checks all seven templates load before a real batch can run. `{{BUSINESS_ADDRESS}}` comes from the `BUSINESS_MAILING_ADDRESS` setting in Vercel. Don't type an address into these files. A PO box is fine.

| Placeholder | Filled with |
| --- | --- |
| `{{GREETING}}` | The lead's personalized line, or "Hi Sam," |
| `{{COMPANY_NAME}}` | Company name |
| `{{BUSINESS_ADDRESS}}` | Your mailing address |
| `{{UNSUBSCRIBE_URL}}` | A signed one-click link for that person |
| `{{JOB}}` | The job that page prices, such as "a 200 A service upgrade" (used by step 2) |
| `{{PRICE}}` | The subscription price from `lib/plan.ts`, so it gains "+ tax" on the same day as the site (used by step 2) |
| `{{CTA_URL}}` | The trade's free calculator page, opened on the lead's own province (`?province=AB`), with UTM tags for step, trade and subject variant |

## Sequence

Three steps, all through the same sender, caps, opt-out checks and send log as step 1:

| Step | Template | Due |
| --- | --- | --- |
| 1 | `step-1-{trade}` (electrical, plumbing, hvac, carpenter, or general) | When imported and ranked |
| 2 | `step-2-followup` | 4+ days after step 1 was sent |
| 3 | `step-3-breakup` | 7+ days after step 2 was sent |

Steps 1 and 2 link to the trade's quote calculator. Step 3 pitches the holdback calculator, so it links to `/free-calculators/holdback`. Steps 2 and 3 also say the full app is free for 7 days with no credit card, and step 2 gives the price after that.

- **State comes from `outreach_send_log`**, not a status column: a follow-up needs log proof the earlier step was sent. A reply, bounce or unsubscribe moves the lead out of `sent`, which ends its sequence. Mark replies when they land in the support inbox — see Replies below.
- **Stale follow-ups never send:** over 45 days since the previous step, the sequence is over.
- **Every due follow-up is found:** a finished sequence stays `sent`, so each run reads sent leads touched 4 to 45 days ago, oldest touch first, 100 at a time with their send log, until it has 200 due (at most 2,000 read). New leads are ranked from the 200 oldest pending in open provinces.
- **Follow-ups take up to half of each run** (they convert better than first touches); new leads fill the rest. Every step counts toward the same daily cap and warm-up.
- **`OUTREACH_MAX_STEP`** in Vercel caps the sequence: `1` = first touch only, blank = all 3, anything unparsable = 1.
- **Ranking:** when the cap is smaller than the queue, leads are scored — express consent first, then existing relationship, disclosed, published; core trades before general; every province ranks the same; a named person and a personalized line beat a generic inbox; fresher consent proof beats stale.
- **One domain, two a day:** no company domain gets more than 2 emails in a day across all steps and addresses.
- **A/B subjects:** each template's second line, `Subject-B:`, is the B variant. New emails split 50/50 by address and step until one subject clearly gets more opens; then it gets about 80% of them (rules and limits: `docs/campaign-attribution.md`, "Subject line test and automatic winner"). A retry keeps its subject. The calculator link carries `utm_campaign=step{n}-{trade}` and `utm_content=subject-{a|b}`, so replies and signups can be tied back to a step, trade and subject.
- **Scoreboard:** `POST /api/cron/outreach` with `{ "scoreboard": true }` (cron secret) returns counts only — queue by trade/province/consent, sends by step, follow-ups due, bounces, complaints, seed and cap state. No addresses. n8n can poll it; scale only while complaints stay at zero and bounces stay under the stop rule.

## Replies

Replies land in the support inbox and are classified by a human. Nothing reads or answers them automatically, and marking one never sends email. `POST /api/cron/outreach` (cron secret) with:

```json
{ "dryRun": false, "reply": { "email": "shop@example.ca", "classification": "interested", "note": "Asked for pricing" } }
```

Without `dryRun: false` it only previews. Classifications: `interested`, `not_interested`, `unsubscribe`, `bounce`, `out_of_office`, `wrong_person`, `other`. Every class ends the sequence. `not_interested`, `unsubscribe` and `bounce` also go on the suppression list (even if no lead row carries the address); the rest move the lead to `replied`. The class, time and note are stored on the lead (`reply_classification`, `replied_at`, `reply_note`). The classes that move a lead to `replied` need `20261225130000_outreach_leads_status_replied.sql`; production has it (recorded in its migration history, and its status check takes `replied`: read-only check, 2026-12-27). A database without it refuses `replied`, by hand too: marking answers that the lead could not be updated, and the lead can still get the next step. In n8n, a manual HTTP node with the payload above is enough — do not wire it to an inbox trigger that classifies on its own.

Brevo's webhook has no reply event, so replies are never linked to a lead automatically. The daily review: open the support inbox, find replies to outreach (subject starts `Re:` and matches a template subject), and mark each one with the call above. A quote request or a consultation enquiry is `interested`, with what they asked for in `note`; the database's class list has no separate class for them. An auto-reply is `out_of_office`. A bounce notice from a mail server is `bounce`. Never send an AI-written answer to a prospect without Kyle's approval. The daily report counts the replies marked that day by class.

## Monitoring

- **Brevo's webhook** (`/api/email/brevo-webhook`, `lib/brevo-events.ts`) is live. It refuses a request without the secret (401), stores each event once (`event_key` is a hash of what Brevo sent), keeps Brevo's own timestamp (`occurred_at`), links the event to its lead through the send log's message id, stores a clicked link's path only, and suppresses hard bounces, invalid addresses, spam reports and unsubscribes. Brevo's `request`, `deferred` and `error` events are acknowledged and not stored: the table's event check has no place for them, and widening it needs a migration. The report reads them from Brevo's event log instead.
- **Daily report** (`lib/outreach-report.ts`): `POST /api/cron/outreach` with `{ "report": true }` (cron secret; optional `"date": "YYYY-MM-DD"`, an America/Regina day). Counts only. Attempts come from the send log: attempted, accepted by Brevo (a message id came back), refused by Brevo, held back by a cap, uncertain, in flight. Delivery comes from Brevo's event log (by message id) and the webhook, each message counted once per outcome: delivered, awaiting confirmation, deferred, soft and hard bounced, blocked, invalid, error, spam complaints, unsubscribed, opened. Also: suppressions and marked replies for the day, cap, remaining allowance, warm-up week, eligible pending leads, follow-ups due, and alerts. Previews never write the send log, so they are never counted.
- **The operator email**: the daily cron (09:00 Regina) emails yesterday's report to `OPERATOR_EMAIL`, once per date (an `automation_runs` row, job `outreach-report`). `{ "report": true, "email": true, "dryRun": false }` sends it by hand, with the same once-per-date rule. It never emails a lead.
- **Stop rules, unchanged**: one spam complaint in 7 days, or 2+ bounces over 3% of 7 days' sends, stops every real run. New: a run also stops for review when one address got the same step twice in 7 days. That should never happen, so it means a send safeguard failed. Nothing restarts sending after `sending_enabled` is switched off; only a person turns it back on.
- **Overlapping runs**: every send is logged as `attempted` before Brevo is called, and the run counts again right after. A run that finds the day over its cap, or the domain over 2, holds back (`refused`, detail `held back: …`) and puts the lead back. Two runs can both hold back, but never both send past a cap. Claiming a lead (`pending` → `processing` only while still pending) already stops two runs emailing the same person.
- **Alert thresholds** (warnings only; none of them stops sending): an accepted email with no delivery outcome after 2 hours; 2 or more refused plus uncertain Brevo calls in a day; any uncertain send; any send stuck mid-send; any hard bounce, soft bounce, block or error; 2 or more unsubscribes over 7 days that are also over 2% of 7 days' sends; Brevo reporting deliveries the webhook never recorded; fewer eligible leads than 3 days at today's cap. Critical: a stop rule in force, a paused, unverified or untested sender, a refused `sending-domains.json`, a spam complaint, Brevo refusing the key (401/403), counted sends over the cap, an address sent the same step twice, a domain over 2.

## Database shape

`supabase/migrations/20261220120000_outreach_canonical.sql` records the full shape of `outreach_leads`, `outreach_settings`, `outreach_suppressions` and `outreach_send_log` (including the reply columns and an index on `outreach_send_log.lead_id`). It is recorded as applied in production, but production's tables already existed, so its table definitions were skipped there and checks written only inside them never landed: production's status check was left without `replied`, which `20261225130000_outreach_leads_status_replied.sql` adds. It is idempotent. It adds columns, indexes and the `reply_classification` check, and turns row level security on with service-role-only grants. It inserts the settings row (sending off) only when that table is empty, so it never flips an existing `sending_enabled`. Its own header still says NOT APPLIED; that is out of date, and the file is left as it is because it is applied.

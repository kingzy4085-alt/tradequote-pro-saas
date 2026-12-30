# Automated prospect discovery: implementation plan

Status (Dec 30, 2026): **phase 1 is built for OpenStreetMap, for all four trades** (`outreach/discover-leads.cjs`, how to run it is in `outreach/README.md`). It is run by hand and writes a list to review. The licence registries, the weekly schedule and the monthly re-check below are still only a plan. Each phase needs Kyle's approval, and no prospect is imported or emailed without it.

## Goal

Keep about 2 weeks of eligible leads queued (420 at the full 30-a-day warm-up rate), found and qualified automatically, with every row carrying the same CASL proof the importer already demands.

## What exists today (audit, Dec 27, 2026)

| Tool | What it does | State |
|---|---|---|
| `sales/prospect-research.md` + `.csv` | 45 Western Canada electrical contractors, fit-scored by hand from their homepages (Nov 7). | 43 are already leads. JESCO (no address found by script; the notes say the homepage showed one, so check it in a browser) and Western Electrical (phone only) are left. |
| `scopeiron-private-lists/sales/prospects-western-canada.csv` | 70 rows, 49 from the ECAS member list, 21 from web search. | 44 already emailed or leads, 3 bounced or opted out, 23 have no address. Nothing new. |
| `outreach_prospects` table | The earlier system's prospects (51). | 11 still qualify (see the recovery report in the PR). |
| `outreach/recover-prospects.cjs` | Re-checks old prospects on their source page and writes a lead CSV. | New in this PR. |
| `outreach/import-leads.cjs` | Validates proof, drops opt-outs, hand-sent addresses, known leads and same-business duplicates. | Improved in this PR. It is the single gate for discovery output too. |
| `scripts/format-validate-leads.ps1`, `scripts/import-leads-to-supabase.cjs` | Desktop-era queue builder and CSV helpers. | The queue builder belongs to the retired desktop sender. Only the CSV helpers are still used. |

The table is the state on Dec 27, before discovery was built. The CSV importer that ran from `scripts/import-leads-to-supabase.cjs` has since been retired.

## The legal line this design follows

CASL lets ScopeIron email a business address without asking first only when the business **conspicuously published it itself**, nothing near it says not to send unsolicited email, and the email is about the recipient's work. The burden of proof is ScopeIron's. The Federal Court of Appeal (CompuFinder, 2020) said this does **not** cover addresses mined from third-party directories. So:

- **Directories, registries and maps are used only to find that a business exists** (name, trade, town, website).
- **The address itself must come from the business's own website**, and that page URL is stored as `consent_source`.
- A page with a "no solicitation" or "no unsolicited email" notice rules the business out.
- No contact forms, phone numbers, social media messages or texts. Email only, under the existing warm-up and caps.

## Sources

Use only sources whose terms allow this use. Check each one's terms of use and robots.txt before building its adapter.

| Source | Gives | Use |
|---|---|---|
| Technical Safety BC "Find a Licensed Contractor" | BC licensed electrical (and gas) contractors with contact details. | Find businesses. Licence status is also a fit signal. |
| TSASK "Find a licensed Contractor" | Saskatchewan licensed electrical, gas and plumbing contractors. Licensing moved here from SaskPower in 2018. | Find businesses. |
| ECAS member list (ecasask.ca/contractors) | Saskatchewan electrical contractors. | Already used. Find businesses only. ECAS itself is an association, not a prospect. |
| Provincial associations (for example, electrical contractor associations in AB and MB, and plumbing and HVAC associations) | Member names and websites. | Find businesses. |
| OpenStreetMap (Overpass API, ODbL) | Businesses tagged `craft=electrician`, `craft=plumber`, `craft=hvac`, `craft=carpenter`, `craft=joiner` or `craft=builder`, or `office=construction_company`, often with a website. | Find businesses. Free, with attribution. |
| The business's own website | The published address, the work they do, and any refusal notice. | **The only source of the address and the proof.** |

**Triggers.** A building permit, a job ad or a news story can also tell us a business exists. It works the same way: the name only, never the address. The importer refuses a published address whose page is on any of these.

**Not used:** Google Maps or Places scraping (against its terms; the Places API needs billing), Yellow Pages and 411 scraping, LinkedIn, Facebook, BBB, Apollo, ZoomInfo and similar email databases (no conspicuous-publication proof, and some are paid), CAPTCHA or login bypass, and any page robots.txt disallows.

## Pipeline

1. **Discover (weekly).** Each source adapter yields `{company, trade, province, city, website, found_via}`. Results are stored in `outreach_prospects`, which already exists. A new column (for example `found_via`) would need a migration, so first try fitting it in `source_label` and `evidence_note`.
2. **De-duplicate before any fetch.** Skip a business already in `outreach_leads`, `outreach_send_log`, `outreach_prospects`, `outreach_suppressions` or the hand tracker. Match on normalised name, website host and email domain, with the same rules as `filterLeads`.
3. **Qualify from the business's own site.** Fetch at most 3 pages (home, `/contact`, `/contact-us`) with an identifying user agent, about 1 request per second per host, honouring robots.txt.
   - Extract addresses on the business's own domain first, with free-mail addresses only if shown on its own page.
   - Reject a page that has a refusal notice.
   - Record the exact page URL and today's date.
4. **Score fit.** Use rules from `sales/prospect-research.md` (industrial and commercial = high, mixed = medium, residential-only or not a contractor = low). Use the existing AI tooling only as a suggestion, never as proof.
5. **Write a lead CSV.** Use `outreach/leads-template.csv` columns, with relevance written from what the site says the business does. Write it to a git-ignored file.
6. **Human review, then import.** Kyle reviews the list (company, fit, page). `import-leads.cjs` previews, then `--write` once approved. Nothing skips this gate.
7. **Re-check before the first email.** The sender already requires `consent_found_on` within a year. Add a monthly re-fetch of pending leads' source pages that marks a lead `dnc` if its address is gone or a refusal notice appears.

## Where it runs

Run it as an n8n workflow (Schedule → per-source HTTP nodes → Code node for de-duplication and extraction → write CSV or `outreach_prospects`), or as a Node script on the same machine as n8n. It should not run on Vercel: page fetching is slow, and it has nothing to do with the web app. It needs no new paid service.

## Phases

| Phase | Work | Approval needed |
|---|---|---|
| 1 | OSM and one registry adapter, de-duplication, site qualifier, CSV output. Dry run only. | Kyle approves the sources. |
| 2 | Weekly schedule writing to `outreach_prospects` (no migration if the existing columns suffice). | Kyle approves database writes. |
| 3 | Monthly source re-check of pending leads. | Kyle approves marking leads `dnc` automatically. |
| 4 | Other trades (plumbing, HVAC, carpentry). Built: pick them with `--trades`. | Kyle approves each list. |

## Tests to write with it

Each source adapter is tested against saved fixture pages: no live network in CI. Other tests:

- the refusal-notice detector;
- address extraction (obfuscated `[at]` and `&#64;`, images ignored, other domains ignored);
- de-duplication against every table and the tracker;
- robots.txt and rate-limit handling;
- every CSV row passing `checkRows`.

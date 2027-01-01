# Where signups come from

Every new trial is kept with the channel that brought it. See it at **https://scopeiron.ca/operator/signups**.

## Links to paste

Always paste one of these instead of plain `scopeiron.ca`. Without the tags, a Facebook visit shows only as
"Facebook, type unknown", and a link opened from a message or an app often shows as "Direct or unknown".

| Where | Link |
|---|---|
| Facebook message, **replies only, never a cold message** | `https://scopeiron.ca/?utm_source=facebook&utm_medium=dm&utm_campaign=launch-sk-ab&utm_content=fb-dm` |
| Facebook group | `https://scopeiron.ca/?utm_source=facebook&utm_medium=community&utm_campaign=launch-sk-ab&utm_content=fb-group-NAME` |
| Facebook Page | `https://scopeiron.ca/?utm_source=facebook&utm_medium=organic-social&utm_campaign=launch-sk-ab&utm_content=fb-page-pinned` |
| LinkedIn | `https://scopeiron.ca/?utm_source=linkedin&utm_medium=organic-social&utm_campaign=launch-sk-ab&utm_content=linkedin-page` |
| Instagram bio | `https://scopeiron.ca/?utm_source=instagram&utm_medium=organic-social&utm_campaign=launch-sk-ab&utm_content=ig-bio` |
| Directory: G2 | `https://scopeiron.ca/?utm_source=g2&utm_medium=directory&utm_campaign=directory-listing&utm_content=listing` |
| Directory: Capterra, GetApp, Software Advice | `https://scopeiron.ca/?utm_source=capterra&utm_medium=directory&utm_campaign=directory-listing&utm_content=listing` |
| Directory: AlternativeTo | `https://scopeiron.ca/?utm_source=alternativeto&utm_medium=directory&utm_campaign=directory-listing&utm_content=listing` |
| Directory: SaaSHub | `https://scopeiron.ca/?utm_source=saashub&utm_medium=directory&utm_campaign=directory-listing&utm_content=listing` |
| Any other directory | `https://scopeiron.ca/?utm_source=SITE&utm_medium=directory&utm_campaign=directory-listing&utm_content=listing` |

- `NAME` is a short name for the group, `SITE` the directory's name. Use small letters, numbers and hyphens, no spaces:
  `fb-group-sask-electricians`.
- For a single post, change the last part to the post's name, such as `change-order-01`.
- Never put a person's name, email or phone number in a link. The app drops addresses and phone numbers.
- Outreach emails tag their own links.
- Before you try a link yourself, open `https://scopeiron.ca/?sip_self=1` once in that browser. Trials from it are then kept as our own tests and left out of the counts.

## How the channel is chosen

The first visit decides, if it had tags or came from another site. Otherwise the first tagged link does. The last tagged
link is shown beside it. First match wins:

1. Source `outreach` or `brevo` with medium `email`: outreach email.
2. Medium `paid_social`, `cpc` or `ads`: paid ad.
3. Source `facebook`, `fb` or `messenger`: medium `dm` is a message, `community` a group, `organic-social` the Page or a post, anything else "Facebook, type unknown".
4. Source `linkedin`, `instagram` (or `ig`, which Instagram adds itself) or `google`: that channel.
5. Medium `directory`: directory listing.
6. Any other tag: other website.
7. No tags, by the site they came from: Messenger, Facebook (type unknown), LinkedIn, Instagram, a known directory, or a search engine. A search that landed on a free calculator counts as Free calculators. Any other site is shown by name. A webmail site, such as Gmail, only says an email was opened, so rules 8 and 9 come before it.
8. No tags and no site, but the first page was a calculator: free calculators.
9. Their answer to "How did you hear about us?", marked as their own answer.
10. Direct or unknown. "Not recorded" means nothing was kept: a company from before this existed, or a browser that asks not to be tracked and gave no answer.

If the answer names another channel than the link, both are shown and marked "differs".

## What is kept, and who sees it

- Table `company_signup_sources`, one row per company, written once when the company is created: link tags, the other site's name, first page, times, the answer, and whether it is our own test. No names, emails or phone numbers. Only the server can read it. Closing a company removes its row, and its trial from the counts.
- A browser that sends Do Not Track or Global Privacy Control leaves only its answer.
- If the save fails, or the table is not there yet, setup carries on as normal. The page then falls back to the signup link in `growth_events`.
- The new-company email to `OPERATOR_EMAIL` also gives the channel and the answer.
- The page opens only for a confirmed sign-in with the address in `OPERATOR_EMAIL`, or one listed in `OPERATOR_LOGIN_EMAIL`. Anyone else gets "page not found". It is linked only from that person's own My Account page.
- "Estimate" is a first estimate that isn't the sample, "Proposal" a first proposal shared, "Subscribed" a subscription paid at some point: the same rules as `docs/funnel-scoreboard.md`.

Code: `lib/signup-source.ts` (rules and answers), `lib/signup-record.ts` (saving), `lib/signup-report.ts` (the page's numbers), `lib/operator.ts` (access). Tests: `tests/signup-source.test.ts`, `tests/signup-source.db.test.ts`.

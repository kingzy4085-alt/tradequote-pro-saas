# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

## 2026-12-30: replies and opt-outs stop the sequence by themselves (PR #199)

- **Changed:** `POST /api/email/inbound-reply` records a reply or an opt-out and ends that lead's follow-ups. An n8n workflow reads mail sent to `hello@`, `support@` and `outreach@` and feeds it. Opt-outs are heard in English and French, however they are signed or placed, and also stop trial emails. Address matching is exact and ignores capitals. Out-of-office answers, customers' mail and second messages change nothing.
- **Tests:** full suite 4,347 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged and the workflow is switched on.
- **Blocked:** the Gmail account that receives support mail has to be connected in n8n.
- **Declined by Kyle on 2026-12-30:** forwarding support mail to a second mailbox (`docs/reply-handling.md`).

## 2026-12-30: the funnel from email to trial, in one read-only answer

- **Changed:** `GET /api/cron/scoreboard` takes `from` and `to`, and returns sent, delivered, opened, clicked, site visits, trial button, signup started, signup submitted and trials started by campaign, step and trade. It names the step after the click that loses the most, comparing only what was recorded over the same time, and lists what was not measured for the whole window. Our own seed test links no longer count as visits. Clicks within a minute of delivery are counted apart as mail scanners.
- **Tests:** full suite 4,331 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged.
- **Blocked:** nothing. Kyle's step: none.

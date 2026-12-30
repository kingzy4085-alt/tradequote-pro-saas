# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

## 2026-12-30: the funnel from email to trial, in one read-only answer

- **Changed:** `GET /api/cron/scoreboard` takes `from` and `to`, and returns sent, delivered, opened, clicked, site visits, trial button, signup started, signup submitted and trials started by campaign, step and trade. It names the step after the click that loses the most. Clicks within a minute of delivery are counted apart as mail scanners.
- **Tests:** full suite 4,329 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged.
- **Blocked:** nothing. Kyle's step: none.

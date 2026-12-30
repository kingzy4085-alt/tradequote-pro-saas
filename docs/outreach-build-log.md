# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

## 2026-12-30: Lead pipeline: carpenters, and nobody emailed twice

- **Changed:** Discovery and import now cover carpenters, framers, renovators and finish carpenters, who get the carpenter email. Every new lead is checked against all leads, the send log, opt-outs and the hand-sent history, in one spelling per mailbox. A missing, empty or unreadable list stops the import and is named. Published addresses must come from the business's own website, and many more "no solicitation" wordings are caught. The two older ways to import (SQL, and the old script) are gone because they skipped these checks.
- **Tests:** full suite 4,422 passed, 2 skipped, 0 failed.
- **Live:** Nothing. These are scripts run by hand on Kyle's PC. No discovery or import was run, and no email settings changed.
- **Blocked:** A real import needs the hand tracker at `C:\ScopeIron-Local\outreach_tracker.csv` and `data/suppressed_recipients.txt`. Sends before Nov 30, 2026 are not in the provider history, so they are only caught if they are in the tracker, the database or a `--history` file.

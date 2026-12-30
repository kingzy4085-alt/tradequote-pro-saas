# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

## 2026-12-30: several sending subdomains

- **Changed:** `lib/sending-domains.json` lists the sending addresses, the warm-up stages and the pause limits. Each subdomain warms up from 20 a day, pauses itself on any spam complaint or on 2 or more bounces over 2% in 7 days (3 or more for `outreach@scopeiron.ca`), and keeps its own follow-ups. It can't send until a seed test from it has gone out. A spam complaint from someone who had already unsubscribed now stops all sending too; before, it was missed. The daily report shows each sender. See `docs/sending-domains.md`.
- **Tests:** full suite 4,371 passed, 2 skipped, 0 failed.
- **Live:** still one sender, `outreach@scopeiron.ca`, and still 30 a day in total. New for it: the pause above. Its 2 bounces in 123 emails don't trigger it. A third would.
- **Blocked:** `outreach@send.scopeiron.ca` stays off until it is added in Brevo, its Brevo code and DKIM records are in DNS, and a seed test from it passes.

# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

## 2026-12-30: subject line test with an automatic winner

- **Changed:** each template's two subjects are now compared by open rate. A clear winner gets about 80% of new emails; until then it stays 50/50. The daily report shows the counts and the state. Step 3's second subject made a claim ("The holdback math most quotes miss"), so it is now a question: "Does your quote allow for the 10 percent holdback?". Webhook events are filed under the subject that really went out.
- **Tests:** full suite 4,349 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged and deployed. No migration and no setting is needed. The daily cap is unchanged.
- **Blocked:** nothing. A first winner needs 100 delivered emails per subject on one template, so expect weeks, not days. Open tracking is imprecise.

# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

## 2026-12-30: city calculator pages, first 8 (PR #198)

- **Changed:** eight pages under `/free-calculators/city/`, one job each, opening on that city in the calculator, with their own trial-button placement (`calc-city-<slug>`). Linked from the calculators index and the matching job page, and in the sitemap.
- **Corrected before review:** the first copy said Calgary, Edmonton, Regina and Winnipeg have their own prices. In the cost book they share their province's figures, and the labour rate is the province's in every city. Each page now states where its figures come from, worked out from the cost book.
- **Tests:** full suite 4,328 passed, 2 skipped, 0 failed.
- **Live:** nothing until this is merged.
- **Blocked:** nothing.
- **Decide before the other 72:** pages for cities that share every price differ only in the city name. Google treats pages like that as doorway pages, which can hurt the whole site. Each new page needs something real of its own.

# Outreach build log

One short entry per pull request: what changed, what is live, what is still blocked. Newest first.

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

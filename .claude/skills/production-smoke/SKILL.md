---
name: production-smoke
description: Run safe public and authenticated QuoteIron Production smoke checks without mutating customer data.
disable-model-invocation: true
---

# Production smoke

1. Test `/`, `/login`, `/api/health`, security headers, and protected-route redirects.
2. Scan static GET API endpoints only; accept 200/204, expected redirects, 400 for missing required public parameters, and 401/403 for protected endpoints. Investigate 5xx or network failure.
3. Use Playwright with a human-entered login. Never store password, cookies, tokens, or storage state.
4. Check authenticated `/dashboard`, `/`, `/job-costing`, and `/projects` for HTTP 200, login redirects, console/page errors, and known database error text.
5. Call authenticated `GET /api/job-costing` directly and report status/content type/body shape.
6. Treat `net::ERR_ABORTED` navigation cancellations as non-failures; report other request failures.
7. Do not invoke mutating methods or create customer data.

Return the standard structured report only.

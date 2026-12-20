# API robustness: guards, limits, and honest ceilings

Shared layer only (`lib/api-guard.ts`, `lib/api.ts`, `lib/rate-limit.ts`,
`lib/pagination.ts`, `lib/roles.ts`, the burst check in `middleware.ts`).
Individual module routes were not edited; the adoption list at the bottom is
for the lanes that own those routes. No paid service, no database migration,
no new environment variable.

## What protects what

| Layer | Where | What it does | Honest limit |
| --- | --- | --- | --- |
| Burst shed | `middleware.ts` + `MemoryRateLimiter` | Per-address, per-minute ceilings on the unauthenticated writes (`/api/leads`, `/api/leads/breakdown`, `/api/events`, `/api/portal/*`, `/api/email/unsubscribe`) and `GET /api/tools/vendor-prices`. Answers 429 + `Retry-After` + `no-store` before a route or the database is touched. | In-memory, per server instance: instances count separately and a restart forgets. It sheds floods; it is not the limit of record. Ceilings sit far above the database limits so a real visitor (or a crew behind one shop address) never meets this one. |
| Database limiter | `lib/rate-limit.ts` → `check_rate_limit` RPC | The authoritative fixed-window limit, shared across instances. Keys are hashes, never addresses or emails (a key containing `@` is now refused). | Fixed window, so a burst can straddle a boundary at up to 2× the limit. Hashed keys keep addresses out of casual reads; an unsalted hash of an email is still guessable by someone holding the table. |
| Body cap | `readJson` / `readJsonObject` (`lib/api-guard.ts`) | Byte cap enforced **while streaming**: a missing or lying `content-length` (chunked) is cancelled the moment the cap passes instead of buffering the whole body first. Hard ceiling 2 MB for any JSON body. Throws `BodyTooLargeError` (a `RangeError`, so existing 413 catches keep working) and `InvalidJsonError` with no parser detail. | The platform still receives the bytes up to the cap. Form-data uploads keep their own checks in their routes. |
| Auth rank | `requireApi` + `hasRank` | Fails closed: a `minRank` outside integer 1–5 (including `NaN` from a missing module config) refuses everyone with a plain 500 instead of letting every role through. Unknown roles allow nothing. | Route authors must still pick the right rank; the guard only catches an unset one. |
| Pagination | `parsePage` | Plain-decimal `limit`/`offset` only (no hex, exponents, `Infinity`), clamped to limit ≤ 200, offset ≤ 1,000,000, junk falls back to defaults. | Offset paging still shifts under concurrent inserts; `mergePages` covers the client side. |
| Error mapping | `dbError`, `jsonError`, `rateLimited` | Plain-English errors, `Cache-Control: no-store` on every API error, `Retry-After` on 429. Database-raised user messages (P0001/22023) are kept only while they look like one: single short line, no internal vocabulary (`relation`, `constraint`, …). Collisions (40001/40P01) → 409 retry; busy database (57014/53300/…) → 503; `PGRST116` → 404. | A trigger message that is plain but still too revealing would pass; keep trigger messages written for contractors. |
| Strict parsing | `isUuid`, `isRecordId`, `parseBoundedInt`, `parseIdempotencyKey` | Reject malformed ids **before** Postgres: nil UUIDs, wrong variants, and numeric ids past int64 (the old `^\d+$` let a 23-digit id through to fail inside the database). Bounded ints reject `0x10`/`1e2`/`5.5`. Idempotency keys are bounded printable tokens. | Helpers only; routes adopt them (list below). |
| Client address | `parseClientIp` / `clientIp` | Validates the proxy-reported address (IPv4/IPv6, brackets/port stripped). Garbage never becomes a limiter bucket key; an unparseable first `x-forwarded-for` entry means the rest of the chain is not trusted either. | Still trusts the hosting proxy to report the chain honestly, as before. Behind no proxy, everyone shares the much larger `unknown` allowance. |

## Fail-open vs fail-closed (deliberate)

- **Auth and validation fail closed.** Invalid rank, invalid limiter
  arguments, unknown bucket, malformed id: refuse.
- **The database limiter's outage mode is the caller's choice.**
  `checkRateLimit` keeps its historical default (fail open, log it) so a
  limiter outage cannot stop signups. `checkRateLimitStrict` /
  `{ failClosed: true }` closes the door instead, for callers guarding
  something costly or abusable (sending email, spending AI credit). An RPC
  that returns no boolean now counts as a failure in both modes instead of a
  silent yes.
- **The burst limiter fails closed on misconfiguration** (bad limit/window
  denies), and its key count is capped so distinct-key floods cannot grow
  memory without bound.

## Public surface, as audited at `acb856d`

- Calculator capture (`/api/leads`, `/api/leads/breakdown`): honeypot, 5–8 KB
  body caps, database limits per address and per email. Now also burst-shed
  in middleware. Email-sending breakdown route should adopt the strict
  limiter (below) so a limiter outage cannot turn it into an open relay.
- Portal (`/api/portal/[token]`): token format checked before the body is
  read, 320 KB cap, database limit in `lib/portal-server.ts`. Now burst-shed.
  Its `portalIp` duplicates the old unvalidated parsing; adopt `parseClientIp`.
- Unsubscribe (`/api/email/unsubscribe`): signed token, confirmation page on
  GET, one-click POST. No body is read. Now burst-shed on POST. GET stays
  unthrottled so mail scanners and the sender's status check keep working.
- Events (`/api/events`): 3 KB cap, strict schema, database limit, always
  204. Now burst-shed well above its database ceiling.
- Vendor prices (`GET /api/tools/vendor-prices`): region/supplier allowlists,
  cached. Now burst-shed per address.
- Stripe webhook: signature verified before anything is trusted, event-id
  idempotency in `stripe_events`. **Deliberately not burst-limited** —
  throttling Stripe only delays billing truth; the signature is the guard.
  Body is read with `request.text()` and no explicit cap; the platform body
  limit is the ceiling. Flagged below, not changed (billing lane owns it).
- Cron routes: own secret checks, not burst-limited (a throttled cron is a
  missed job). Their JSON bodies already go through `readJson`.
- CORS/headers: not touched here; that is the headers lane's partition.
  The only headers added are `Retry-After` and `no-store` on error/429
  responses from the shared helpers.

## Adoption list for route-owning lanes (not done here)

1. `app/api/leads/breakdown/route.ts`, `app/api/proposals/[id]/email/route.ts`,
   AI routes (`app/api/ai/*`, assistant): switch email/AI-spending limits to
   `checkRateLimitStrict` / `consumeUserRateLimit(..., { failClosed: true })`.
2. `lib/portal-server.ts`: replace `portalIp` with `parseClientIp`.
3. Routes casting `readJson` results (`as { ... }`): prefer `readJsonObject`
   so an array/scalar body is a 400, not a downstream surprise. Zod-parsed
   routes are already safe.
4. Routes validating ids with `recordIdSchema` (`lib/validation.ts`): the
   numeric branch is unbounded; adopt `isRecordId` or cap the schema the
   same way (≤19 digits, ≤ int64 max, no leading zeros).
5. `app/api/stripe/webhook/route.ts`: consider `readBodyCapped(request,
   1_000_000)` before signature verification, keeping the raw bytes exact.
6. Money-moving POSTs without an idempotency story (invoice payments,
   portal decision): accept `Idempotency-Key` via `parseIdempotencyKey` and
   store its hash with the record; needs a column, so it waits for a
   migration decision. Billing checkout already keys Stripe calls.
7. `hashForLimit(value, namespace)`: pass a per-bucket namespace at call
   sites so the same address hashes differently per bucket. (Existing keys
   already changed once with this lane: values are trimmed/lowercased and
   namespaced, so open windows reset on deploy — harmless.)
8. 429 responses in routes: use `rateLimited(retryAfterSeconds, message)`
   so every 429 carries `Retry-After` and `no-store`.

## Live proof owed (after merge + deploy)

Production was rate-limited at the hosting layer while this lane was built,
so nothing here is proven live yet. After deploy, signed out:

1. `POST /api/leads` with a >5 KB body → 400/413 plain error, no internals.
2. Burst `POST /api/leads` >20×/min from one address → 429 with
   `Retry-After`; a normal single signup still succeeds.
3. Calculator breakdown email still sends once; portal link still answers;
   unsubscribe link still confirms; vendor prices still load on calculators.
4. Signed in: a normal save (estimate, record edit) still works; an
   oversized save is refused plainly; list paging unchanged.

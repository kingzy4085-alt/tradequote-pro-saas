# Audit log — owner UI spec

Status: **spec only.** This document and `tests/audit-owner-ui.test.ts` are the whole
change: exactly two files. No page, no nav item, no API route, no `lib/` code, no
migration, no table, and no database, email, billing, or secret is touched. Nothing
here is merged or applied by this change, and nothing here approves building,
merging, deploying, or applying anything to production.

Written against `release/v1` at `acb856d` (production `6d8587f`), 2026-12-20.
It specifies the owner-facing read surface for the append-only audit log whose
implementation checklist is Lane CJ (local commit `2a2ce32`, guard 25/25, approval
expired, not assumed merged or pushed). Because that branch may never land, the
decisions this UI depends on are restated here in full; if CJ lands first, reconcile
any drift in the same change that builds this UI instead of letting two specs
disagree.

## Decisions carried from CJ (do not re-litigate in implementation)

- One append-only table, `public.audit_log`: RLS on with no policy, all privileges
  revoked from `public`/`anon`/`authenticated`, `grant select, insert` to
  `service_role` only, blocking update/delete/truncate triggers, no `updated_at`.
  Reads are server-mediated through the service role; there is no direct
  `authenticated` grant and no RLS select policy in v1.
- Exactly 40 actions in the taxonomy and exactly 19 allowlisted scalar metadata
  keys (`batch_size`, `channel`, `consent_basis`, `count`, `dry_run`,
  `environment`, `from_role`, `from_status`, `gate`, `interval`, `migration`,
  `outcome`, `plan`, `provider`, `seed_age_days`, `template`, `to_role`,
  `to_status`, `version`). Adding an action or a metadata key is a migration and a
  spec change, on purpose. The UI filter list below is a subset of the 40, never
  an extension of it.
- **No personal data in the log, and none added by the UI:** no email addresses, no
  names, no phone numbers, no postal/mailing addresses, no IP addresses, no
  user-agent strings, no passwords, tokens, API keys, session ids, invite tokens,
  share links, or signed URLs, no payment card or bank details, no tax numbers, no
  message subjects or bodies, no proposal/estimate contents, no file names, no raw
  provider payloads or error messages, and no free-text notes field. People are
  identified by uuid only.
- **Fail closed:** if the audit insert fails, the gated operation does not proceed.
  That applies to reading the log itself (see `audit.viewed` below).
- Owner-only reads: rank 5 (`owner`), own company only, page size capped at 100,
  newest first, no bulk export in v1. Platform rows (`company_id is null`) are
  never shown to company owners.
- A successful view is recorded as `audit.viewed`; a refused view is recorded as
  `audit.access_refused`. Gate refusals are events, not silence: every refusal row
  carries a coded `reason_code`.
- Retention: everything at least 24 months; billing, closure, wipe, migration, and
  purge events at least 7 years. No automatic deletion job, no ad-hoc delete, ever.
  A purge past the floor is the single exception to append-only, only as its own
  Kyle-approved migration. The UI offers no delete, edit, or purge control.
- Backfill: none. The table starts empty, so the UI must state when logging began
  and an empty log reads as "not recorded yet", never "nothing happened".
- Migration order conflict stands: `20261220200000` is contested by the #140
  public-privilege hardening renumber, which wins it if Kyle approves the renumber,
  so the audit migration takes the next free timestamp — `20261220210000` if free —
  re-checked against the queue at implementation time. Never reuse or renumber an
  already-applied migration. This UI ships with or after the table exists in
  production, never before: a nav link to a page that can only fail closed is a
  broken promise, and fail-closed code must not reach production ahead of the
  approved apply.

## Current state at `acb856d` (inspected — implementation starts from here)

- There is **no audit UI, route, or table** today: no `app/(app)/settings/audit/`,
  no `audit_log` reference in `app/`, `lib/`, `components/`, or `supabase/`, and no
  audit entry in nav, search, or quick actions. If any of that has changed when
  implementation starts, stop and reconcile instead of duplicating.
- Settings pages today are `app/(app)/settings/company/page.tsx`,
  `app/(app)/settings/team/page.tsx`, `app/(app)/settings/billing/page.tsx`, and
  `app/(app)/settings/account/page.tsx` (with
  `app/(app)/settings/account/owner-tools.tsx`). There is no
  settings index page; each is reached from nav.
- Nav is built in `app/(app)/layout.tsx`: the `Company` group lists Company
  Profile (everyone), Team and Billing gated by `hasRank(ctx.role, 4)`, and My
  Account (everyone). The phone bottom bar (`MOBILE_TABS` in the same file) shows
  the first four of Home/Quotes/Clients/Time/Logs/Schedule the role can open.
  `components/app-shell.tsx` renders groups, marks the active item with
  `aria-current="page"`, and its `NavGroup` items are `{ href, label }` only —
  there is no per-item prefetch flag today. Command-palette links come from the
  same filtered groups, so a nav item a role cannot see is also absent there.
- Roles live in `lib/roles.ts`: `owner` 5, `admin` 4, `project_manager` 3,
  `foreman` 2, `electrician` 1, via `ROLE_RANK`/`hasRank`/`ROLE_LABEL`, mirroring
  `public.role_rank()` in the database.
- The owner-only precedent is `app/(app)/settings/account/page.tsx`:
  `OWNER_RANK = 5`, `hasRank(ctx.role, OWNER_RANK)`, and the export/close panels
  render only for the owner while non-owners get one explanatory sentence. The
  rank-4 precedent is Team/Billing: `if (!hasRank(ctx.role, 4)) notFound();` —
  a non-qualifying member gets a 404, not a permission lecture.
- Page context comes from `getPageContext()` in `lib/context.ts` (signed-out,
  no-company, or `ctx` with `user`, `role`, `company`, `canWrite`; never trusts
  client-sent values). API routes use `requireApi({ minRank })` in `lib/api.ts`,
  which returns 401 signed-out, 403 no-company or insufficient rank, and only
  checks subscription state when `write: true` is passed.
- `createSupabaseAdminClient()` in `lib/supabase/server.ts` is the service-role
  client that bypasses RLS; its doc comment limits it to the Stripe webhook,
  billing, invites, leads, and cron, and warns never to use it with user-supplied
  filters. Implementation extends that comment to name the audit reader/writer.
- UI primitives are in `components/ui.tsx`: `PageHeader`, `Panel`, `Label`,
  `Input`, `Select`, `Button`, `Badge`, `Alert` (`role="alert"` for errors,
  `role="status"` otherwise), `FieldError` (`role="alert"`). Buttons and nav links
  carry the 48px phone touch target (`min-h-[48px] lg:min-h-0`) and amber
  `focus-visible` outlines. Settings pages use `export const dynamic =
  'force-dynamic'` and a `PageHeader` back link to `/`.
- Pagination helpers are in `lib/pagination.ts`: `PAGE_SIZE = 50`,
  `DEFAULT_LIMIT = 100`, `MAX_LIMIT = 200`, and `parsePage` clamps `limit` to 200.
  The audit cap of 100 is stricter, so `parsePage` must not be reused as-is for
  this page (see Pagination).
- Filter-from-URL precedent is `app/(app)/alerts/page.tsx`: `searchParams` values
  are validated against an allowlist (`isSeverity`, `getModule`) and anything else
  is treated as absent, never passed to a query. Repeated params arrive as
  `string[]` and fail those checks.
- Company timezone comes from `provinceTimeZone(ctx.company.province)` in
  `lib/provinces.ts` (for example Saskatchewan is `America/Regina`); dates render
  `en-CA`. The audit page follows the company province, not the viewer's device.
- The company-data download is `GET` in `app/api/account/export/route.ts`
  (`requireApi({ minRank: 5 })`, `Cache-Control: no-store`, reading stays open
  after a trial/subscription ends) over the explicit source list in
  `lib/company-export.ts`. `audit_log` is not a module table and not in that list,
  so it is not swept into the download by accident — and must stay out in v1.
- Search (`lib/search.ts`) only queries module tables a role can read, and
  `quickActions` only offers create shortcuts. The audit log is not a module:
  adding it to `lib/modules.ts` would change the module count, search, and menu
  behaviour. It is a settings page, full stop.

## Route and navigation

- Route: `/settings/audit`, implemented as `app/(app)/settings/audit/page.tsx`
  (server component, `force-dynamic`, metadata title `Audit Log · Scope Iron Pro`,
  `robots: { index: false }`). No client component is required in v1; filters and
  pagination are plain links and a GET form, so the page works without JavaScript
  beyond what the shell already needs.
- Nav: one item, label `Audit Log`, in the `Company` group in
  `app/(app)/layout.tsx`, after Billing and before My Account, gated
  `hasRank(ctx.role, 5)` — stricter than Team/Billing's rank 4, matching the
  owner-tools precedent. Non-owners do not see the item at all (hidden, not
  disabled, no lock icon, no "ask your owner" teaser in nav).
- Prefetch must not fake a view: `components/app-shell.tsx` gains an optional
  per-item `prefetch?: boolean` passed through to `Link`, and the Audit Log item
  sets `prefetch: false`. A hover/viewport prefetch writing `audit.viewed` — or
  `audit.access_refused` — for a page nobody opened would corrupt the very record
  this page exists to show. The same applies to any future link to this route.
- Not in the phone bottom bar (`MOBILE_TABS` unchanged), not a quick action, not
  in search targets, not a module, and no help/marketing copy claims it exists
  until it is live and proven signed-in in production.
- Page header: `PageHeader` title `Audit Log`, subtitle in plain words — the
  owner-only record of important account, team, billing, and security events for
  your company — with the same back link shape as the other settings pages.
- Under the header, three short facts, always visible: when logging began (see
  States), that only the company owner can see this page and every view is itself
  recorded, and that there is no download/export of the log. No other chrome: no
  stats cards, no charts, no "security score".

## Access model (server-side, every request)

Nav hiding is cosmetics. The gate is re-checked on the server for the page and
for any API route, on every request, from `getPageContext()`/`requireApi`
context — never from a query param, cookie, or request body.

| Caller | Result | Audit row |
| --- | --- | --- |
| Signed out | Redirect to `/login` (page) / 401 (API) | None — no actor or company to attribute |
| Signed in, no company | Redirect to `/onboarding` (page) / 403 (API) | None |
| Owner (rank 5), own company | Page renders own-company rows | `audit.viewed`, `count` = rows shown |
| Admin (4), project manager (3), foreman (2), electrician (1) | `notFound()` 404 (page, matching Team/Billing) / 403 (API) | `audit.access_refused`, `result = 'refused'`, `reason_code = 'insufficient_role'`, actor uuid + role snapshot, own `company_id` |
| Owner of another company | Sees only their own company's rows; there is no cross-company view for anyone in the app | `audit.viewed` against their own company |
| Anyone, platform rows | `company_id is null` rows (migration, outreach gates/batches, purge) are never shown, counted, or hinted at | — |

Rules that make the table true:

- The company filter is `ctx.company.id` from the server context, applied as an
  equality filter on every query. A `company_id` (or any company identifier) in
  the URL or body is ignored — never read, never honoured. An equality filter
  also excludes `company_id is null` platform rows by construction; implementation
  must not "helpfully" add an `or company_id is null` for completeness.
- Because `requireApi({ minRank: 5 })` returns its 403 before the caller can
  record the refusal, the refusal path resolves context first, writes
  `audit.access_refused` for an authenticated member below rank 5, and only then
  refuses. Signed-out and no-company callers write nothing.
- If the `audit.access_refused` insert itself fails, the caller is still refused
  (404/403) and the failure is logged server-side. A broken log never becomes a
  reason to show the log.
- If the `audit.viewed` insert fails, the rows are withheld and the page shows
  the error state instead (fail closed applies to reads of the log itself). The
  query may have succeeded; unrecorded viewing does not render.
- Each intentional page load, filter submit, and pagination step is a view and
  writes its own `audit.viewed` row with metadata `{ count }` only — the 19-key
  allowlist has no filter keys, so filters are not recorded and no new key is
  invented for them. No debouncing or coalescing that would hide views. Refresh
  and back/forward that re-request the page are new views; that is honest, and
  the copy under the header already says every view is recorded.
- Read access does not depend on subscription state: an owner whose trial or
  subscription has ended can still read the log (same stance as the company-data
  download). Do not gate on `ctx.canWrite`, and do not pass `write: true`.
- The reader uses `createSupabaseAdminClient()` with an explicit column list.
  User-supplied values reach the query only after allowlist validation (below);
  no raw PostgREST `or` strings, no `ilike` search, no client-chosen sort column
  or direction, no client-chosen company. If an API route is added at all
  (`app/api/settings/audit/route.ts`, GET only), it follows the same gate and
  sends `Cache-Control: private, no-store`; a POST/PUT/DELETE on it does not
  exist. The server-component page alone is sufficient for v1 and is preferred.

## What a row shows (and what it never shows)

One row per event, newest first. Columns, in order:

| Column | Source | Rendering |
| --- | --- | --- |
| When | `occurred_at` | `en-CA` date + time with seconds in the company province timezone (`provinceTimeZone`), wrapped in `<time dateTime={iso}>`; the ISO UTC value is the machine-readable form, never a second visible timezone guessing game |
| Event | `action` | Human label from the label map below, with the raw code in smaller muted text so support conversations can name it exactly |
| Result | `result` | Text badge (`Started`, `Succeeded`, `Failed`, `Refused`, `Dry run`) — words, never colour alone |
| Who | `actor_role` snapshot, else `actor_type` | Role label (`Owner`, `Admin`, …) or `System`/`Scheduled job`/`Billing provider` for non-user actors, plus the first 8 characters of `actor_user_id` when present |
| Target | `target_type`, `target_id` | Target type in words plus the first 8 characters of `target_id`; `none` renders as an em dash |
| Reason | `reason_code` | Humanised code (underscores to spaces) when present, else an em dash |
| Details | `metadata`, `request_id` | Behind a `details`/`summary` disclosure: allowlisted metadata key/value pairs and the first 8 characters of `request_id` so a `started` row and its outcome row can be matched by eye |

No-PII rules for rendering, defence in depth on top of the log storing none:

- The UI does not resolve people. No join to `company_users`, no display name, no
  email — not even at render time, and not even for current members. CJ allowed
  render-time name resolution; this spec declines it for v1: role + short id is
  enough to ask "who did this" inside a company the owner runs, and it keeps a
  former member's identity out of a page they can no longer see. Copying the Team
  page's `select('user_id, role, full_name, email, …')` pattern here is a defect.
- Full uuids are never rendered: actor, target, and request ids are truncated to
  8 characters server-side before serialization, so view-source and screenshots
  do not carry whole identifiers. `company_id` and `idempotency_key` are never
  selected for display at all.
- Metadata is scrubbed server-side before rendering: only the 19 allowlisted keys
  with scalar string/number/boolean values pass; any other key, nested object, or
  array is dropped even if a future bug wrote one. Values render as escaped text,
  never as HTML, links, or images.
- An action or result value the label map does not know (a future taxonomy
  addition deployed ahead of this page) renders as its raw code, escaped — the
  page never crashes and never hides the row.
- Nothing on the page is a link into another record. Target ids are not deep
  links in v1; a link would need its own rank check per target type and would
  invite probing ids the owner may no longer be able to open.

## Filters

Exactly three filters in v1 — action, result, date range — matching CJ. There is
deliberately no free-text search: no searching by name, email, target id, or
reason text, because the log holds none of the first two and the rest would turn
the page into a probing tool.

- **Action:** a `Select` labelled `Event`, default `All events`, options grouped
  by area (Company, Data, Demo, Team, Billing, Audit) covering only the
  25 actions that can carry a `company_id` and therefore can ever appear here:
  `company.closure_started`, `company.closed`, `company.closure_failed`,
  `company.exported`, `data.wipe_started`, `data.wipe_completed`,
  `data.wipe_failed`, `data.wipe_refused`, `demo.seed_started`,
  `demo.seed_completed`, `demo.seed_failed`, `demo.seed_refused`,
  `demo.reset_completed`, `team.invite_created`, `team.invite_accepted`,
  `team.invite_revoked`,
  `team.role_changed`, `team.member_removed`, `billing.subscription_started`,
  `billing.plan_changed`, `billing.subscription_cancelled`,
  `billing.payment_failed`, `billing.status_changed`, `audit.viewed`,
  `audit.access_refused`. The 13 platform actions
  (`migration.applied`, `migration.failed`, `migration.refused`,
  `outreach.seed_started`, `outreach.seed_completed`, `outreach.seed_failed`,
  `outreach.seed_refused`, `outreach.batch_started`, `outreach.batch_completed`,
  `outreach.batch_refused`, `outreach.sending_enabled`,
  `outreach.sending_disabled`, `audit.purged`) are not filter options, because
  offering a filter that can never match would advertise platform activity to
  company owners. The claim pair (`claim.manual_released`,
  `claim.release_refused`) is also not offered yet: CJ does not state whether
  claim rows carry a `company_id`, so they stay hidden until the wiring proves
  they are company-scoped, and are added to this list in that same change if so.
  Before building, confirm against CJ's wiring which actions
  actually set `company_id` (claim events especially) and make this list match
  reality in the same change — the filter list, the label map, and the wiring
  must agree.
- **Result:** a `Select` labelled `Result`, default `All results`, options exactly
  `started`, `succeeded`, `failed`, `refused`, `dry_run`.
- **Date range:** `From` and `To` date inputs, interpreted as whole days in the
  company province timezone, `To` inclusive to the end of that local day, converted
  to UTC bounds on the server. Either bound may be left empty. No preset buttons
  in v1 and no maximum range — retention runs to 7 years for some events and the
  owner may legitimately look that far back; pagination is the cap that matters.
- Validation follows the alerts-page pattern: values are checked against
  allowlists server-side; an unknown action/result, or a repeated param arriving
  as `string[]`, is treated as absent and never reaches the query. A malformed
  date or a `From` after `To` is different — that is the owner's typo, so the page
  shows an inline `FieldError`, preserves the entered values, runs no query, and
  writes no `audit.viewed` row. A future date range is valid and simply matches
  nothing.
- Filters live in the URL (`?action=…&result=…&from=…&to=…`) so a view can be
  bookmarked or reloaded; the URL carries only codes and dates, never personal
  data. Changing any filter resets pagination to the first page. A `Clear filters`
  link returns to the bare `/settings/audit`. The form is a GET form with real
  `Label`s — no client-side fetching, no debounce, no live-as-you-type querying
  that would write a `audit.viewed` row per keystroke.

## Pagination

- Page size: default 50 (the house `PAGE_SIZE`), owner-selectable 25 / 50 / 100,
  hard cap 100 enforced on the server by clamping. `parsePage` in
  `lib/pagination.ts` clamps to `MAX_LIMIT = 200`, so it must not be reused
  as-is; either clamp its result to 100 or parse locally, and a test pins that
  `?limit=200` (or `99999`, or `0`, or garbage) can never return more than 100
  rows. CJ's cap is the contract; the helper's default is not.
- Keyset (cursor) pagination, not offset: order by `occurred_at` descending, then
  `id` descending as the tiebreak, and the cursor encodes the last row's
  `(occurred_at, id)` pair. This matters here more than on other lists because
  viewing the log appends an `audit.viewed` row — with offset paging that new row
  would shift every later page and repeat a row; with a keyset cursor, paging
  older is stable and the just-written `audit.viewed` row appears only on a fresh
  first page, which is correct. Fetch `limit + 1` rows to know whether an older
  page exists; the probe row is not shown and not counted in `audit.viewed`'s
  `count`.
- The cursor is opaque (base64url of the pair), validated server-side for shape
  and types; a malformed or tampered cursor falls back to the first page with the
  filters intact, and can never widen the company filter, the action/result
  allowlists, or the page-size cap — those are applied independently of the
  cursor on every query.
- Controls: `Older events` and, when not on the first page, `Newer events` /
  `First page` links carrying the current filters, each a 48px touch target on
  phones. No infinite scroll, no auto-loading, no total-count query: the page
  says how many events are shown on this page, not a grand total that would need
  a second count query and would go stale as views are appended. Page position is
  described in words ("Showing 50 events, newest first") rather than fake page
  numbers a cursor cannot honestly provide.

## Export: none in v1

- No CSV, JSON, PDF, print button, copy-all, or download of any kind for the log,
  and no export API route. The absence is stated on the page (above) so owners do
  not hunt for it.
- The company-data download (`app/api/account/export/route.ts` over
  `lib/company-export.ts`) must not gain `audit_log` as a source in v1. That file
  is the owner's copy of their business records; the audit log is the record of
  who touched them, and bundling the two would hand every export a ready-made
  activity history. An implementation test greps the export sources for
  `audit_log` and fails if it appears.
- A future export is a separate spec and approval: owner-only, company-scoped,
  itself audited (which, under the exact-40 taxonomy, means either reusing
  `company.exported` deliberately or a migration to add an action — decided then,
  not improvised), capped, and `no-store`. Nothing in v1 should be built "ready"
  for it beyond keeping the query server-side.
- Browser print/screenshot of the visible page cannot be prevented and this spec
  does not pretend otherwise; it is one reason rows carry no personal data and
  truncated ids. No print stylesheet is added for this page.

## States and copy

- **Logging began:** the page states the date audit logging was turned on, from a
  server-side constant set in the release that enables this UI after the apply is
  verified (for example `AUDIT_LOGGING_BEGAN_AT`). It is not read back from a
  platform `migration.applied` row — platform rows stay hidden absolutely, with
  no scalar exception. Copy shape: "Events are recorded from <date>. Anything
  before that was not recorded."
- **Empty, no filters:** "No events recorded yet" plus the logging-began line.
  Never "nothing has happened".
- **Empty, filtered:** "No events match these filters" with the `Clear filters`
  link. The filtered-empty view still writes `audit.viewed` with `count = 0` —
  the owner did look.
- **Query failure:** generic `Alert` ("The audit log could not be loaded. Try
  again in a moment."), no rows, no database error text, and an
  `audit.viewed` row with `result = 'failed'` and `reason_code = 'query_failed'`
  attempted; if that insert also fails, the error page still renders. A retry is
  a plain reload link.
- **Viewed-insert failure:** rows withheld, same generic alert. The owner is told
  the log could not be shown, not shown an unrecorded view.
- **Loading:** server-rendered; if a `Suspense` boundary is used, its fallback is
  a labelled skeleton (`role="status"`, "Loading audit log…"), never a blank page
  or a spinner with no text.
- **Retention note** in the footer of the panel: events are kept at least 24
  months (billing, closure, and wipe events at least 7 years) and cannot be
  edited or deleted from this page. No control implies otherwise.

## Accessibility and mobile

- Built from `components/ui.tsx` primitives (`PageHeader`, `Panel`, `Label`,
  `Select`, `Input`, `Button`, `Alert`, `FieldError`) so touch targets, focus
  outlines, and alert roles match the rest of Settings. One `h1` (the page
  title); filter controls in a `fieldset` with a `legend`; every input has a
  visible `Label` with `htmlFor`; date errors are tied with `aria-describedby`
  and announced via `FieldError`'s `role="alert"`.
- Results are a real table on desktop with a `caption` ("Audit events for your
  company, newest first") and `scope="col"` headers. On phones the same content
  reflows to stacked rows/cards — no page-level horizontal scrolling at 390px, no
  pinch-zoom-to-read table, and no duplicated DOM that a screen reader would read
  twice. Long codes and ids wrap or truncate visually without hiding the text
  from assistive tech.
- Result is never colour alone (text badge, above). The active nav item keeps
  `aria-current="page"` from the shell. Filter and pagination controls are
  reachable and operable by keyboard alone, in DOM order, with the shell's amber
  `focus-visible` outline; the `details` disclosure for metadata has a 48px
  summary target on phones and a text label ("Details"), not an icon alone.
- After a filter submit or page step (a full navigation), the results heading is
  the first content after the header and states the count shown, so a screen
  reader user lands on the outcome, not on re-reading the chrome. No
  `aria-live` region is needed for server navigation; do not add one that
  announces stale content.
- Contrast follows the existing slate/amber tokens; muted small text (raw action
  code, short ids) must still meet WCAG AA against the panel background — if
  `text-slate-500` on `bg-slate-900` fails at that size, use `text-slate-400`.
  The page remains usable at 200% zoom and with gloves: 48px targets, no
  hover-only affordances, no swipe gestures.

## Implementation tests and proof (when built, not in this change)

Affected tests only, per Kyle's test strategy; no full-suite run required by this
spec. Implementation must prove, not assert:

- Role matrix: owner renders; admin/project_manager/foreman/electrician each get
  404 (page) with exactly one `audit.access_refused` row carrying
  `insufficient_role`; signed-out redirects with no row; nav item present only
  for owner, absent (not disabled) for every other role, and absent from the
  command palette for non-owners.
- Company scoping: two companies with rows each — neither owner sees the other's
  rows under any filter, cursor, or tampered `company_id` param; platform rows
  (`company_id is null`) appear for nobody, including under `All events`.
- Viewed recording: each load/filter/page writes one `audit.viewed` with
  `count` equal to rows shown (0 for filtered-empty, never counting the
  `limit + 1` probe); nav prefetch writes no row; forced `audit.viewed` insert
  failure withholds rows; forced refusal-insert failure still refuses.
- Filters: unknown/repeated action and result params never reach the query;
  malformed and reversed dates show the inline error, preserve values, run no
  query, write no viewed row; `To` includes the whole local day in the company
  province timezone (a Saskatchewan evening event is not lost to UTC rollover).
- Pagination: `limit` above 100, zero, negative, and garbage all clamp to at most
  100 rows; keyset paging across a concurrently appended `audit.viewed` row
  repeats and skips nothing; tampered cursors fall back to page one with filters
  intact.
- No PII: rendered HTML for a seeded log matches no email-address pattern, shows
  no full uuid, no `company_id`, no `idempotency_key`; a metadata object with a
  non-allowlisted key or nested value renders without it; grep guards — no
  `company_users` join or `full_name`/`email` select in the audit page/route, no
  `audit_log` in `lib/company-export.ts` sources, no export/download control or
  route for the log, no `.update(`/`.delete(` against `audit_log` anywhere.
- Accessibility/mobile: keyboard-only filter + pagination pass; screen-reader
  pass over caption, headers, badges, and disclosure; 390px screenshot with no
  horizontal page scroll and 48px targets; 200% zoom usable.
- Production proof, after Kyle-approved deploy with the table already applied:
  signed-in owner on scopeiron.ca sees the nav item and own-company rows
  (including the `audit.viewed` row from the previous load); a non-owner test
  account sees no nav item and gets 404 on the direct URL, with the refusal row
  visible to the owner afterwards; screenshots desktop + phone. Preview success
  is a pre-merge check, never final proof. Any test companies/accounts/rows
  created for proof are wiped afterwards under the standing test-data rule, and
  the wipe itself is audited once the wipe tool exists.

## Sequencing

1. CJ implementation approved, migration timestamp resolved (hardening
   `20261220200000` wins if renumbered; audit takes `20261220210000` if free),
   applied to production only on Kyle's separate by-name-and-timestamp approval,
   with checkpoint/backup first.
2. Writer and call-site wiring live, so the log the owner opens actually contains
   the gated events — an empty page shipped first would teach owners it is
   useless.
3. This UI built to this spec, affected tests green, merged, deployed to
   production on scopeiron.ca, and proven signed-in as owner and non-owner.
4. Only then may help/marketing copy mention the audit log, in the same plain
   words as the page subtitle, with no compliance or guarantee claims.

Until step 3 is proven, the correct status is: spec written, nothing built,
nothing live.

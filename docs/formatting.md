# en-CA formatting

One home for display formatting: `lib/format.ts` (money, numbers, percents,
dates, phone, postal codes, plurals) and `lib/provinces.ts` (province codes,
names, time zones). Import from there. Do not build another `Intl` formatter
or `toLocaleString('en-CA', …)` at a call site — the duplicates that grew up
around the app disagreed on negative zero, missing values shown as `$0.00`,
and which calendar day an evening timestamp belongs to.

Tests: `tests/format-enc.test.ts`.

## Rules

### Money is CAD, rounded half away from zero

- `formatMoney(value)` → `$1,234.50`, `-$1,234.50`, `$0.00`.
  Options: `{ whole: true }` → `$299`; `{ accounting: true }` → `($1,234.50)`;
  `{ dashForZero: true }` → `—` instead of `$0.00`.
- Rounding is half away from zero on the decimal value — the way Postgres
  rounds `numeric` and `lib/billing-math.ts` `cents()` rounds — so what is
  displayed always matches what is stored. `1.005` displays `$1.01`;
  `-0.001` displays `$0.00`, never `-$0.00`.
- Missing or junk (`null`, `''`, `'abc'`, `NaN`, booleans) displays `—`,
  never `$0.00`. A real zero displays `$0.00`.
- Numeric strings are accepted (`'1234.50'`, as PostgREST returns `numeric`
  columns). `parseMoneyInput` parses typed/pasted amounts (`$1,234.50`,
  `(250.00)` for a credit, `299 CAD`) to cents, or returns `null`.
- Plan pricing comes from `planPriceMonthly()` in `lib/plan.ts`: a plain CAD
  amount, with "+ tax" only once Scope Iron has its own tax numbers. Never
  type either one by hand.

### Numbers, percents, counts

- `formatNumber(value)` groups en-CA (`1,234,567.89`), at most 2 decimals by
  default, trailing zeros trimmed, junk is `—`.
- `formatPercent(value)` takes percentage points as stored: `5` → `5%`,
  `14.975` → `14.975%`.
- `formatCount(n, 'record')` → `1 record`, `1,234 records`;
  `pluralize(n, 'company')` handles regular endings, pass the plural for
  irregulars (`pluralize(n, 'person', 'people')`).

### Two kinds of date — never confuse them

- A **calendar date** (`'2026-12-19'`: due dates, work days) names a day and
  has no time zone. It renders as that day in every province.
  `formatDateOnly`, `parseDateOnly` (strict: `2026-02-30` is not a day and
  must not roll into March), `addDaysToDateOnly`, `daysBetweenDateOnly`.
  Never `new Date('2026-12-19')` for display: that is UTC midnight, which is
  the previous evening in Saskatchewan.
- A **timestamp** (`created_at`, `signed_at`) is an instant. Render it on the
  company's clock: `formatLocalDate(value, company.province)`,
  `formatLocalDateTime(value, company.province)` (zone named, e.g.
  `Dec 19, 2026, 9:32 p.m. CST`), `formatLocalTime`, `calendarDayInProvince`,
  `todayInProvince(province)`. Without a province these use the reader's
  zone — only correct in client components, never on the server (UTC in
  production, so evening work lands on tomorrow).
- Saskatchewan does not observe DST: `America/Regina` is CST (UTC-6) all
  year. Other provinces spring forward and fall back; the repeated fall-back
  hour is told apart by the zone name (`1:30 a.m. EDT` vs `1:30 a.m. EST`).
  Always go through `Intl` with the province zone, never a fixed offset.
- `relativeDayLabel(value, province)` → `Today`, `Yesterday`, `In 6 days`,
  counted in company calendar days, plain date beyond 30 days.
- `formatValue(type, value, province)` renders a module field; pass the
  company province so `datetime` fields use the company clock. `tel` fields
  format as Canadian numbers; boolean `'false'` reads `No`.

### Phone and postal codes

- `parsePhoneCA` / `isValidPhoneCA` / `formatPhoneCA`: NANP rules (area and
  exchange codes start 2–9, no N11 codes), any common writing in,
  `(306) 555-0142` / `+13065550142` (E.164, for storage and `tel:` links) out,
  extensions kept (`ext. 21`). Unparseable display values are shown as typed,
  never hidden; empty is `—`.
- `normalizePostalCode` / `isValidPostalCode` / `formatPostalCode`:
  `s4p3y2` → `S4P 3Y2`, enforcing Canada Post's unused letters (no D F I O Q U
  anywhere, no leading W/Z). `postalCodeProvinces` maps the first letter to
  its province(s) (`X` is shared by NT and NU) for consistency checks.
- There is no postal-code field in the app yet; when one is added, store the
  normalized form and check it against the company province.

### Provinces

- `normalizeProvinceCode` accepts codes and names in any case/spacing
  (`'sk'`, `'Sask.'`, `'Québec'`) and returns the code or `null`.
  `provinceName` and `provinceTimeZone` resolve through it. An unknown
  province's zone falls back to `America/Toronto`, never the server zone.
- Some provinces span zones (BC, ON, QC, NL, NU); `lib/provinces.ts` carries
  the zone most of the population keeps.

## Call sites still to migrate (owning lanes)

This lane deliberately did not sweep-edit other lanes' pages. Each item below
is a duplicate formatter or a reader/server-zone date that should move to the
helpers above; behaviour changes are noted.

Duplicate money/number formatters:

- `lib/module-tools/types.ts` — `dollars()` / `plain()` build a new
  `Intl.NumberFormat` per call → `formatMoney` / `formatNumber`.
- `lib/assistant-deterministic.ts`, `components/estimates/ai-estimate-panel.tsx`,
  `components/marketing/ui.ts` (`money` / `money0`) — local CAD formatters →
  `formatMoney` / `formatMoney(v, { whole: true })`.
- `lib/quote-check.ts` — `fmt()` plus a `.replace('CA', '')` hack → `formatMoney`.
- `lib/plan.ts` — `planPriceLabel` / price label hand-build `$` + grouping →
  `formatMoney(v, { whole: true })` (keep the no-"plus tax" rule).
- `lib/calc/common.ts` `fmt()`, `lib/calc/calculators/heat-loss.ts`,
  `app/(app)/timecards/timecard-board.tsx` `hrs()` → `formatNumber`.
- Character/record counts in `lib/ai-estimate.ts`, `lib/exports.ts`,
  `components/module-tools.tsx`, `components/estimates/ai-estimate-panel.tsx`
  → `formatCount` / `formatNumber`.
- Hand-rolled plurals (`n === 1 ? 'line' : 'lines'`) in assemblies and the
  estimate editor, and `daysLeft` wording in settings/billing → `formatCount`.

Dates on the wrong clock (server UTC or reader zone instead of company zone):

- `lib/records.ts` `formatSignedAt` — no province, so print pages render the
  server's zone → `formatLocalDateTime(iso, company.province)`.
- `app/print/estimate/[id]/page.tsx` — local `fmt` date, no zone →
  `formatLocalDate(value, company.province)`.
- `app/(app)/daily-logs/[id]/daily-log-editor.tsx` (`signed_at`),
  `app/(app)/files/[module]/[id]/files-manager.tsx` (`created_at`),
  `app/(app)/settings/billing/page.tsx` (trial/period end),
  `app/(app)/settings/team/team-manager.tsx` (invite expiry),
  `components/module-page.tsx` (`created_at` column and the `localDay`
  grouping key — grouping by the reader's day while records are dated by the
  company's) → `formatLocalDate` / `calendarDayInProvince` with the province.
- `formatValue` callers that hold a company province should pass it as the
  third argument so `datetime` fields use the company clock (module page,
  print/record, portal, record editors).
- Duplicate "today in the province" logic in `lib/alerts.ts`,
  `lib/timecards.ts`, `app/api/modules/[module]/summary/route.ts` →
  `todayInProvince` / `calendarDayInProvince`.
- `lib/timecards.ts` `formatDay` / `formatWeek` are correct UTC date-only
  rendering but duplicate it → `formatDateOnly`.
- `lib/company-export.ts` — export filename uses the UTC date
  (`toISOString().slice(0, 10)`); an evening export in Saskatchewan is named
  for tomorrow → `todayInProvince(company.province)`.

Validation that should use these helpers:

- `lib/validation.ts` — money fields round with `Math.round(n * 100) / 100`
  (half up, float artifacts: `1.005` stores `1.00`) →
  `roundHalfAwayFromZero`. `tel` fields check length only → `isValidPhoneCA`
  when a value is present.
- `lib/company.ts` — company phone is free text (40 chars) → validate with
  `isValidPhoneCA`, store E.164 or the formatted national form.
- `app/(app)/settings/company/company-form.tsx` — province select shows bare
  codes; onboarding shows `SK — Saskatchewan`. Match onboarding.

Also noted: `lib/attachments.ts` `formatBytes` is a display formatter living
outside this module; move it here when the files lane next touches it.

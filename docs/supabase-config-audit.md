# Supabase config / RLS audit (Lane AL)

Static audit only: `supabase/config.toml` + `supabase/migrations/*.sql` + app auth
call sites, at `release/v1` `acb856d`. **No production database was connected to,
read, or written.** Production Auth settings live only in the Supabase dashboard —
they are not in git and cannot be verified from here. Section 4 is the exact
dashboard checklist Kyle still owes. Guard tests: `tests/supabase-config-guards.test.ts`.

## 1. Config vs app expectations

| Setting | Was (local) | Now (local) | App expectation / evidence |
|---|---|---|---|
| `auth.minimum_password_length` | 6 | **10** | Signup + update-password reject < 10 and copy says "At least 10 characters" (`app/(auth)/signup/page.tsx`, `app/(setup)/update-password/page.tsx`). Server at 6 meant the API accepted weaker passwords than the UI promises (direct API signup bypass). |
| `auth.email.enable_confirmations` | false | **true** | Signup shows "Check your email / We sent a confirmation link" when no session returns, has a resend flow, and login maps `Email not confirmed` to a confirm-first message. With confirmations off locally, that whole path is never exercised in dev/E2E. |
| `auth.additional_redirect_urls` | `["http://127.0.0.1:3000"]` (exact) | `["http://127.0.0.1:3000/**", "http://localhost:3000/**"]` | Every auth redirect targets `/auth/callback?next=...` (signup/resend `?next=/onboarding`, reset `?next=/update-password`, team invite via `env.siteUrl()`). A bare-origin exact entry does not cover those paths. `localhost` added because `lib/env.ts` defaults `siteUrl()` to `http://localhost:3000`. |
| `auth.email.max_frequency` | `1s` | **`60s`** | 1s lets the resend button (and anyone scripting the API) hammer confirmation/reset mail. 60s is the hosted default cadence. |
| `auth.site_url` | `http://127.0.0.1:3000` | unchanged (local) | Correct for local. **Production equivalent is dashboard-only** — see §4. Critical because the email templates in `supabase/templates/*.html` build links as `{{ .SiteURL }}/auth/callback?token_hash=...`, not `{{ .ConfirmationURL }}`: if dashboard Site URL is wrong, every confirm/invite/recovery link points at the wrong origin and ignores `emailRedirectTo`. |
| `auth.jwt_expiry` | 3600 | unchanged | 1h access token + refresh rotation on, 10s reuse interval. Sane; no app code assumes longer. |
| `auth.rate_limit.*` | email 2/h, sign-in/sign-up 30/5min/IP, token refresh 150/5min/IP, verifications 30/5min/IP | unchanged (local) | Local email cap is a local-SMTP artifact. Production values are dashboard-only (§4); do not copy `email_sent = 2` to prod — it would strangle real signups. |
| `auth.enable_anonymous_sign_ins` / `auth.sms.enable_signup` / MFA TOTP+phone | false / false / disabled | unchanged | App has no anonymous, SMS, or MFA flow. Keep off in dashboard too; enabling any of them widens the auth surface for nothing. |
| `auth.password_requirements` | `""` | unchanged, deliberate | App validates length only. Tightening server-side alone (e.g. symbols) would surface as opaque Supabase errors the UI doesn't explain. Change app copy + config together if ever wanted. |
| `auth.email.secure_password_change` | false | unchanged, deliberate | App has **no reauthentication flow** (`updateUser({password})` only). Turning this on in the dashboard would break password change for sessions older than 24h with no UI path to recover. Dashboard must stay **off** until a reauth UI exists. |
| `auth.email.double_confirm_changes` | true | unchanged | No app email-change UI found; harmless, keep. |
| `auth.email.otp_expiry` | 3600 | unchanged | Confirm/recovery links live 1h. Signup copy says "check spam"; acceptable. |
| `api.schemas` / `api.max_rows` | `public, graphql_public` / 1000 | unchanged | Note `graphql_public` is exposed though the app uses PostgREST only — dashboard check in §4. `max_rows = 1000` silently truncates PostgREST reads; app queries that can exceed 1000 rows must paginate (out of this lane's fence, flag only). |
| `api.auto_expose_new_tables` | commented out (= true fallback) | unchanged, flag | New `public` tables are auto-reachable by `anon`/`authenticated`/`service_role` Data API roles, relying on RLS + grants. Flipping to `false` requires a grants audit of every table first (migration lane), so not flipped here. Until then: **every new table must enable RLS in the same migration** — the guard test enforces this for tables created in migrations. |
| `storage.file_size_limit` | 50MiB | unchanged | Global ceiling; bucket limits below are tighter and are what actually bind. |
| `storage.s3_protocol.enabled` | true | unchanged (local) | Local only in this file. Verify dashboard Storage settings don't expose S3 protocol access keys unnecessarily (§4). |
| `db.major_version` | 17 | unchanged | Must match hosted Postgres major version or local `db diff`/reset drifts from prod. Dashboard check (§4). |

Stale doc flag (outside this lane's fence, not edited): `README.md` still says
"the repo has no `supabase/config.toml`" and tells devs to keep a local stack
outside the repo with `site_url = "http://localhost:3200"`. Both statements are
now wrong and will mislead local setup.

Template flag (outside fence): `supabase/templates/confirmation.html` links to
`/auth/callback?token_hash=...&type=email` with no `next=/onboarding`, while
invite carries `next=/onboarding` and signup's `emailRedirectTo` asks for
`/onboarding`. If the dashboard uses these templates, confirmed signups land on
`/` instead of onboarding. Also verify dashboard templates match these files at
all — dashboard templates are not synced from git automatically.

## 2. Migration RLS coverage (static scan, 54 migrations)

- **74 tables** created in `public` across migrations. **All 74** have
  `enable row level security` somewhere in migrations. **Zero** `disable row
  level security`, zero dropped tables, zero policies `to anon`/`to public`,
  zero `using (true)` / `with check (true)` policies.
- 60 tables have ≥1 static `create policy`; some module tables additionally get
  policies from a dynamic `format('create policy %I on public.%I ...')` loop in
  the hardening migration (static scan can't attribute those, counts in the
  scan are therefore a floor, and duplicate counts come from restore
  migrations re-creating the same policies).
- **14 tables have RLS on and no policy at all = service-role-only by design**
  (RLS with no policy denies `anon`/`authenticated`; `service_role` bypasses
  RLS). Pinned in the guard test — adding/removing one must be a deliberate
  edit there too:
  `automation_events`, `automation_rules`, `automation_runs`,
  `company_counters`, `digest_sends`, `email_unsubscribes`, `growth_events`,
  `leads`, `outreach_send_log`, `rate_limits`, `regional_vendor_price_runs`,
  `regional_vendor_prices`, `stripe_events`, `trial_emails`.
  - Explicit `revoke ... from public, anon, authenticated` + `grant ... to
    service_role` present for: `email_unsubscribes`, `growth_events`,
    `outreach_send_log`. Revoke-only: `company_counters`, `leads`,
    `rate_limits`. Grant-to-service-role-only: `regional_vendor_prices`,
    `regional_vendor_price_runs`.
  - **No explicit grant/revoke found** for `automation_events`,
    `automation_rules`, `automation_runs`, `digest_sends`, `stripe_events`,
    `trial_emails` — they rely on RLS-no-policy + whatever default privileges
    prod has. That is exactly what `auto_expose_new_tables` makes fragile: if
    default privileges grant table access to `authenticated`, RLS still blocks
    rows, but the belt-and-suspenders revoke is missing. Fix belongs in a
    migration (Lane N fence) — recommended, not done here.
- No table uses `force row level security`; table-owner/`postgres` connections
  bypass RLS. Normal for Supabase, but it means the SQL editor and any
  owner-role connection see everything — treat dashboard access as full data
  access.
- One view: `public.growth_scoreboard` — `security_invoker = true`, revoked
  from `public, anon, authenticated`, granted to `service_role`. Correct.
- ~110 `security definer` function mentions (restore migrations inflate this).
  Spot-checking each one's `search_path` is beyond a static scan; one migration
  (`20261118000100_harden_auth_helper_search_path.sql`) already hardens auth
  helpers. Recommend the dashboard advisor check in §4.
- **Static-scan limit:** production may contain tables/objects not created by
  these migrations (the reconcile/restore migrations reference legacy objects
  such as `doc_counters`, `proposal_headers`). Only the §4 SQL checks against
  prod can close that gap. Nothing here proves prod matches migrations.

## 3. Storage bucket inventory (from migrations)

All three buckets are **private** (`public = false`); no anon storage policy
exists. All `storage.objects` policies are `to authenticated`.

| Bucket | Limit | MIME allowlist | Policies |
|---|---|---|---|
| `job-photos` | 10 MiB | jpeg, png, webp, heic | select: own-company folder; insert/delete: `company_can_write()` + open-log checks (`job_photo_log_open`, `safety_photo_open` for safety photos in same bucket). Insert uses `on conflict do nothing` — **re-running migrations will not repair a hand-changed bucket** (unlike the other two). |
| `attachments` | 25 MiB | pdf, png, jpeg, webp, dwg, dxf, docx, xlsx, txt, csv | select/insert/delete via `attachment_path_allowed(name, read/write)` (company + module rank + record exists); insert/delete also `company_can_write()`. `on conflict do update` self-repairs settings. |
| `company-logos` | 1 MiB | png, jpeg | select: own-company folder; insert/delete: own-company folder + write checks. `on conflict do update` self-repairs. |

No `update` policy on `storage.objects` for any bucket — objects are
create/read/delete only, which matches the app's upload-then-record pattern.
Dashboard must confirm no extra buckets exist and none was flipped public (§4).

## 4. Dashboard checklist for Kyle (production — not in git, verify by eye)

Supabase dashboard → the Scope Iron project. No secrets to copy anywhere; just
read values and report mismatches. **Do not paste keys into chat.**

Authentication → URL Configuration:
- [ ] Site URL = `https://scopeiron.ca` exactly (no trailing path). Email
      templates build links from this.
- [ ] Redirect URLs contains `https://scopeiron.ca/auth/callback**` (wildcard
      form Supabase accepts, e.g. `https://scopeiron.ca/**`). Remove any
      `localhost`, `127.0.0.1`, Vercel preview, or `scopeiron.com` entries
      unless deliberately needed — each one is a place auth links may land.

Authentication → Providers → Email:
- [ ] "Confirm email" **ON** (matches signup copy + new local config).
- [ ] "Secure email change" ON (double confirm).
- [ ] "Secure password change" **OFF** (app has no reauth UI — see §1).

Authentication → Policies / Passwords (wording varies by dashboard version):
- [ ] Minimum password length = **10**.
- [ ] Password requirements: note what it says; if stricter than length-only,
      flag it — app copy doesn't warn users.

Authentication → Rate Limits:
- [ ] Email sent per hour: note value; must not be 2 (local value). With custom
      SMTP (Brevo) it should be ≥ 30.
- [ ] Sign-in/sign-up, token refresh, verification limits: note values;
      expect roughly 30 / 150 / 30 per 5 min per IP unless deliberately tuned.

Authentication → Providers (all others):
- [ ] Anonymous sign-ins OFF; phone/SMS OFF; no OAuth provider enabled that
      the app doesn't offer.

Authentication → Email Templates:
- [ ] Confirm signup / invite / magic link / recovery / email-change templates
      match `supabase/templates/*.html` link shape
      (`{{ .SiteURL }}/auth/callback?token_hash=...`). If dashboard still has
      default `{{ .ConfirmationURL }}` templates, say so — behaviour differs
      (redirect allowlist then governs, and confirmation `next` handling
      changes). Decide one source of truth.
- [ ] SMTP settings point at Brevo (sender `support@scopeiron.ca`); do not
      switch providers.

Project Settings → API:
- [ ] Exposed schemas: note list; `graphql_public` exposed? Data API settings:
      note "auto-expose new tables" state if shown.
- [ ] Note Postgres major version (Database → Settings / Infrastructure) =
      17 to match `config.toml`.

Storage:
- [ ] Exactly `job-photos`, `attachments`, `company-logos`; all **Private**;
      size/MIME limits as §3. Any extra bucket = flag it.

Advisors (Database → Advisors / Security Advisor):
- [ ] Run it; report any "RLS disabled in public", "policy exists but RLS
      disabled", "security definer view", or mutable `search_path` warnings
      verbatim (table/function names only).

Optional read-only SQL (SQL Editor; select-only, safe to run, paste results
back — names only, no row data):
```sql
-- Tables in public without RLS (expect: zero rows)
select tablename from pg_tables
where schemaname = 'public' and rowsecurity = false;
-- RLS-on tables with no policies (expect: the 14 service-role-only tables in §2)
select t.tablename from pg_tables t
where t.schemaname = 'public' and t.rowsecurity = true
  and not exists (select 1 from pg_policies p
                  where p.schemaname = 'public' and p.tablename = t.tablename);
-- Buckets (expect: 3 rows, public = false)
select id, public, file_size_limit from storage.buckets;
```

## 5. What this lane did not do

No production connection, no migration edits, no auth-code edits, no dashboard
changes. Config changes are local-dev alignment only; production takes effect
only via the §4 dashboard values. Recommended follow-ups for their owning
lanes: explicit revokes for the six grant-less service-role tables (migration
lane), README config staleness, confirmation-template `next=/onboarding`.

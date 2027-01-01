# Environment variable inventory — NAMES ONLY

**Never write a value in this file, a commit, a script, or chat.** If a value
is ever pasted somewhere it shouldn't be, treat it as compromised and rotate
it (§3). `.env.example` in the repo root is the template; this file is the
map of what each name is for, where it is set, and how to rotate it.
`node scripts/ops-env-inventory-check.mjs` fails if a name required by
`scripts/check-env.ts` or listed in `.env.example` is missing here.

Where values live:

- **Vercel Production** (project → Settings → Environment Variables) is the
  source of truth for scopeiron.ca. Preview values, if any, must never be
  production secrets.
- **Local `.env.local`** on a dev machine only; git-ignored; never committed.
- Provider dashboards (Supabase, Stripe, Brevo, Sentry, n8n, Google, Groq)
  are where keys are created/revoked. Kyle enters values himself when a
  login is required; nobody pastes them into chat.

`NEXT_PUBLIC_*` values are shipped to the browser by design — they are
identifiers, not secrets, but still never put a secret behind that prefix.

## 1. Required in production (build fails without them)

Enforced by `scripts/check-env.ts` during the Vercel production build.

| Name | Purpose | Where set | Rotation |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL the browser + server talk to | Vercel Prod + local | Changes only if the Supabase project moves; update + redeploy |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser-safe Supabase key; RLS is the real guard | Vercel Prod + local | Supabase dashboard → API settings → rotate; update Vercel; redeploy |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin DB access; bypasses RLS | Vercel Prod (server) + local | Supabase dashboard → API settings → rotate; update Vercel; redeploy; never expose to browser |
| `NEXT_PUBLIC_SITE_URL` | Canonical https://scopeiron.ca base for links/redirects | Vercel Prod + local | Only on domain change; keep Supabase auth redirect URLs in sync |
| `STRIPE_SECRET_KEY` | Server-side Stripe API (live key in prod) | Vercel Prod (server) | Stripe dashboard → Developers → API keys → roll; update Vercel; redeploy; verify checkout + webhook |
| `STRIPE_WEBHOOK_SECRET` | Verifies Stripe webhook signatures | Vercel Prod (server) | Stripe dashboard → Webhooks → endpoint → roll secret; update Vercel; redeploy; replay one test event |
| `STRIPE_PRICE_ID` | The $299 CAD/month price customers subscribe to | Vercel Prod | New price in Stripe → update name's value; old subscriptions keep old price unless migrated deliberately |
| `GEMINI_API_KEY` | Primary AI assistant provider | Vercel Prod (server) | Google AI Studio → new key; update Vercel; redeploy; revoke old |
| `CRON_SECRET` | Authenticates `/api/cron/daily` (Vercel cron) | Vercel Prod | Generate ≥32 chars locally; update Vercel; redeploy; confirm next cron run |
| `BREVO_API_KEY` | Transactional/app email via Brevo (not Resend) | Vercel Prod (server) | Brevo dashboard → SMTP & API → new key; update Vercel; redeploy; test to support@scopeiron.ca; revoke old |
| `EMAIL_FROM` | From identity for app email | Vercel Prod | Change only with Brevo sender/domain auth (SPF/DKIM) verified first |
| `BUSINESS_NAME` | Legal/business name in email footers + compliance copy | Vercel Prod | Kyle confirms wording; update + redeploy |
| `BUSINESS_MAILING_ADDRESS` | Mailing address in email footers (CASL) | Vercel Prod | Kyle confirms; never a personal home address in public copy without his say-so |

## 2. Optional / feature-flag names (set only when the feature is on)

| Name | Purpose | Notes |
| --- | --- | --- |
| `EMAIL_REPLY_TO` | Reply-To for app email | Public support identity; never Kyle's personal email |
| `OPERATOR_EMAIL` | Where daily-automation failure alerts go | If unset and `EMAIL_REPLY_TO` unset, nobody is alerted (check-env warns). Also a sign-in address that may open `/operator/signups` |
| `OPERATOR_LOGIN_EMAIL` | More sign-in addresses that may open `/operator/signups`, comma-separated | Only needed when the owner signs in with another address than `OPERATOR_EMAIL`; `EMAIL_REPLY_TO` never counts |
| `SUPPORT_EMAIL` | Support address shown/used by the app | support@scopeiron.ca |
| `UNSUBSCRIBE_SECRET` | Signs unsubscribe links | If unset, `CRON_SECRET` is reused (check-env warns); set a distinct value before outreach |
| `UNSUBSCRIBE_MAILTO` | Mailto unsubscribe target | Only with outreach enabled + CASL review |
| `GST_HST_NUMBER` | Scope Iron's own GST/HST number, like `123456789RT0001` | Set only once CRA has issued it. With either tax number set, the next deploy changes every price to "$299 CAD a month + tax". A mistyped number stops the build |
| `SK_PST_NUMBER` | Scope Iron's own Saskatchewan PST vendor licence number, 7 digits | Same switch as above. Neither set means no tax and no tax wording |
| `GROQ_API_KEY` | Backup AI assistant provider | Rotate in Groq console; same drill as Gemini |
| `GROQ_MODEL` | Groq model override | Non-secret config |
| `AI_MODEL` | Primary AI model override | Non-secret config |
| `AI_MEDIA_MODEL` | AI media model override | Non-secret config |
| `SENTRY_DSN` | Server-side Sentry error reporting | Sentry project settings; rotate by creating new client key |
| `NEXT_PUBLIC_SENTRY_DSN` | Browser-side Sentry reporting | Browser-visible by design |
| `EVENTS_WEBHOOK_URL` | Outbound events webhook target (n8n) | Treat URL as sensitive; rotate by changing n8n webhook path |
| `EVENTS_WEBHOOK_SECRET` | Signs outbound events | Rotate in n8n + Vercel together |
| `N8N_LEAD_WEBHOOK_URL` | n8n lead-intake webhook target | Same handling as events URL |
| `N8N_OUTREACH_WEBHOOK_URL` | n8n outreach webhook target | Outreach stays disabled until Kyle enables it |
| `N8N_WEBHOOK_SECRET` | Shared secret for n8n webhooks | Rotate in n8n + Vercel together |
| `OUTREACH_ENABLED` | Master outreach sending flag | Default off / fail-closed; enabling is Kyle's explicit decision after seed-proof gate |
| `OUTREACH_DRY_RUN` | Outreach dry-run mode | Keep on until seed proof passes |
| `OUTREACH_SENDER` | Outreach sender identity | Only with outreach enabled |
| `OUTREACH_SITE_URL` | Base URL used in outreach links | Only with outreach enabled |
| `OUTREACH_MAX_STEP` | Outreach sequence step cap | Non-secret config |
| `OUTREACH_TRACKER_PATH` | Local outreach tracker file path | Local tooling only; never a committed list |
| `SUPPRESSION_PATH` | Local suppression-list path | Local tooling only |
| `SUPABASE_URL` | Server-side Supabase URL override | Prefer `NEXT_PUBLIC_SUPABASE_URL`; set only if code path requires it |
| `VENDOR_PRICES_ENABLED` | Vendor price-book feature flag | No invented live prices; source/date/stale safeguards required |
| `BREVO_TIMEOUT_MS` | Brevo API timeout override | Non-secret config |
| `BUSINESS_ADDRESS` | Alternate business-address name in some code paths | Keep consistent with `BUSINESS_MAILING_ADDRESS`; consolidate when touched |

Platform-provided (set by Vercel/Node, never by hand): `NODE_ENV`,
`VERCEL_ENV`, `NEXT_PUBLIC_VERCEL_ENV`, `NEXT_RUNTIME`. If code starts
depending on a new name, add it here in the same PR — the inventory check
script catches required/example drift, not optional-name drift.

## 3. Rotation procedure (any secret)

1. Create the **new** credential in the provider dashboard. Do not revoke
   the old one yet (except suspected compromise: revoke first, accept the
   outage, tell Kyle).
2. Update the value in Vercel Production (Kyle enters it if his login is
   needed). Batch multiple rotations into one redeploy — every redeploy
   burns Hobby quota ([vercel-quota-conservation.md](vercel-quota-conservation.md)).
3. Redeploy once, SHA-match scopeiron.ca, and smoke-test the affected
   integration signed in (auth, checkout/webhook test event, one email to
   support@scopeiron.ca, AI assistant reply, cron manual trigger if
   applicable). See [incident-playbook.md](incident-playbook.md) if the
   smoke test fails.
4. Revoke the old credential in the provider dashboard.
5. Record name + date rotated (never the value) in the checkpoint notes.
6. Update local `.env.local` copies; stale local keys cause "works in prod,
   broken locally" confusion.

Special cases:

- **Supabase service-role / anon rotation** can invalidate sessions/tokens
  depending on key type — schedule it, warn Kyle, verify sign-in after.
- **Stripe webhook secret** rotation breaks deliveries until Vercel has the
  new value and has redeployed; Stripe retries, then replay individual
  failed events (incident playbook §4).
- **CRON_SECRET** rotation: Vercel cron sends the new value only after
  redeploy; confirm the next `/api/cron/daily` run succeeds.

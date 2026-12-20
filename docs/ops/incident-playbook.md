# Incident playbook

First principles: **confirm it is real, stop the bleeding, tell Kyle, tell
customers only what is true, fix forward or roll back, write it down.**
Support is support@scopeiron.ca, asynchronous and written — no phone/video
offers, no personal addresses, no founder face. Never promise a fix time
you do not control; promise the next update time instead.

## 0. First five minutes (every incident)

1. Confirm from outside: load https://scopeiron.ca signed out, then signed
   in (test company). Note exact symptom, URL, time (America/Regina), and
   whether it is everyone or one account/page.
2. What changed last? Vercel Deployments (latest production SHA + time),
   recent merges to `release/v1`, env-var edits, Supabase/Stripe/Brevo
   dashboard changes. Most incidents are the last change.
3. Check the providers' status pages before debugging your own code:
   Vercel, Supabase, Stripe, Brevo, Cloudflare, Sentry. If a provider is
   down, your job is communication + waiting, not redeploying.
4. Severity:
   - **S1** — site down, sign-in broken, data loss/corruption, payments
     broken for everyone. Rollback decision immediately
     ([production-deploy-rollback.md](production-deploy-rollback.md) §3).
   - **S2** — one module/feature broken, email delayed, webhooks failing
     but retrying. Fix forward within the day; workaround in support copy.
   - **S3** — cosmetic, single-account, Sentry noise. Normal queue.
5. Tell Kyle first for S1/S2: symptom, scope, suspected cause, action
   being taken, next update time. Short and blunt, with a screenshot.

Do not, as a first move: redeploy, edit env vars, run SQL on production,
replay webhooks in bulk, resend email, change DNS, or force-push. Each of
those can turn an S2 into an S1.

## 1. Site down (scopeiron.ca errors / won't load)

First checks, in order:

1. Vercel dashboard: latest production deployment state (Ready / Error /
   Building / rate-limited), and which SHA scopeiron.ca is aliased to.
   A failed or rate-limited deploy leaves the old build serving — if the
   old build is the broken one, promote the last known-good deployment
   (deploy runbook §3.1).
2. Vercel runtime logs for the failing route: 500s with a stack trace point
   at code/env; 404s on everything point at routing/domain alias.
3. Cloudflare: DNS for scopeiron.ca still pointing at Vercel, no paused
   zone, no new page rule/redirect. scopeiron.com should 308 to
   scopeiron.ca. Change DNS only with evidence it is wrong — DNS edits
   propagate slowly and are hard to undo quickly.
4. `scripts/check-env.ts` failures in the build log mean a required env var
   NAME is missing/malformed in Vercel Production — fix by name from
   [env-var-inventory.md](env-var-inventory.md), value entered in the
   dashboard only, then one redeploy (quota: see
   [vercel-quota-conservation.md](vercel-quota-conservation.md)).

## 2. Database down / Supabase errors

Symptoms: pages load but data doesn't, sign-in fails, API 500s mentioning
Postgres/PostgREST/RLS, timeouts.

1. Supabase dashboard: project status, database health, connection count,
   recent migrations, and whether the project is paused (free-tier pause
   after inactivity) or over a quota. Unpausing is Kyle's dashboard action
   if it needs his login.
2. Distinguish "database down" from "app can't reach it": a rotated
   `SUPABASE_SERVICE_ROLE_KEY` or wrong `NEXT_PUBLIC_SUPABASE_URL` in Vercel
   looks identical to an outage. Check env var NAMES present + last-edited
   time in Vercel before assuming Supabase is at fault. Never paste values
   into chat to compare them.
3. RLS/policy errors after a migration: forward-fix migration, reviewed,
   backward-compatible. No disabling RLS on production to "get it working".
4. Data corruption/loss suspected: stop writes if possible (promote a
   maintenance/previous deployment), preserve evidence, and go to
   [backup-checkpoint-restore.md](backup-checkpoint-restore.md). Restoring
   over production is Kyle's explicit decision only, after a rehearsal on
   a copy.
5. Customer copy: acknowledge, say data entered during the window may need
   re-checking, do not claim "no data was lost" until verified.

## 3. Email down (Brevo)

Symptoms: no proposal/invite/password-reset email, bounces, Brevo dashboard
errors. Scope Iron email is Brevo — not Resend; Supabase `auth.resend()`
only means "resend the confirmation email" through Brevo SMTP. Never switch
providers mid-incident.

1. Brevo dashboard: sending status, quota/credits, blocked sender/domain,
   recent bounce/block events, API key still active (name:
   `BREVO_API_KEY`).
2. Cloudflare DNS: SPF/DKIM/DMARC records for the sending domain unchanged.
3. App side: `EMAIL_FROM` / `EMAIL_REPLY_TO` names set in Vercel,
   `OUTREACH_ENABLED` / dry-run flags in their intended state — outreach
   sending stays disabled unless Kyle has explicitly enabled it; an email
   incident is never a reason to enable it.
4. Supabase auth email (confirmations/resets) goes through Brevo SMTP
   settings in the Supabase dashboard — check there separately from app
   email; one can be down while the other works.
5. Recovery: fix the cause, send **one** test to support@scopeiron.ca,
   confirm receipt + headers, then let queued/retried mail flow. Do not
   bulk-resend to customers/prospects; duplicates and CASL risk. Anyone
   who asked for a reset can request a fresh one.

## 4. Stripe webhook failures

Symptoms: payment succeeds in Stripe but the app doesn't upgrade/unlock,
Stripe dashboard shows webhook delivery failures, Sentry errors on the
webhook route.

1. Stripe dashboard → Developers → Webhooks: endpoint URL is the
   scopeiron.ca production endpoint, events enabled, recent deliveries and
   their response codes. 4xx = app rejected it (signature/secret mismatch:
   `STRIPE_WEBHOOK_SECRET` name in Vercel vs the endpoint's secret — rotate
   per the inventory if they diverged; never paste either value).
   5xx/timeout = app error; read Vercel logs + Sentry for that timestamp.
   404 = wrong URL/deployed build missing the route.
2. Remember Stripe retries automatically with backoff. Fix the cause,
   then replay **individual** failed events from the Stripe dashboard and
   verify the customer's state in the app after each. No bulk replay
   scripts against production.
3. Reconcile money manually for anyone affected: Stripe customer/payment
   vs app subscription state. $299 CAD/month, 7-day trial, no card up
   front, no GST/PST added — if a customer was charged wrongly, refund via
   Stripe dashboard (Kyle's approval) and email them from support@.
4. Never "fix" billing by editing subscription rows in the database by
   hand without recording what/why and telling Kyle.

## 5. Sentry spike

1. Group by issue, not by volume: one new error after a deploy = that
   deploy; many unrelated errors = provider/infra. Check first-seen time
   against the latest production SHA.
2. Read one full stack trace + breadcrumbs. Confirm whether customers hit
   it or it is bots/scanners (404 noise, malformed requests).
3. New S1-class error tied to the latest deploy → rollback decision
   (deploy runbook §3). Otherwise file it, fix forward, and watch the
   rate fall after the fix deploys.
4. Scrub before sharing: Sentry payloads can contain customer data. Quote
   error type + route + SHA in chat/docs, never request bodies, emails, or
   tokens. If a secret ever lands in Sentry/logs, rotate it
   ([env-var-inventory.md](env-var-inventory.md)).

## 6. Support copy (support@scopeiron.ca)

Short, honest, no phone/video offer, no personal address, no invented ETA.

**Acknowledgement (S1/S2):**
> Subject: Scope Iron Pro — we're on it
>
> Thanks for flagging this. We're seeing [symptom] affecting [scope] and
> are working on it now. Your data in Scope Iron Pro is [safe / being
> verified — only say "safe" when verified]. We'll update you by
> [time, America/Regina] or sooner if it's fixed.
>
> — Scope Iron Pro support

**Workaround update:**
> Quick update: [feature] is still affected. In the meantime you can
> [workaround]. Next update by [time].

**Resolved:**
> This is fixed as of [time]. [One plain sentence on what happened.]
> Please hard-refresh scopeiron.ca and let us know at support@scopeiron.ca
> if anything still looks off. Sorry for the interruption.

**Billing-specific:**
> Your payment went through in Stripe but our app didn't record it right
> away. We've reconciled your account — you have full access and you were
> not charged twice. [Only send after verifying both halves.]

## 7. After every S1/S2

Write a short incident note (date, symptom, scope, cause, fix/rollback SHA,
customer impact, follow-up) and file it with the checkpoint manifest.
Add the missing check to the relevant runbook or test suite so the same
failure is caught before production next time. If proof/test data was
created during the incident, add it to the pre-outreach wipe list.

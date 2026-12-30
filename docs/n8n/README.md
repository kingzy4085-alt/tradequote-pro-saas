# n8n blueprint + runbook (Scope Iron Pro)

Repo-only templates. Nothing here changes live n8n (`ingzy.app.n8n.cloud`),
sends email, or flips a sending switch. Outreach sending stays **OFF**, the
seed test has not been run for real, and every template defaults to dry run.

## Audit: what already exists (release/v1)

| Thing | Where | State |
|---|---|---|
| Outreach engine workflow | `n8n/scopeiron-outreach-engine.json` | Weekdays hourly 8–4, `Settings.dryRun: true`, preview → gate (`sendingEnabled`, `brevoConfigured`, `wouldSend > 0`, `seedReady`) → send node. Do not edit from this lane. |
| Support inbox replies workflow | `n8n/scopeiron-support-inbox-replies.json` | Ships off. Every 10 minutes, posts new support mail to `/api/email/inbound-reply`, which ends the lead's sequence. Sends nothing. Setup: `docs/reply-handling.md`. |
| Vendor price sync workflow | `n8n/biweekly-regional-vendor-price-sync.json` | Mondays 06:00, every-14-days filter, `dryRun: true`, empty `vendorFeedUrl`. Do not edit from this lane. |
| Growth events to n8n | `docs/n8n-events.md`, `lib/growth-events.ts` | App → n8n webhook, HMAC-signed, off until `EVENTS_WEBHOOK_URL` + `EVENTS_WEBHOOK_SECRET` are set. |
| Vercel daily cron | `vercel.json` → `GET /api/cron/daily` 15:00 UTC | Already runs automation, trial emails, digest, status, job-costs, events, and the outreach preview. n8n must not silently double-own these. |
| Cron auth | `lib/cron.ts` | Every `/api/cron/*` route needs header `Authorization: Bearer <CRON_SECRET>`. Wrong/missing → 401. Secret unset in the app → 500. |
| Dry-run rule | `lib/cron.ts` `isDryRun` | Fail-closed: a job is a dry run unless `dryRun` is exactly `false` in body **and** query. Any disagreement stays dry. |
| Outreach gates | `lib/outreach.ts` | Real batch needs all of: `dryRun: false`, `OUTREACH_ENABLED=true`, `sending_enabled` in `outreach_settings`, `seedReady` (successful own-inbox seed in last 30 days), Brevo configured, business mailing address set (CASL), daily cap not reached. Seed test emails only our own inboxes, never the lead queue. |
| Vendor gate | `app/api/cron/vendor-prices/route.ts` | 1–500 prices per call, dry run never opens the database (`written: 0`), reference-baseline prices refused on a live write, outliers held back. |

Live note (2026-12-20): the existing n8n workflows were fixed to send the
Bearer credential and executed successfully. These blueprint templates are
for review/import beside them — diff before replacing anything live. The
Muse n8n connector credential returns 401 (placement issue); do not use it
for these steps and do not paste any key into chat, docs, or JSON.

## Templates in `docs/n8n/templates/`

All import **inactive**, timezone `America/Regina`, `Settings.dryRun: true`,
no secret values, no personal email/phone. HTTP nodes carry only a
credential **placeholder by name**: `ScopeIron CRON_SECRET (Bearer)`.

| File | Flow | Schedule (once activated) | Can it send/write as shipped? |
|---|---|---|---|
| `01-outreach-dry-run-seed-gate-scoreboard.json` | Preview (`dryRun:true, checkSender:true`) → seed preview (`seed:true, dryRun:true`) → seed-gate check → scoreboard (read-only counts) → summary with blockers | Weekdays 09:00 | No. There is deliberately **no live-send node**. |
| `02-vendor-price-sync-dry-run.json` | Feed-set check → fetch supplier feed → normalize, cap 500 → `POST /api/cron/vendor-prices` with `dryRun:true` → summary | Mondays 06:00 | No. Empty `vendorFeedUrl` stops before any fetch; body hard-codes `dryRun: true`, `written` must be 0. |
| `03-alerts-digest-trigger.json` | `GET /api/cron/status` → double gate (`digestEnabled` + not dry run) → `GET /api/cron/digest` | Daily 07:00 | Digest node unreachable as shipped (`dryRun:true`, `digestEnabled:false`). Digest has **no server dry-run** — it sends real alerts — so both gates plus activation are required, and Vercel's daily job already calls it: pick one owner before enabling. Status check itself may email the operator once per day if automation is unhealthy (existing app behaviour, deduped in `automation_runs`). |
| `04-error-notification.json` | Error Trigger → format (workflow/execution/error only, never node payloads) → triple gate → POST to `notifyUrl` | On workflow error | No. Log-only as shipped (`notifyEnabled:false`, empty `notifyUrl`). No email node, by design. |

Endpoint reference (all Bearer-authenticated):

| Endpoint | Method | Body | Notes |
|---|---|---|---|
| `/api/cron/outreach` | POST | `{dryRun:true, checkSender:true}` | Preview; reports `seedReady`, `sendingEnabled`, `wouldSend`, `dailyCap`, `sentToday` |
| `/api/cron/outreach` | POST | `{seed:true, dryRun:true, checkSender:true}` | Seed readiness; real seed (`dryRun:false`) is a separate approved step, own inboxes only |
| `/api/cron/outreach` | POST | `{scoreboard:true}` | Read-only counts, never returns an address |
| `/api/cron/vendor-prices` | POST | `{dryRun:true, prices:[…]}` | Max 500; dry run writes nothing |
| `/api/cron/status` | GET | — | 200 healthy / 503 unhealthy |
| `/api/cron/digest` | GET | — | Sends real digest/alert email; no dry-run |
| `/api/cron/events` | GET | — | Growth-event sweep/delivery; safe to repeat; see `docs/n8n-events.md` |
| `/api/cron/scoreboard?days=30` | GET | — | Funnel counts by trade/province/campaign |
| `/api/cron/suppressions` | POST | `{sync:true}` | Copies Brevo bounces/complaints/opt-outs in; sends nothing |

## Kyle: import steps (exact clicks, ~10 min, $0)

Do these in n8n Cloud signed in as yourself. No step sends email.

1. **Create the Bearer credential once** (skip if the live workflows already
   have one you can reuse — then just select it in step 4):
   left sidebar **Credentials** → **Add credential** → search **Bearer Auth**
   → select it → **Name**: `ScopeIron CRON_SECRET (Bearer)` → **Token**:
   paste the `CRON_SECRET` value from Vercel (Project → Settings →
   Environment Variables → `CRON_SECRET`) → **Save**. Never paste that value
   into chat, a doc, or a workflow JSON.
2. **Import one template**: left sidebar **Workflows** → **Add workflow**
   (dropdown arrow) → **Import from file** → pick one JSON from
   `docs/n8n/templates/` → it opens **inactive** (toggle top-right is off).
   Leave it off.
3. **Check Settings**: click the **Settings** node → confirm `baseUrl` is
   `https://scopeiron.ca` and `dryRun` is `true` (plus `digestEnabled` /
   `notifyEnabled` `false`, `vendorFeedUrl` / `notifyUrl` empty, where shown).
4. **Attach the credential**: click each HTTP node that calls `scopeiron.ca`
   → **Credential** dropdown → select `ScopeIron CRON_SECRET (Bearer)` →
   close the node. Repeat for every such node (the placeholder name in the
   JSON is only a label until you select the real credential).
5. **Manual dry run**: click **Execute workflow** (bottom) — or the play
   button on **Run now (manual)**. Wait for green checkmarks.
6. **Verify the summary**: click **Summarize run + stop conditions** → read
   the output panel. Expected as shipped: `dryRun: true`, outreach
   `seedReady: false` + blockers listed, vendor `written: 0` / feed-not-set
   stop, digest `digestRan: false`, error workflow `alertSent: false`.
7. **Only then activate** (optional): top-right **Inactive → Active** toggle.
   Activating a blueprint still cannot send outreach or write prices; it
   only schedules the dry-run/status checks above.
8. **Error workflow wiring** (optional): open each workflow → **⋯ / Settings**
   (workflow settings) → **Error Workflow** → select
   `ScopeIron Blueprint: Error Notification (Log-Only Default)` → **Save**.

## Verify executions later

Left sidebar **Executions** → filter by workflow name → open the latest run →
click **Summarize run + stop conditions** for the one-line verdict, or the
red node for the failure. A healthy dry run is green with `ok: true` (the
outreach blueprint is `ok: true` even while `seedReady: false` — that is a
blocker to read, not a workflow failure). Check the first scheduled run the
morning after activation; do not assume a schedule fired.

## Schedules and caps

| Workflow | Schedule | Cap / limit |
|---|---|---|
| Outreach blueprint | Weekdays 09:00 Regina, once | Preview only; app daily cap + warm-up ramp still govern any future real batch, shared with the daily cron |
| Vendor blueprint | Mondays 06:00 Regina | 500 prices/call; real biweekly cadence lives in the existing workflow — do not run both live |
| Alerts/digest blueprint | Daily 07:00 Regina | Digest at most once/day from n8n **or** Vercel, never both |
| Error notification | On error | One POST per failed execution, only if all three gates are flipped |
| HTTP retries | 2 tries, 5 s apart | Timeouts 30–300 s per node; execution timeout 600–900 s |

## Failure handling

| Symptom | Meaning | Do |
|---|---|---|
| 401 on a `scopeiron.ca` node | Bearer credential missing/wrong, or placeholder not replaced (step 4) | Re-select the credential; if still 401, re-copy `CRON_SECRET` from Vercel into the credential. Do not put it in a header field in the JSON. |
| 500 "Server is not configured correctly" | `CRON_SECRET` unset in the app environment | Stop; fix the Vercel env var first. Retrying will not help. |
| `seedReady: false` | No successful own-inbox seed in 30 days | Expected now. Real seed is its own approved step (`seed:true, dryRun:false`, own inboxes only), then re-run this blueprint. |
| `sendingEnabled: false` / `OUTREACH_ENABLED` blocker | Sending switches off | Expected now. Flipping either is a separate decision, never done from n8n. |
| Vendor summary `written` not 0 | Something wrote prices | Deactivate the workflow immediately and report it; as shipped this cannot happen. |
| Digest ran unexpectedly | Both gates were flipped, or Vercel daily called it | Check `digestEnabled`/`dryRun` in Settings and who owns the daily digest; deactivate the blueprint. |
| Status 503 | Automation unhealthy (stale/failed runs) | Read `problems` in the summary; check app logs. The operator alert email is deduped to once/day. |
| Execution never appears | Workflow still inactive, or schedule timezone | Confirm the Active toggle and `America/Regina` in workflow settings; run manually once. |

## Stop conditions (hard rules)

- Never add a live-send node, set `dryRun: false`, or flip
  `sending_enabled` / `OUTREACH_ENABLED` from these templates. Going live is
  a separate, explicitly approved change with CASL checks (consent basis,
  suppression/unsubscribe lists, mailing address, daily cap) proven first.
- Never paste `CRON_SECRET`, the events webhook secret, or any API key into
  JSON, docs, chat, or a Code node. Credentials live only in n8n's
  credential store, referenced by name.
- Never put a personal email or phone number in a workflow. Public contact
  is `support@scopeiron.ca`; error alerts go to a notify URL or nowhere.
- Never invent supplier prices or point `vendorFeedUrl` at anything but a
  real supplier feed. Empty feed = stop, by design.
- One owner per job: if Vercel's daily cron or a live n8n workflow already
  runs it, the blueprint stays a preview until ownership is decided.
- Rollback is always: deactivate the workflow (top-right toggle). Templates
  write nothing, so there is nothing to undo in the app.

## Validation

`tests/n8n-blueprint.test.ts` parses every template and asserts: inactive,
`Settings.dryRun: true`, no `dryRun: false` anywhere, credential placeholder
by name only, no secret-shaped strings, no email except `@scopeiron.ca`, no
phone-shaped strings, connections point at real nodes, and the seed-gate /
scoreboard / vendor-cap / error-trigger pieces are present.

```bash
npx vitest run tests/n8n-blueprint.test.ts
```

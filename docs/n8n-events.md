# Events sent to n8n

The app posts one JSON message for each thing that happens between a first visit and a paid subscription. The code is `lib/growth-events.ts`.

## Turning it on

Nothing is sent until all of these are true:

1. `20261217120000_growth_events.sql` has been applied.
2. `EVENTS_WEBHOOK_URL` is set to the n8n webhook address. It must start with `https://`.
3. `EVENTS_WEBHOOK_SECRET` is set to a random value of 32 or more characters, and n8n has the same value saved as a credential.

Remove either setting to stop. Events keep being recorded and go out once both are back, as long as they were never tried 8 times.

`/api/cron/events` records and sends. The daily job calls it. For faster follow-up, have n8n call it every 15 minutes with the cron secret as a bearer token. Running it twice does no harm.

## The message

```json
{
  "id": "proposal_signed:6f1c…",
  "event": "proposal_signed",
  "occurred_at": "2027-01-12T17:04:11.000Z",
  "company_id": "…",
  "trade": "electrical",
  "province": "SK",
  "campaign": "sk-electrical",
  "data": { "proposal_id": "…" }
}
```

`trade`, `province`, `campaign` and `company_id` can be null.

## Checking it is ours

Two headers come with each message:

- `X-ScopeIron-Event-Id`: the same as `id`.
- `X-ScopeIron-Signature`: `t=<unix seconds>,v1=<hex>`, where the hex is HMAC-SHA256 of `<t>.<raw body>` using the shared secret.

In n8n, switch on "Raw body" in the Webhook node, work out the same HMAC, and compare. Refuse the message if it does not match or if `t` is more than 5 minutes old.

## Retries and repeats

Any answer other than 2xx counts as a failure. The next try waits 5 minutes, then 10, 20 and so on, and stops after 8. A message can arrive twice if an answer is lost, so save each `id` and ignore one already handled.

Answer as soon as the message is saved. The app waits 8 seconds.

## The events

| Event | Comes from | Notes |
|---|---|---|
| `calculator_completed` | The visitor's browser | A calculator was changed and left for ten seconds. No person is identified |
| `demo_completed` | The visitor's browser | Reached the last step of the demo by hand |
| `lead_captured` | `leads` | `data.email` is present only when the marketing box was ticked |
| `trial_started` | `companies` | `data` has the campaign tags from signup |
| `first_quote_created` | `estimates` | Sample estimates do not count |
| `proposal_sent` | `proposal_shares` | The first share link for a proposal |
| `proposal_signed` | `proposal_shares` | The client accepted |
| `change_order_signed` | `change_orders` | Approved, with a signature |
| `progress_invoice_created` | `invoices` | Invoices on a project |
| `crew_invited` | `invitations` | |
| `trial_expiring` | `companies` | Two days or less left |
| `subscription_started` | `companies` | Stripe status became active. `data` has the campaign tags from signup, the same as `trial_started` |
| `payment_failed` | `companies` | Stripe status is past due. Once per billing period |
| `subscription_cancelled` | `companies` | |
| `winback_eligible` | `companies` | Trial or subscription ended 14 to 45 days ago |
| `unsubscribe` | `email_unsubscribes` | `data.email` and `data.scope`. Every opt-out on file is sent once |
| `suppression` | `outreach_suppressions` | `data.email` or `data.domain` |

`subscription_started`, `payment_failed` and `subscription_cancelled` carry the time the app first saw the change. Stripe has the exact time.

## Rules for any workflow built on these

- An event is not permission to send marketing. Check the unsubscribe and suppression lists first, and use `marketing_consent` on `lead_captured`.
- `winback_eligible` carries no address on purpose. The person has to be looked up and checked before anyone writes to them.
- The app already sends the trial emails. Do not send a second set from n8n.

## The scoreboard

`/api/cron/scoreboard?days=30` returns the funnel in order, split by trade, province and campaign. It needs the cron secret. The same figures are in the `growth_scoreboard` view in Supabase. Each one counts rows in `growth_events`, and each row's `key` names the record it came from.

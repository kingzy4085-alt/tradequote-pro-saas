# Reply handling: how a reply or an opt-out stops the sequence

Cold outreach is a three-step sequence (steps due 4 and 7 days apart, `lib/outreach-sequence.ts`). A lead
only gets a follow-up while its status is `sent`, so anything that moves it out of `sent` — or onto
`outreach_suppressions`, which the sender checks before every send — ends the sequence. This file says, for
every way a "stop" or an answer can arrive, what records it and what still needs a human.

## What each arrival does today

| Arrival | Recorded by | Lead afterwards |
| --- | --- | --- |
| One-click unsubscribe (the `List-Unsubscribe` link / `List-Unsubscribe-Post`) | `POST /api/email/unsubscribe` writes `email_unsubscribes`, then `suppress()` | `unsubscribed`, suppressed, copied to Brevo's blocked list |
| Brevo `unsubscribed` event (e.g. Brevo's own footer link) | Brevo webhook → `lib/brevo-events.ts` → `suppress()` | `unsubscribed`, suppressed |
| Brevo hard bounce / invalid / spam report | Brevo webhook → `suppress()` | `bounced` / `unsubscribed`, suppressed |
| A reply relayed to the webhook (`event: replied` / `reply`) | Webhook matches the send by message id, by the reply's In-Reply-To / References, or by the sender's address, in that order | `replied` |
| A reply relayed to `POST /api/email/inbound-reply` | `lib/inbound-reply.ts` → `markReply` | `replied`; if the whole message is only an opt-out ("unsubscribe", "stop", "remove me"), `unsubscribed` and suppressed |
| A reply or opt-out a person sees in the inbox | A person, through the manual path below | Depends on the class recorded |
| A reply or opt-out nobody records | **Nothing. The follow-ups keep going.** | Still `sent` |

## The gap this closes, in plain words

Brevo's transactional webhook has no reply event. Outreach mail is sent with reply-to
`support@scopeiron.ca` (or `EMAIL_REPLY_TO`), so a lead's answer — including a typed "unsubscribe" — is a
plain email in that inbox. Before this change, no code, cron or n8n workflow read that inbox, and the only
recording path was a person noticing the email and marking it by hand. One Gmail opt-out already arrived
that way (from mail sent before the List-Unsubscribe header carried only the one-click link), was not
recorded, and a follow-up stayed due.

## Recording a reply or opt-out by hand (works today, no setup)

With the cron secret, POST to `/api/cron/outreach` (a real marking needs `dryRun` exactly `false`):

```json
{ "dryRun": false, "reply": { "email": "owner@example.ca", "classification": "unsubscribe", "note": "Typed 'unsubscribe' in a reply, 2026-12-30" } }
```

Classes: `interested`, `not_interested`, `unsubscribe`, `bounce`, `out_of_office`, `wrong_person`, `other`.
`unsubscribe`, `not_interested` and `bounce` also suppress the address; every class ends the sequence.
Use this for anything seen in the support inbox until a relay below is live — including replies to mail
sent before the one-click-only List-Unsubscribe header, whose Gmail opt-outs can still arrive as email.

## Options for hearing replies automatically (pick one; none needs a database change)

1. **n8n mailbox trigger (no new mail routing).** Add an IMAP/Gmail trigger on the reply-to inbox to the
   outreach workflow: on a new message, POST its `{ from, subject, text }` to
   `https://scopeiron.ca/api/email/inbound-reply` with header `Authorization: Bearer <BREVO_WEBHOOK_SECRET>`.
   Needs whoever holds the inbox credentials to connect them in n8n. This is the smallest change: the
   inbox address stays the same.
2. **Brevo Inbound Parsing (no inbox polling).** Create an inbound domain/subdomain in Brevo (e.g.
   `reply.scopeiron.ca`, MX records Brevo specifies), set `EMAIL_REPLY_TO` to an address on it, and point
   Brevo's inbound webhook at the same `/api/email/inbound-reply` URL — it already accepts Brevo's
   `{ items: [...] }` payload. Replies stop landing in the support inbox, so anything that is not a lead
   reply (a customer writing for help) must be watched there or forwarded; that trade-off is the decision
   to make before switching.
3. **Relay to the existing webhook.** Any relay that can POST JSON can instead send
   `{ "event": "replied", "email": "<sender>", "in-reply-to": "<original message id>" }` to
   `/api/email/brevo-webhook` with the same bearer secret. The sender's address alone also matches.

Not possible: Brevo's transactional webhook itself reporting replies. It does not have the event.

## Known limits

- A substantive reply is recorded as `replied` / class `other` — never classified by its text. Only a
  message that is *nothing but* an opt-out is treated as one (`lib/inbound-reply.ts`).
- Marking a reply stores `replied_at` and, through `markReply`, a classification. Those columns arrive
  with the outreach canonical migration (`20261220120000_outreach_canonical.sql`). Where they are missing,
  the status alone is written — the sequence still ends — and `markReply` says so in its result.
- Suppression is checked before every send and `suppress()` also moves a lead that is mid-send
  (`processing`), so an opt-out recorded while a batch is running still wins.

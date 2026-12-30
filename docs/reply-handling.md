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
| A reply relayed to the webhook (`event: replied` / `reply`) | Webhook matches the send by the reply's In-Reply-To / References, by message id, or by the sender's address, in that order | `replied` |
| A reply relayed to `POST /api/email/inbound-reply` | `lib/inbound-reply.ts` → `markReply` | `replied`, or `unsubscribed` and suppressed when the sender asks not to be emailed |
| A reply or opt-out a person sees in the inbox | A person, through the manual path below | Depends on the class recorded |
| A reply or opt-out nobody records | **Nothing. The follow-ups keep going.** | Still `sent` |

## The gap this closes, in plain words

Brevo's transactional webhook has no reply event. Outreach mail is sent with reply-to
`EMAIL_REPLY_TO` (`support@scopeiron.ca` when that is not set; in production real answers have arrived at
`hello@scopeiron.ca`), so a lead's answer — including a typed "unsubscribe" — is a
plain email in that inbox. Before this change, no code, cron or n8n workflow read that inbox, and the only
recording path was a person noticing the email and marking it by hand. One Gmail opt-out already arrived
that way, from mail sent before the List-Unsubscribe header carried only the one-click link. It was recorded
by hand on 2026-12-30.

## Recording a reply or opt-out by hand (works today, no setup)

With the cron secret, POST to `/api/cron/outreach` (a real marking needs `dryRun` exactly `false`):

```json
{ "dryRun": false, "reply": { "email": "owner@example.ca", "classification": "unsubscribe", "note": "Typed 'unsubscribe' in a reply, 2026-12-30" } }
```

Classes: `interested`, `not_interested`, `unsubscribe`, `bounce`, `out_of_office`, `wrong_person`, `other`.
`unsubscribe`, `not_interested` and `bounce` also suppress the address; every class ends the sequence.
Use this for anything seen in the support inbox until a relay below is live — including replies to mail
sent before the one-click-only List-Unsubscribe header, whose Gmail opt-outs can still arrive as email.

## The relay: n8n reads the support inbox

Mail to `hello@scopeiron.ca` and `support@scopeiron.ca` is forwarded by Cloudflare Email Routing to a Gmail inbox.
`n8n/scopeiron-support-inbox-replies.json` watches that inbox and reports each new email to
`POST /api/email/inbound-reply`. It has three steps: Gmail trigger, tidy, post. It sends no email.

**Set up, once, after this is deployed:**

1. In n8n, open a new workflow, then the three-dot menu, then **Import JSON** (older versions: **Import from
   file**), and pick `n8n/scopeiron-support-inbox-replies.json`. It arrives switched off.
2. Open **New mail to support** and choose or connect (**Sign in with Google**) the Gmail account that receives
   this mail. n8n asks Google for full Gmail access; it can be removed in the Google account at any time.
3. Open **Record reply or opt-out** and choose the credential the outreach workflow already uses,
   `ScopeIron CRON_SECRET (Bearer)`. No new secret is needed.
4. **Publish** the workflow (older versions: switch it on). It sees only mail that arrives after this, so check
   older mail by hand.

**What it reads.** Every 10 minutes, only email addressed to `hello@`, `support@` or `outreach@scopeiron.ca` and not sent by us,
read or unread, spam folder included (an opt-out can land there). Nothing else in the inbox is fetched.
Sender, subject, text and the auto-reply headers go to our own site and nowhere else. The text is read once
to look for an opt-out and is not stored, and n8n keeps no copy of successful runs.

**Who decides reply or opt-out.** The endpoint, in `lib/inbound-reply.ts`, not the workflow, so there is one
rule and it is tested. The endpoint's answer names what it did: `status` is `replied` or `unsubscribed`.

| The email | What happens |
| --- | --- |
| Asks to be unsubscribed, removed or not emailed, in its own words | Suppressed, sequence ends |
| Any other reply from a lead | Marked `replied`, sequence ends |
| An out-of-office or other automatic answer | Nothing changes, follow-ups carry on |
| From someone who is not a lead, such as a customer | Nothing changes |
| From a lead who already unsubscribed, bounced or replied | Nothing changes, the earlier record stands |

**Check it.** Send a reply and an opt-out to the support address from two test addresses that are in the lead
queue, wait 10 minutes, and read the two leads: one should be `replied`, one `unsubscribed`.

**If it fails.** n8n tries five times. After that the run shows as failed under **Executions**, with the email in
it: open it and choose **Retry**. The trigger does not fetch the same email again by itself.

## Fallback, declined by Kyle on 2026-12-30: a second forwarding address

Kyle approved not forwarding. Reopen this only if Gmail cannot be connected to n8n, and only with a new yes.
The steps cover `support@` only; `hello@` would need the same.

If Gmail cannot be connected to n8n, Muse can read the replies through its own mailbox. Kyle's Gmail keeps
receiving everything. **Apply this only on Kyle's explicit yes. Muse's side makes the change.**

1. Cloudflare, `scopeiron.ca`, **Email**, **Email Routing**, **Destination addresses**: add Muse's mailbox (the
   address is in Kyle's December 30 message; it stays out of this public repository) and confirm it from the
   email Cloudflare sends.
2. A routing rule forwards to one address, so a second needs an Email Worker. Create one that forwards to both,
   Kyle's address first, and point the `support@scopeiron.ca` rule at it:

   ```js
   export default {
     async email(message, env) {
       await message.forward(env.OWNER_ADDRESS); // Kyle's inbox: first, so it never depends on the second
       try {
         await message.forward(env.MUSE_ADDRESS);
       } catch (error) {
         console.error('second forward failed', error.message);
       }
     },
   };
   ```

3. Send one test email and see it arrive in both.
4. To undo it, point the rule back at Kyle's address.

What Kyle would be agreeing to: every email sent to support, customers' included, is also delivered to Muse.
This only lets Muse read replies. Recording them still takes the endpoint or the manual path above.

## Other ways in

- **Brevo Inbound Parsing.** The endpoint accepts its `{ items: [...] }` payload, with `BREVO_WEBHOOK_SECRET` as
  the bearer token. It needs a separate reply domain, and replies would stop reaching the support inbox.
- **The Brevo webhook.** `{ "event": "replied", "email": "<sender>", "in-reply-to": "<original message id>" }` to
  `/api/email/brevo-webhook` also works. The sender's address alone matches too.

Brevo's transactional webhook has no reply event of its own.

## Known limits

- A reply is recorded as `replied`, class `other`. What it meant is never guessed. The one thing read from the text
  is a request not to be emailed, in the sender's own words, in English or French, not in the text they quote.
- The sender's address on an email can be faked. The most a faked email can do here is stop our outreach to that
  address.
- A lead who answers from a different address than the one we wrote to is not matched. Mark those by hand.
- Marking a reply stores `replied_at` and, through `markReply`, a classification. Those columns arrive
  with the outreach canonical migration (`20261220120000_outreach_canonical.sql`). Where they are missing,
  the status alone is written — the sequence still ends — and `markReply` says so in its result.
- Suppression is checked before every send and `suppress()` also moves a lead that is mid-send
  (`processing`), so an opt-out recorded while a batch is running still wins.

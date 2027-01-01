# Sending domains

Cold outreach can go out from several addresses, one per subdomain of scopeiron.ca. This page says how that works and how to add one.

**Today:** `outreach@scopeiron.ca` is on. `outreach@send.scopeiron.ca` starts on 2027-01-04; until that day it sends nothing and changes nothing. Everything is set in one file, `lib/sending-domains.json`. A change to that file goes live on the next deploy.

## Add a subdomain

This uses `go.scopeiron.ca` as the example. For `send.scopeiron.ca`, skip step 3's SPF and DMARC records and step 5's new line: they are already there.

1. **Pick a name.** One word before `scopeiron.ca`. Never `mail.`: the code refuses any `mail.` subdomain, even one that is switched off.
2. **Add it in Brevo.** Settings > Senders, Domains, IPs > Domains > Add a domain. Enter the whole subdomain (`go.scopeiron.ca`). Choose "Authenticate the domain yourself", so Brevo shows the records and doesn't change any existing ones. Leave the page open.
3. **Add the DNS records** in the table below, wherever scopeiron.ca's DNS is managed. In Cloudflare, set the DKIM CNAMEs to "DNS only" (grey cloud).
4. **Go back to Brevo and press Authenticate.** Wait until the domain shows as authenticated. DNS can take up to 48 hours. Then add `outreach@go.scopeiron.ca` under Senders and wait until it shows as verified. Do not go on until both are done.
5. **List it, switched off:**

   ```json
   { "address": "outreach@go.scopeiron.ca", "domain": "go.scopeiron.ca", "enabled": false, "startDate": null, "seedTest": true }
   ```

   `seedTest` only asks for step 6's test email. It never lets the address write to a lead.

6. **Test it.** After the deploy, the next hourly job sends the seed test from the new address by itself, to support@ and hello@scopeiron.ca only. If Brevo refuses it, the job tries again about a day later. To send one by hand: `POST /api/cron/outreach` (cron secret) with `{ "seed": true, "dryRun": false, "from": "outreach@go.scopeiron.ca" }`. Check that both arrive outside spam, that a reply goes to the `EMAIL_REPLY_TO` address (hello@scopeiron.ca on the live site), and that the message's original shows SPF, DKIM and DMARC as PASS for the new subdomain. `{ "dryRun": true, "checkSender": true }` shows which listed senders Brevo will send from.
   **Don't press Unsubscribe in a test email.** It puts our own inbox on the do-not-email list and in Brevo's blocklist, and every later test then skips it. When both inboxes are blocked no test goes out, and 30 days later all sending stops. On 2026-12-31 both were: support@ since the unsubscribe test of 2026-12-21, and hello@ since it bounced the same day. support@ was cleared; hello@ is still blocked, so the tests rely on support@ alone.
   A new sender sends nothing until one seed test from it has gone out. The code checks that, but only you can check that it landed outside spam.
7. **Switch it on:** set `enabled` to true and `startDate` to the first sending day, such as `"2027-01-11"`.

The new address starts at 20 a day. It shares the total cap; it does not add to it.

## DNS records

Copy the names and values from Brevo's page for that subdomain. Brevo makes them when the domain is added, and they are different for every domain. **Never guess them or copy them from another domain.** If Brevo's page and this table differ, Brevo's page is right.

| Record | Type | Name | Value |
| --- | --- | --- | --- |
| Brevo code | TXT | From Brevo (usually the subdomain itself) | **From Brevo** |
| DKIM | 2 CNAME, or 1 TXT on some accounts | From Brevo | **From Brevo** |
| SPF | TXT | `go.scopeiron.ca` | `v=spf1 include:spf.brevo.com ~all` |
| DMARC | TXT | `_dmarc.go.scopeiron.ca` | The same value as `_dmarc.send.scopeiron.ca` |

- One SPF record per name and one DMARC record per name. Two of either makes both invalid.
- Brevo doesn't need SPF to authenticate a domain. We add it because some mail servers look for it.
- Leave scopeiron.ca's own records alone.

`send.scopeiron.ca` has all of its records, and Brevo shows it as authenticated (2026-12-30).

Brevo's own guide: [Authenticate your domain with Brevo](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC).

## How much goes out

**The total cap always wins.** The total for all senders is the lowest of four numbers:

1. `daily_cap` in `outreach_settings` (30 today);
2. the warm-up week in `outreach/warmup-schedule.json`;
3. `globalDailyCap` in `lib/sending-domains.json` (250, the same as the top warm-up week, so it changes nothing today);
4. `totalRamp` in `lib/sending-domains.json`: 30 a day, then 60, then 90.

Adding a sender therefore never raises the total.

**The 30, 60, 90 ramp moves by itself, and only while email stays clean.** It counts from 2027-01-04. It goes up one step after 7 full days (`minFullDays`; a full day sends at least half the cap, and more than the step before allowed) with under 2% bounced and no spam complaint since the last step. So 60 comes no sooner than January 11 and 90 no sooner than January 18. A bad week holds it, and a late bounce can take it back a step. For it to go past 30 at all, `daily_cap` in `outreach_settings` has to be raised to 90 once: that is a change to live data, so it needs Kyle's yes. Until then days of 30 count towards 60 but not towards 90, so raising it late still gives a week at 60 first.

**Who writes to a new company:** an address still on its own ramp comes first, as long as it has room. `outreach@scopeiron.ca` finishes the follow-ups it started and takes what is left. So the outreach moves to `send.scopeiron.ca` as fast as its ramp allows.

**Each subdomain also has its own cap, which rises in stages:** 20, 40, 75, 110, 150, 225, 300 a day. It moves up one stage when, since it reached the present stage, all of these are true:

- at least 3 full days (`minFullDays`). A full day is one that reached half of the stage's cap, so a trickle doesn't count;
- at least 100 emails (`minSends`). With fewer, one bounce is already 1% or more, too few to judge a 2% rate;
- under 2% bounced and under 0.1% reported as spam. One complaint needs more than 1,000 emails at that stage to be under 0.1%, so in practice a complaint holds the stage.

Today never counts, because its bounces are still coming in. The fastest possible climb is 5 days at 20, then 3 days a stage: 20 sending days to reach 300. The stage is worked out from the send log every time, so a late bounce can move a sender back down.

The total cap holds the ramp back too. The 300 stage can't be reached while the total tops out at 90.

`outreach@scopeiron.ca` skips the stages (`alreadyWarm`), because it was sending before they existed. Only that address may.

## When a sender pauses itself

A sender stops when, over the last 7 days, it has:

- **any spam complaint** made in those 7 days, however long ago the email went out, or
- **over 2% of its emails bounced**, and at least 2 bounces for a subdomain (`minBounces`), or 3 for `outreach@scopeiron.ca` (`minBouncesAlreadyWarm`).

**The minimum is the owner's choice.** The literal rule, "pause over 2%", is a minimum of 1. With it, a single bounce pauses any sender that sent fewer than 50 emails in 7 days, so one bad address in a new subdomain's first two days would stop it. With 2, two bounces in the first 20 emails stop it. `outreach@scopeiron.ca` had 2 bounces in 123 emails when this was written (1.6%), so none of these minimums would have paused it. Both numbers are in `lib/sending-domains.json`.

Hard bounces and invalid addresses count. Soft bounces and blocks don't.

The daily report says which domain is paused and why, as a critical alert. The sender starts again by itself when the bounced emails, or the complaint, are over 7 days old. To keep it off, set `enabled` to false.

**The older rule for the whole program still applies, and is checked first:** one spam complaint in 7 days, or 2 or more bounces that are over 3% of everything sent, stops every sender.

## Which address a lead hears from

- **New leads** are spread over the senders that are on and healthy. One still on its ramp comes first while it has room. Between senders alike, the choice depends only on the lead's address, so it is the same every time while the same senders are available. If a lead's usual sender is full, paused, off or not verified, the lead's first email goes from the next sender instead. So the address a new lead hears from can move, up until the first email.
- **Follow-ups come from the address that sent the first email.** If that sender is paused, off or full, the follow-up waits. It never switches address. A follow-up more than 45 days after the last email is never sent.
- The sender is recorded at the end of `detail` in `outreach_send_log`, as `[from outreach@go.scopeiron.ca]`. A row without that note is from `outreach@scopeiron.ca`. Don't edit or clean that text.
- Replies go to the address in `EMAIL_REPLY_TO`, or support@scopeiron.ca when it isn't set. It is hello@scopeiron.ca on the live site. Every email from every sender keeps the business name, mailing address and unsubscribe link.

## Rotate or retire a sender

Set `enabled` to false on the old one and true on the new one. **Don't delete the old entry**, and never delete `outreach@scopeiron.ca`: the code refuses the file without it. After a month or more off, set a new `startDate` so the address warms up again from 20.

## What stops everything

- A mistake in `lib/sending-domains.json`: nothing sends, and the run and the daily report say what is wrong.
- The send log, the email events or the suppression list can't be read.
- Any sender besides `outreach@scopeiron.ca` is on, past its start date, and Brevo can't say which senders are verified. If Brevo answers, a sender it hasn't verified is skipped and the others go on. An address counts as verified when Brevo lists it as an active sender, or doesn't list it but has authenticated its whole domain. `outreach@scopeiron.ca` is the second kind.
- No seed test has succeeded in the last 30 days. The hourly job renews the test for each address that is on when it is 23 days old, so this only stops sending when a week of daily tries has failed. A renewed test proves that Brevo accepted the email. It does not prove that the email missed the spam folder, so look at the support inbox when one arrives.

A new sender with no successful seed test is skipped in the same way.

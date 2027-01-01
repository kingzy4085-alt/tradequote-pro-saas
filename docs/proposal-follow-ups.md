# Proposal follow-ups

A client who was emailed a proposal and has not answered gets two reminders: one on day 2 and one on
day 5. They come from the company, reply to the company and open the same link the client already has.

## When

- Day 0 is the company's own calendar day when the proposal email went out.
- Each reminder goes out between 9:00 and 16:59 in the company's time zone, on its day or the day after.
  Later than that it is dropped.
- Emailing the proposal again restarts the count. A link that was copied, not emailed, gets no reminders.

## What stops them

- The client signs or declines, the link expires or is turned off, the prices' valid-until date passes, or
  the proposal is anything but Sent. A client who signed on paper is still reminded until someone sets the
  proposal to Accepted.
- **Pause reminders** on the proposal, or the checkbox under Settings > Company (on by default).
- The company's trial or subscription has ended.
- The client pressed "Stop reminders". That covers this one company and is kept in
  `proposal_reminder_opt_outs`, apart from the general unsubscribe list. Opening the link shows a button
  and changes nothing, because mail scanners open links.
- The address is on the do-not-email list (by address or domain) or the marketing opt-out list. If a list
  can't be read, nothing is sent and the next hour tries again.

## Spam reports

One spam report on any email from our Brevo account, these reminders included, pauses all cold outreach for 7 days
(`reputationProblem` in `lib/outreach.ts`). Every email shares that account's reputation, so the pause is on purpose.

## Replies

Replies go to the company's email, or to the sign-in email of whoever pressed Email when the company has
none. The client link panel shows the address before anything is sent. If that person later leaves the company,
replies to the reminders still reach them, so set a company email.

## How the link is rebuilt

The database never holds a link, only its hash. An emailed link is made from a random seed and
`UNSUBSCRIBE_SECRET`, and only the seed is stored. The job makes the link again and sends it only when its
hash matches the live one. The seed opens nothing without the secret. Without `UNSUBSCRIBE_SECRET`,
proposals still send, with an ordinary random link and no reminders. Changing it ends the reminders still
waiting; the links clients already have keep working.

## Where things are

| What | Where |
| --- | --- |
| Rules and wording of the status line | `lib/proposal-follow-ups.ts` |
| The job, hourly from 12:00 to 23:00 UTC | `app/api/cron/proposal-follow-ups` |
| The two emails | `renderProposalReminder` in `lib/proposal-email.ts` |
| Stop link | `app/api/email/stop-reminders` |
| Pause and resume | `app/api/proposals/[id]/follow-up` |
| Tables and permissions | `supabase/migrations/20270101061128_proposal_follow_ups.sql` |

Until that file is applied, everything else works as before and no reminder is planned or sent. Apply it
before the code if you can: proposals emailed in between get none.

"Opened" in the status line can be a mail scanner, not the client. A reminder that timed out is never sent
again, because it may have arrived.

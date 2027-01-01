import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { emailSettings } from '@/lib/automation';
import { subscriptionAllowsWrite } from '@/lib/context';
import { cronSummaryFailed, requireCron } from '@/lib/cron';
import { claimReleasable, sendEmail, type SendResult } from '@/lib/email';
import { env } from '@/lib/env';
import { isOptedOut } from '@/lib/outreach';
import { hashPortalToken, portalTokenFromSeed, portalUrl } from '@/lib/portal';
import { proposalSender, renderProposalReminder } from '@/lib/proposal-email';
import { followUpsNotReady, nextReminder, reminderHold, replyAddress, stopRemindersUrl, type FollowUp, type ReminderHold, type StoppedReason } from '@/lib/proposal-follow-ups';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const BATCH_SIZE = 200;
const DAY_MS = 86_400_000;
// Sending is one request at a time, so stop in time to answer. What is left waits for the next hour.
const TIME_BUDGET_MS = 45_000;
/** Answers that will not change for this link, so the row is marked and never looked at again. */
const FINAL = new Set<string>(['opted_out', 'do_not_email', 'no_link'] satisfies StoppedReason[]);

type Row = Pick<FollowUp, 'started_at' | 'day2_claimed_at' | 'day5_claimed_at'> & { share_id: string; company_id: string; proposal_id: string; recipient: string; reply_to: string | null; link_seed: string };
type Share = { token_hash: string; expires_at: string; revoked_at: string | null; decided_at: string | null };
type Proposal = { title: string | null; client_name: string | null; status: string; valid_until: string | null };
type Company = { id: string; name: string; province: string | null; phone: string | null; email: string | null; address: string | null; proposal_reminders: boolean; subscription_status: string; trial_ends_at: string };
type Check = { hold: ReminderHold | 'unreadable' } | { proposal: Proposal; company: Company; url: string };

/**
 * Sends the day 2 and day 5 reminders that are due, from 9:00 to 16:59 in each company's own time
 * zone. Vercel calls it once in every hour from 12:00 to 23:00 UTC; running it again or twice at once
 * is safe. Each reminder is claimed in proposal_follow_ups before it is sent, everything that can stop
 * it is read again after the claim, and the claim is given back only when the email certainly did not
 * go. Answers counts only, never an address; 500 when any part failed. `ready: false` means the
 * database file is not applied yet, or UNSUBSCRIBE_SECRET is not set: nothing to do.
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;

  const settings = emailSettings();
  if (!settings) return NextResponse.json({ ok: false, notConfigured: true }, { status: 500 });
  const secret = env.proposalLinkSecret();
  if (!secret) return NextResponse.json({ ok: true, ready: false });

  const admin = createSupabaseAdminClient();
  const started = Date.now();
  const summary = { checked: 0, sent: 0, refused: 0, held: 0, alreadySent: 0, failed: 0, outOfTime: false };
  const finish = () => NextResponse.json({ ...summary, ok: !cronSummaryFailed(summary) }, { status: cronSummaryFailed(summary) ? 500 : 200 });

  /** Everything that can stop a reminder, read fresh. A list that can't be read stops it too. */
  async function check(row: Row): Promise<Check> {
    const [state, share, proposal, company, stopped, optedOut] = await Promise.all([
      admin.from('proposal_follow_ups').select('paused_at, stopped_reason').eq('share_id', row.share_id).maybeSingle(),
      admin.from('proposal_shares').select('token_hash, expires_at, revoked_at, decided_at').eq('id', row.share_id).maybeSingle(),
      admin.from('proposals').select('title, client_name, status, valid_until').eq('id', row.proposal_id).maybeSingle(),
      admin.from('companies').select('id, name, province, phone, email, address, proposal_reminders, subscription_status, trial_ends_at').eq('id', row.company_id).maybeSingle(),
      admin.from('proposal_reminder_opt_outs').select('email').eq('company_id', row.company_id).eq('email', row.recipient).limit(1),
      isOptedOut(admin, row.recipient),
    ]);
    if ([state, share, proposal, company, stopped].some((r) => r.error) || !stopped.data || optedOut === null) return { hold: 'unreadable' };
    // Deleted since the list was read
    if (!state.data || !share.data || !proposal.data || !company.data) return { hold: 'closed' };
    const [s, p, c] = [share.data as Share, proposal.data as Proposal, company.data as Company];
    const now = new Date();
    const hold = reminderHold(state.data as Pick<FollowUp, 'paused_at' | 'stopped_reason'>, { share: s, proposal: p, company: c, canWrite: subscriptionAllowsWrite(c, now) }, now);
    if (hold) return { hold };
    if (stopped.data.length) return { hold: 'opted_out' };
    if (optedOut) return { hold: 'do_not_email' };
    // Rebuilt from the seed, and sent only when it is exactly the link the client already has
    const token = portalTokenFromSeed(row.link_seed, secret!);
    return hashPortalToken(token) === s.token_hash ? { proposal: p, company: c, url: portalUrl(settings!.siteUrl, token) } : { hold: 'no_link' };
  }

  async function held(row: Row, hold: ReminderHold | 'unreadable') {
    if (hold === 'unreadable') {
      summary.failed++;
      console.error(`Proposal reminder for company ${row.company_id} held: its records or the do-not-email lists could not be read`);
      return;
    }
    summary.held++;
    if (!FINAL.has(hold)) return;
    const { error } = await admin.from('proposal_follow_ups').update({ stopped_reason: hold }).eq('share_id', row.share_id);
    if (error) console.error(`Proposal reminder for company ${row.company_id} could not be marked stopped (${error.code ?? 'no code'})`);
  }

  let cursor: string | null = null;
  for (;;) {
    let query = admin
      .from('proposal_follow_ups')
      .select('share_id, company_id, proposal_id, recipient, reply_to, link_seed, started_at, day2_claimed_at, day5_claimed_at')
      // Day 6 is the last day anything goes out, and a local day can start up to a day before this clock's
      .gt('started_at', new Date(started - 8 * DAY_MS).toISOString())
      .is('paused_at', null)
      .is('stopped_reason', null)
      .order('share_id', { ascending: true })
      .limit(BATCH_SIZE);
    if (cursor) query = query.gt('share_id', cursor);
    const { data, error } = await query;
    if (error) {
      if (followUpsNotReady(error)) return NextResponse.json({ ok: true, ready: false });
      console.error(`Proposal reminders could not be read (${error.code ?? 'no code'})`);
      return jsonError(500, 'Could not load proposal reminders');
    }
    const rows = (data ?? []) as Row[];
    const { data: companies, error: companyError } = rows.length
      ? await admin.from('companies').select('id, province').in('id', [...new Set(rows.map((r) => r.company_id))])
      : { data: [], error: null };
    if (companyError) {
      console.error(`Companies for proposal reminders could not be read (${companyError.code ?? 'no code'})`);
      return jsonError(500, 'Could not load companies');
    }
    const provinces = new Map((companies as { id: string; province: string | null }[]).map((c) => [c.id, c.province]));

    for (const row of rows) {
      if (Date.now() - started > TIME_BUDGET_MS) {
        summary.outOfTime = true;
        return finish();
      }
      summary.checked++;
      if (!provinces.has(row.company_id)) continue;
      const next = nextReminder(row, provinces.get(row.company_id), new Date());
      if (!next?.due) continue;

      // Looked at before the claim as well, so a proposal that is already answered is never claimed every hour
      const before = await check(row);
      if ('hold' in before) {
        await held(row, before.hold);
        continue;
      }

      // Only one run can win this update, so two at once can't both send
      const claimed = `day${next.day}_claimed_at`;
      const { data: claim, error: claimError } = await admin.from('proposal_follow_ups').update({ [claimed]: new Date().toISOString() }).eq('share_id', row.share_id).is(claimed, null).select('share_id');
      if (claimError) {
        summary.failed++;
        console.error(`Proposal reminder for company ${row.company_id} could not be claimed (${claimError.code ?? 'no code'})`);
        continue;
      }
      if (!claim?.length) {
        summary.alreadySent++;
        continue;
      }
      const release = async () => {
        const { error: releaseError } = await admin.from('proposal_follow_ups').update({ [claimed]: null }).eq('share_id', row.share_id);
        if (releaseError) console.error(`Proposal reminder for company ${row.company_id} could not be released; it will not be retried (${releaseError.code ?? 'no code'})`);
      };

      const ready = await check(row);
      if ('hold' in ready) {
        await release();
        await held(row, ready.hold);
        continue;
      }

      const { proposal, company, url } = ready;
      const stopUrl = stopRemindersUrl(settings.siteUrl, row.company_id, row.recipient, secret);
      let result: SendResult;
      try {
        result = await sendEmail(
          { ...settings.config, from: proposalSender(company.name, settings.config.from, settings.sender.business), replyTo: replyAddress(company.email, row.reply_to) ?? settings.config.replyTo },
          { to: row.recipient, ...renderProposalReminder({ day: next.day, company, proposal, url, stopUrl, sender: settings.sender }), unsubscribeUrl: stopUrl },
        );
      } catch {
        // A throw may have come after the provider accepted it, so the claim is kept (docs/trial-email-claim-semantics.md)
        result = { ok: false, error: 'send failed', kind: 'uncertain', uncertain: true };
      }

      if (!result.ok && claimReleasable(result)) {
        // Our settings or the provider's limit: nothing went out, and the rest would fail the same way. The next hour tries again.
        summary.failed++;
        console.error(`Proposal reminders stopped: ${/^Brevo \d+/.exec(result.error)?.[0] ?? result.kind}`);
        await release();
        return finish();
      }
      const outcome = result.ok ? 'sent' : result.uncertain ? 'uncertain' : 'refused';
      if (outcome === 'sent') summary.sent++;
      else if (outcome === 'refused') summary.refused++;
      else summary.failed++;
      // Provider status only: the error body can echo the client's address
      if (!result.ok) console.error(`Proposal reminder for company ${row.company_id} ${outcome}: ${/^Brevo \d+/.exec(result.error)?.[0] ?? 'send failed'}`);
      const { error: outcomeError } = await admin.from('proposal_follow_ups').update({ [`day${next.day}_outcome`]: outcome }).eq('share_id', row.share_id);
      if (outcomeError) console.error(`Proposal reminder outcome for company ${row.company_id} could not be saved (${outcomeError.code ?? 'no code'})`);
    }

    if (rows.length < BATCH_SIZE) break;
    cursor = rows[rows.length - 1].share_id;
  }
  return finish();
}

import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { cronSummaryFailed, requireCron } from '@/lib/cron';
import { claimReleasable, sendEmail, type EmailConfig, type SendResult } from '@/lib/email';
import { env } from '@/lib/env';
import { loadProgress, type Milestone } from '@/lib/first-win';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { dueStep, renderTrialEmail, unsubscribeUrl } from '@/lib/trial-emails';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const BATCH_SIZE = 200;
const NOTHING_DONE: ReadonlySet<Milestone> = new Set();
// Sending is one request at a time, so stop in time to answer. The daily job calls
// this once a day and dueStep sends at most one step, so a missed day never becomes a backlog.
const TIME_BUDGET_MS = 50_000;

type Member = { email?: string | null; full_name?: string | null; role?: string | null };
type CompanyRow = {
  id: string;
  name: string;
  created_at: string;
  trial_ends_at?: string | null;
  company_users?: Member[] | Member | null;
  trial_emails?: { step: string }[] | null;
};

const asArray = <T,>(val: T[] | T | null | undefined): T[] =>
  Array.isArray(val) ? val : val ? [val] : [];

const ownerOf = (c: CompanyRow) => asArray(c.company_users).find((u) => u.role === 'owner');

/**
 * Sends each trialing company's owner the onboarding email that's due. The daily job
 * calls this; it may also be called directly. Safe to run more than once a day: a step
 * is claimed in trial_emails before it's sent, and released again if sending fails.
 * Answers 500 when any company failed or the run ran out of time, counts in the body.
 * With email not configured it answers 200 with notConfigured (the daily orchestrator
 * treats that as a failure; a direct caller may not).
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;

  // Missing email settings skip the job and say so; they never crash it
  let config: EmailConfig;
  let sender: { business: string; address: string };
  let secret: string;
  try {
    config = { apiKey: env.brevoApiKey(), from: env.emailFrom(), replyTo: env.emailReplyTo() };
    sender = { business: env.businessName(), address: env.businessAddress() };
    secret = env.unsubscribeSecret();
  } catch (err) {
    console.error('Trial email job skipped: email is not configured', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json({ checked: 0, sent: 0, skipped: 0, failed: 0, notConfigured: true });
  }

  const admin = createSupabaseAdminClient();
  const started = Date.now();
  const nowIso = new Date(started).toISOString();
  // Wide enough that a manually extended trial still gets its ending notice.
  const since = new Date(started - 40 * 86_400_000).toISOString();
  const siteUrl = env.siteUrl();
  const summary = { checked: 0, sent: 0, skipped: 0, alreadySent: 0, failed: 0, outOfTime: false };
  const now = new Date(started);
  const finish = () => NextResponse.json({ ...summary, ok: !cronSummaryFailed(summary) }, { status: cronSummaryFailed(summary) ? 500 : 200 });

  let cursor: string | null = null;
  for (;;) {
    let query = admin
      .from('companies')
      .select('id, name, created_at, trial_ends_at, company_users(email, full_name, role), trial_emails(step)')
      .eq('subscription_status', 'trialing')
      .gt('trial_ends_at', nowIso)
      .gt('created_at', since)
      .order('id', { ascending: true })
      .limit(BATCH_SIZE);
    if (cursor) query = query.gt('id', cursor);
    const { data, error } = await query;
    if (error) {
      console.error('Trial email job could not load companies', {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return jsonError(500, 'Could not load companies');
    }
    const companies = ((data ?? []) as unknown as CompanyRow[]).map((c) => ({
      ...c,
      company_users: asArray(c.company_users),
      trial_emails: asArray(c.trial_emails),
    }));

    // Only this batch's owners, so the list can't outgrow a single read. If it can't be
    // read at all, stop: emailing someone who unsubscribed breaks CASL.
    const addresses = [...new Set(companies.flatMap((c) => ownerOf(c)?.email?.trim().toLowerCase() ?? []))];
    let optedOut = new Set<string>();
    if (addresses.length) {
      const { data: unsubscribed, error: unsubError } = await admin.from('email_unsubscribes').select('email, scope').in('email', addresses);
      if (unsubError) {
        console.error('Trial email job could not read unsubscribes', unsubError);
        return jsonError(500, 'Could not read unsubscribes');
      }
      // Someone who only turned off alert emails can still get these
      optedOut = new Set((unsubscribed ?? []).filter((r) => r.scope !== 'alerts').map((r) => String(r.email).toLowerCase()));
    }

    for (const c of companies) {
      if (Date.now() - started > TIME_BUDGET_MS) {
        summary.outOfTime = true;
        console.warn('Trial email job ran out of time; remaining companies wait for the next run');
        return finish();
      }
      summary.checked++;
      const owner = ownerOf(c);
      const to = owner?.email?.trim().toLowerCase();
      const sent = new Set(c.trial_emails.map((s) => s.step));
      if (!c.trial_ends_at) continue;
      const created = new Date(c.created_at);
      const ends = new Date(c.trial_ends_at);
      if (Number.isNaN(created.getTime()) || Number.isNaN(ends.getTime())) {
        summary.skipped++;
        continue;
      }
      let step = dueStep(created, ends, sent, NOTHING_DONE, now);
      if (!step && started - created.getTime() < 86_400_000) continue;
      if (step?.asks || !step) {
        // Only ask for what they have not done. If that can't be read, wait for tomorrow
        const progress = await loadProgress(admin, c.id).catch(() => null);
        if (!progress) {
          summary.failed++;
          continue;
        }
        step = dueStep(created, ends, sent, progress.done, now);
      }
      if (!step) continue;
      if (!to || optedOut.has(to)) {
        summary.skipped++;
        continue;
      }

      // Claim the step first so a second run at the same time can't send it again
      const { data: claim, error: claimError } = await admin
        .from('trial_emails')
        .upsert({ company_id: c.id, step: step.id, recipient: to }, { onConflict: 'company_id,step', ignoreDuplicates: true })
        .select('step');
      if (claimError) {
        // Not the same as losing the claim race: this company got nothing and the
        // run must not report clean. Tomorrow's run tries again.
        summary.failed++;
        console.error(`Trial email ${step.id} for company ${c.id} could not be claimed`, claimError);
        continue;
      }
      if (!claim?.length) {
        summary.alreadySent++;
        continue;
      }

      const unsub = unsubscribeUrl(siteUrl, to, secret);
      const firstName = owner?.full_name?.trim().split(/\s+/)[0] || 'there';
      const email = renderTrialEmail({ step, name: firstName, company: c.name, siteUrl, unsubscribeUrl: unsub, sender });
      let result: SendResult;
      try {
        result = await sendEmail(config, { to, ...email, unsubscribeUrl: unsub });
      } catch (err) {
        // A throw may have happened after the provider accepted it: uncertain, so the claim is kept (docs/trial-email-claim-semantics.md).
        result = { ok: false, error: err instanceof Error ? err.message : String(err), kind: 'uncertain', uncertain: true };
      }
      if (result.ok) {
        summary.sent++;
      } else {
        summary.failed++;
        // Provider status only: the error body can echo the recipient address.
        console.error(`Trial email ${step.id} to company ${c.id} failed: ${/^Brevo \d+/.exec(result.error)?.[0] ?? 'send failed'}`);
        // Release only when it definitely did not go and a retry could work. An uncertain
        // failure may already be in their inbox; a refused address will refuse again.
        if (claimReleasable(result)) {
          const { error: releaseError } = await admin.from('trial_emails').delete().eq('company_id', c.id).eq('step', step.id);
          if (releaseError) console.error(`Trial email ${step.id} for company ${c.id} could not be released; it will not be retried`, releaseError);
        }
      }
    }

    if (companies.length < BATCH_SIZE) break;
    cursor = companies[companies.length - 1].id;
  }

  return finish();
}

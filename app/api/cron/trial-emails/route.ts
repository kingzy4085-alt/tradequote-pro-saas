import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import type { EmailSettings } from '@/lib/automation';
import { cronSummaryFailed, requireCron } from '@/lib/cron';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { TRIAL_COMPANY_COLUMNS, optedOutOf, ownerEmail, sendDueTrialEmail, trialMailer, type TrialCompany } from '@/lib/trial-email-send';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const BATCH_SIZE = 200;
// Sending is one request at a time, so stop in time to answer. A company gets at most one step a run,
// so a missed run never becomes a backlog.
const TIME_BUDGET_MS = 50_000;

/**
 * Sends each trialing company's owner the trial email that's due. vercel.json calls this hourly from 14:00 to
 * 02:00 UTC (the daily job makes the 15:00 call); it may also be called directly. Safe to run any number of times
 * a day: a step is claimed in trial_emails before it's sent, and released again if sending fails.
 * Answers 500 when any company failed or the run ran out of time, counts in the body.
 * With email not configured it answers 200 with notConfigured (the daily orchestrator
 * treats that as a failure; a direct caller may not).
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;

  // Missing email settings skip the job and say so; they never crash it
  let mailer: EmailSettings;
  try {
    mailer = trialMailer();
  } catch (err) {
    console.error('Trial email job skipped: email is not configured', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json({ checked: 0, sent: 0, skipped: 0, failed: 0, notConfigured: true });
  }

  const admin = createSupabaseAdminClient();
  const started = Date.now();
  const nowIso = new Date(started).toISOString();
  // Wide enough that a manually extended trial still gets its ending notice.
  const since = new Date(started - 40 * 86_400_000).toISOString();
  const summary = { checked: 0, sent: 0, skipped: 0, alreadySent: 0, failed: 0, outOfTime: false };
  const now = new Date(started);
  const finish = () => NextResponse.json({ ...summary, ok: !cronSummaryFailed(summary) }, { status: cronSummaryFailed(summary) ? 500 : 200 });

  let cursor: string | null = null;
  for (;;) {
    let query = admin
      .from('companies')
      .select(TRIAL_COMPANY_COLUMNS)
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
    const companies = (data ?? []) as unknown as TrialCompany[];

    // Only this batch's owners, so the list can't outgrow a single read. If it can't be
    // read at all, stop: emailing someone who unsubscribed breaks CASL.
    const optedOut = await optedOutOf(admin, [...new Set(companies.flatMap((c) => ownerEmail(c) ?? []))]);
    if (!optedOut) return jsonError(500, 'Could not read unsubscribes');

    for (const c of companies) {
      if (Date.now() - started > TIME_BUDGET_MS) {
        summary.outOfTime = true;
        console.warn('Trial email job ran out of time; remaining companies wait for the next run');
        return finish();
      }
      summary.checked++;
      const outcome = await sendDueTrialEmail(admin, mailer, c, optedOut, now);
      if (outcome !== 'none') summary[outcome]++;
    }

    if (companies.length < BATCH_SIZE) break;
    cursor = companies[companies.length - 1].id;
  }

  return finish();
}

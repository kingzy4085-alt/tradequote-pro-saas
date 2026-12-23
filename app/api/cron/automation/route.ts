import { NextResponse } from 'next/server';
import { emailSettings, runAutomationJob, sendImmediateAlerts, sendWith } from '@/lib/automation';
import { cronSummaryFailed, requireCron } from '@/lib/cron';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Status flips and alerts for every active company, then any safety email still waiting.
 * The daily job runs this inline; n8n or an operator may also call it directly. Safe to
 * repeat the same day: finished companies are skipped and safety emails are claimed.
 * Answers 500 when anything failed, ran out of time, or email is not configured, so a
 * scheduler never records a partial run as clean. The body always carries the counts.
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const admin = createSupabaseAdminClient();

  let summary = null;
  let automationError = false;
  try {
    summary = await runAutomationJob(admin);
  } catch (err) {
    // Still sweep safety emails below: one job failing must not strand the other.
    automationError = true;
    console.error('Automation job failed', err);
  }

  let immediate = null;
  let immediateError = false;
  const settings = emailSettings();
  if (settings) {
    try {
      immediate = await sendImmediateAlerts(admin, settings, sendWith(settings));
    } catch (err) {
      immediateError = true;
      console.error('Safety alert sweep failed', err);
    }
  }
  const failed = automationError || immediateError || !settings || cronSummaryFailed(summary) || cronSummaryFailed(immediate);
  return NextResponse.json(
    { ...(summary ?? {}), immediate, emailConfigured: !!settings },
    { status: failed ? 500 : 200 }
  );
}

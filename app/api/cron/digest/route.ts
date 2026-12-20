import { NextResponse } from 'next/server';
import { checkAutomationHealth, emailSettings, runDigestJob, sendImmediateAlerts, sendWith } from '@/lib/automation';
import { cronSummaryFailed, requireCron } from '@/lib/cron';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Each foreman and up gets the alerts that changed for them. The daily job calls this;
 * n8n or an operator may also call it directly. Claimed per person per company-local
 * day, so a repeat sends nothing twice. Also checks the automation is healthy.
 * Answers 500 when the digest or the safety sweep partially failed; the counts are
 * always in the body. With email not configured it answers 200 with notConfigured
 * (the daily orchestrator treats that as a failure; a direct caller may not).
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const admin = createSupabaseAdminClient();
  const settings = emailSettings();
  if (!settings) {
    let healthy: boolean | null = null;
    try {
      healthy = (await checkAutomationHealth(admin, null, null)).healthy;
    } catch (err) {
      console.error('Automation health check failed', err);
    }
    return NextResponse.json({ sent: 0, notConfigured: true, healthy });
  }
  const send = sendWith(settings);

  let immediate = null;
  let immediateError = false;
  try {
    immediate = await sendImmediateAlerts(admin, settings, send);
  } catch (err) {
    immediateError = true;
    console.error('Safety alert sweep failed', err);
  }

  let summary = null;
  let digestError = false;
  try {
    summary = await runDigestJob(admin, settings, send);
  } catch (err) {
    digestError = true;
    console.error('Digest job failed', err);
  }

  // A health-check failure must not mask the digest counts above.
  let healthy: boolean | null = null;
  let healthError = false;
  try {
    healthy = (await checkAutomationHealth(admin, settings, send)).healthy;
  } catch (err) {
    healthError = true;
    console.error('Automation health check failed', err);
  }

  const failed = immediateError || digestError || healthError || cronSummaryFailed(summary) || cronSummaryFailed(immediate);
  return NextResponse.json(
    { ...(summary ?? {}), immediate, healthy, ok: !failed },
    { status: failed ? 500 : 200 }
  );
}

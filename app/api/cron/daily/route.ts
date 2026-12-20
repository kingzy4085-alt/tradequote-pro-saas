import { NextResponse } from 'next/server';
import { emailSettings, runAutomationJob, sendImmediateAlerts, sendWith } from '@/lib/automation';
import { requireCron } from '@/lib/cron';
import { env } from '@/lib/env';
import { runOutreachBatch } from '@/lib/outreach';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const INTERNAL_PATHS = ['/api/cron/trial-emails', '/api/cron/digest', '/api/cron/status', '/api/cron/job-costs', '/api/cron/events'];

/** A preview unless OUTREACH_DRY_RUN says plainly to send. The batch then checks its own two switches as well. */
const outreachDryRun = () => (process.env.OUTREACH_DRY_RUN || '').trim().toLowerCase() !== 'false';

/** The one daily job in vercel.json. `?dryRun=1` only previews the outreach batch: no emails, no writes, no other jobs. */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;

  const admin = createSupabaseAdminClient();
  // Any dryRun value but 0 or false previews, so a caller writing dryRun=true can't start the real job
  const preview = new URL(request.url).searchParams.get('dryRun');
  if (preview !== null && !['0', 'false'].includes(preview.trim().toLowerCase())) {
    return NextResponse.json({ ok: true, outreach: await runOutreachBatch(admin, { dryRun: true }) });
  }

  const failed: string[] = [];

  // 1. Core automation and safety alerts. One job failing must not stop the rest.
  let automation = null;
  let immediate = null;
  try {
    automation = await runAutomationJob(admin);
  } catch (err) {
    console.error('Daily automation failed', err);
    failed.push('automation');
  }
  const settings = emailSettings();
  if (settings) {
    try {
      immediate = await sendImmediateAlerts(admin, settings, sendWith(settings));
    } catch (err) {
      console.error('Safety alert sweep failed', err);
      failed.push('immediate');
    }
  }

  // 2. The other cron routes, called on the public address because deployment URLs can sit behind Vercel's login
  const internalResults: Record<string, number> = {};
  for (const path of INTERNAL_PATHS) {
    try {
      const res = await fetch(`${env.siteUrl()}${path}`, {
        headers: { authorization: request.headers.get('authorization') || '' },
        signal: AbortSignal.timeout(30_000),
      });
      internalResults[path] = res.status;
    } catch {
      internalResults[path] = 504;
    }
    if (internalResults[path] >= 300) {
      console.error(`Daily cron: ${path} returned ${internalResults[path]}`);
      if (path === '/api/cron/job-costs' || path === '/api/cron/trial-emails') {
        failed.push(path);
      }
    }
  }

  // 3. Cold outreach: a preview unless OUTREACH_DRY_RUN, OUTREACH_ENABLED and outreach_settings all allow sending
  let outreach = null;
  try {
    outreach = await runOutreachBatch(admin, { dryRun: outreachDryRun() });
    if (outreach.reason) console.warn(`Outreach: ${outreach.reason}`);
  } catch (err) {
    console.error('Outreach batch failed', err);
    failed.push('outreach');
  }

  return NextResponse.json({ ok: failed.length === 0, failed, automation, immediate, internalResults, outreach }, { status: failed.length ? 500 : 200 });
}

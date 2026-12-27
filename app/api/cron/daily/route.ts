import { NextResponse } from 'next/server';
import { emailSettings, runAutomationJob, sendImmediateAlerts, sendWith } from '@/lib/automation';
import { cronSummaryFailed, internalCronFailed, requireCron } from '@/lib/cron';
import { env } from '@/lib/env';
import { runOutreachBatch } from '@/lib/outreach';
import { previousReginaDate, sendOutreachReport } from '@/lib/outreach-report';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Status runs last, so its health check sees the automation and digest runs above it.
const INTERNAL_PATHS = ['/api/cron/trial-emails', '/api/cron/digest', '/api/cron/job-costs', '/api/cron/events', '/api/cron/status'];
// Each internal job's own time budget is longer than the old flat 30s fetch timeout
// (trial-emails alone allows itself 50s), which made the daily job report a failure
// for work that then completed. Timeouts now cover the job's budget, inside one
// overall deadline so the function answers before the platform kills it.
const INTERNAL_TIMEOUT_MS: Record<string, number> = {
  '/api/cron/trial-emails': 55_000,
  '/api/cron/digest': 60_000,
  '/api/cron/job-costs': 60_000,
  '/api/cron/events': 30_000,
  '/api/cron/status': 15_000,
};
const DEADLINE_MS = 270_000;
const AUTOMATION_BUDGET_MS = 150_000;

/** A preview unless OUTREACH_DRY_RUN says plainly to send. The batch then checks its own two switches as well. */
const outreachDryRun = () => (process.env.OUTREACH_DRY_RUN || '').trim().toLowerCase() !== 'false';

/**
 * The one daily job in vercel.json (15:00 UTC). `?dryRun=1` only previews the outreach
 * batch: no emails, no writes, no other jobs. A real run does the automation inline,
 * calls the other cron routes on the public address, then the outreach batch. Every
 * part is judged on its body as well as its status: a 200 with failed counts, a job
 * that ran out of time, or email that was never configured makes the whole run answer
 * 500 with the failed parts named. One part failing never stops the rest, except that
 * a part is skipped (and named as failed) when the deadline leaves no time to start it.
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;

  const admin = createSupabaseAdminClient();
  // Any dryRun value but 0 or false previews, so a caller writing dryRun=true can't start the real job
  const preview = new URL(request.url).searchParams.get('dryRun');
  if (preview !== null && !['0', 'false'].includes(preview.trim().toLowerCase())) {
    return NextResponse.json({ ok: true, outreach: await runOutreachBatch(admin, { dryRun: true }) });
  }

  const started = Date.now();
  const remainingMs = () => DEADLINE_MS - (Date.now() - started);
  const failed: string[] = [];

  // 1. Core automation and safety alerts. One job failing must not stop the rest.
  let automation = null;
  try {
    automation = await runAutomationJob(admin, { timeBudgetMs: AUTOMATION_BUDGET_MS });
    if (cronSummaryFailed(automation)) failed.push('automation');
  } catch (err) {
    console.error('Daily automation failed', err);
    failed.push('automation');
  }
  let immediate = null;
  const settings = emailSettings();
  if (settings) {
    try {
      immediate = await sendImmediateAlerts(admin, settings, sendWith(settings));
      if (cronSummaryFailed(immediate)) failed.push('immediate');
    } catch (err) {
      console.error('Safety alert sweep failed', err);
      failed.push('immediate');
    }
  } else {
    // Safety emails are waiting and cannot go out. That is a failed run, not a skip.
    failed.push('immediate-not-configured');
  }

  // 2. The other cron routes, called on the public address because deployment URLs can sit behind Vercel's login.
  // Their bodies are counts and health problems only, never addresses, so they are safe to echo.
  const internalResults: Record<string, number> = {};
  const internalSummaries: Record<string, unknown> = {};
  for (const path of INTERNAL_PATHS) {
    const timeout = Math.min(INTERNAL_TIMEOUT_MS[path] ?? 30_000, remainingMs());
    if (timeout < 5_000) {
      internalResults[path] = 0;
      internalSummaries[path] = { skipped: 'out-of-time' };
      console.error(`Daily cron: no time left to start ${path}`);
      failed.push(path);
      continue;
    }
    let body: unknown = null;
    try {
      const res = await fetch(`${env.siteUrl()}${path}`, {
        headers: { authorization: request.headers.get('authorization') || '' },
        signal: AbortSignal.timeout(timeout),
      });
      internalResults[path] = res.status;
      body = await res.json().catch(() => null);
    } catch {
      internalResults[path] = 504;
    }
    internalSummaries[path] = body;
    if (internalCronFailed(internalResults[path], body)) {
      console.error(`Daily cron: ${path} returned ${internalResults[path]}${internalResults[path] < 300 ? ' with failures in its summary' : ''}`);
      failed.push(path);
    }
  }

  // 3. Cold outreach: a preview unless OUTREACH_DRY_RUN, OUTREACH_ENABLED and outreach_settings all allow sending.
  // Never start it with no time to finish: being killed mid-batch is worse than a named skip.
  let outreach = null;
  if (remainingMs() < 15_000) {
    console.error('Daily cron: no time left to start the outreach batch');
    failed.push('outreach-out-of-time');
  } else {
    try {
      outreach = await runOutreachBatch(admin, { dryRun: outreachDryRun() });
      if (outreach.reason) console.warn(`Outreach: ${outreach.reason}`);
    } catch (err) {
      console.error('Outreach batch failed', err);
      failed.push('outreach');
    }
  }

  // 4. Yesterday's outreach report (America/Regina day) to the operator, once per date. Counts only; never emails a lead.
  let outreachReport = null;
  if (remainingMs() < 20_000) {
    console.error('Daily cron: no time left for the outreach report');
    failed.push('outreach-report-out-of-time');
  } else {
    try {
      outreachReport = await sendOutreachReport(admin, { date: previousReginaDate(), apiKey: (process.env.BREVO_API_KEY || '').trim() || null });
      if (outreachReport.skipped) console.warn(`Outreach report not emailed: ${outreachReport.skipped}`);
    } catch (err) {
      console.error('Outreach report failed', err instanceof Error ? err.message : 'unknown error');
      failed.push('outreach-report');
    }
  }

  return NextResponse.json(
    { ok: failed.length === 0, failed, automation, immediate, internalResults, internalSummaries, outreach, outreachReport },
    { status: failed.length ? 500 : 200 }
  );
}

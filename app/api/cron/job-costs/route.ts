import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { cronSummaryFailed, requireCron } from '@/lib/cron';
import { reconcileAllJobCosts } from '@/lib/job-cost';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Recomputes every job from scratch, as a safety net behind the triggers. The daily job
 * calls this; it may also be called directly. A second run changes nothing. Answers 500
 * when any company failed or the run ran out of time, with the counts in the body.
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  try {
    const summary = await reconcileAllJobCosts(createSupabaseAdminClient());
    const failed = cronSummaryFailed(summary);
    return NextResponse.json({ ...summary, ok: !failed }, { status: failed ? 500 : 200 });
  } catch (err) {
    console.error('Job cost reconcile failed', err);
    return jsonError(500, 'Job cost reconcile failed');
  }
}

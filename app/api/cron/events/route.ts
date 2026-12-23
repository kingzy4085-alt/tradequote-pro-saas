import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { cronSummaryFailed, requireCron } from '@/lib/cron';
import { EventsNotReady, deliverEvents, sweepEvents } from '@/lib/growth-events';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Records what has happened and sends it to n8n. The daily job calls it. n8n may call it more often. Safe to repeat. */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const admin = createSupabaseAdminClient();
  try {
    const swept = await sweepEvents(admin);
    const delivered = await deliverEvents(admin);
    // Undelivered events stay queued for the next run, but the run is not a clean
    // success: answer 500 with the counts so the scheduler can see it.
    const failed = cronSummaryFailed(delivered);
    return NextResponse.json({ ready: true, ...swept, ...delivered, ok: !failed }, { status: failed ? 500 : 200 });
  } catch (err) {
    // Before its database file is applied there is nothing to do, and that is not a failure
    if (err instanceof EventsNotReady) return NextResponse.json({ ready: false, reason: err.message });
    console.error('Event sweep failed', err);
    return jsonError(500, 'Event sweep failed');
  }
}

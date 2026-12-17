import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { requireCron } from '@/lib/cron';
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
    return NextResponse.json({ ready: true, ...swept, ...(await deliverEvents(admin)) });
  } catch (err) {
    // Before its database file is applied there is nothing to do, and that is not a failure
    if (err instanceof EventsNotReady) return NextResponse.json({ ready: false, reason: err.message });
    console.error('Event sweep failed', err);
    return jsonError(500, 'Event sweep failed');
  }
}

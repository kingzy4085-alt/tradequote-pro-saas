import { NextResponse } from 'next/server';
import { checkAutomationHealth, emailSettings, sendWith } from '@/lib/automation';
import { requireCron } from '@/lib/cron';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Whether the automation is running. 503 when it is not, so an uptime monitor can watch
 * this too. Note it is not a pure read: when something is wrong it emails the operator
 * at most once a day. A failure inside the check itself is also 503, never a bare 500.
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  try {
    const settings = emailSettings();
    const health = await checkAutomationHealth(createSupabaseAdminClient(), settings, settings && sendWith(settings));
    return NextResponse.json(health, { status: health.healthy ? 200 : 503 });
  } catch (err) {
    console.error('Automation health check failed', err);
    return NextResponse.json(
      { healthy: false, lastSuccessAt: null, lastDigestAt: null, problems: ['The automation health check itself failed. See the server logs.'], operatorEmailed: false },
      { status: 503 }
    );
  }
}

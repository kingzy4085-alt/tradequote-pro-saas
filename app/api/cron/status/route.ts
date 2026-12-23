import { NextResponse } from 'next/server';
import { checkAutomationHealth, emailSettings, sendWith } from '@/lib/automation';
import { isDryRun, requireCron } from '@/lib/cron';
import { env } from '@/lib/env';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Status is NOT a pure read on its live surface: when the automation is
// unhealthy it emails the operator (at most once per UTC date; see
// docs/digest-status.md for the dedupe race and timezone honesty) and records
// that alert. An uptime monitor or n8n check that only wants to look must use
// a preview: GET ?dryRun=1, or POST (which defaults to a preview and sends
// only when dryRun is exactly false everywhere it appears). A preview passes
// no send function to the health check, so it emails nobody and writes no
// operator-alert row. Bare GET stays live for the daily job and now labels
// itself dryRun:false.

const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** The operator address the health email may go to: configured only, never hardcoded here. */
function operatorGate(): { configured: boolean; source: 'OPERATOR_EMAIL' | 'EMAIL_REPLY_TO' | 'none' } {
  const source = process.env.OPERATOR_EMAIL ? 'OPERATOR_EMAIL' : process.env.EMAIL_REPLY_TO ? 'EMAIL_REPLY_TO' : 'none';
  const address = env.operatorEmail()?.trim();
  return { configured: !!address && PLAIN_ADDRESS.test(address), source };
}

function reginaNow(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Regina',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(now);
}

async function run(request: Request, dryRun: boolean) {
  const denied = requireCron(request);
  if (denied) return denied;
  const settings = emailSettings();
  const operator = operatorGate();
  // Preview: no transport at all. Live: a transport only when a configured,
  // well-formed operator address exists; otherwise report without sending.
  const send = !dryRun && settings && operator.configured ? sendWith(settings) : null;
  let health: Awaited<ReturnType<typeof checkAutomationHealth>>;
  try {
    health = await checkAutomationHealth(createSupabaseAdminClient(), settings, send);
  } catch (err) {
    // A failure inside the check itself is also 503, never a bare 500.
    console.error('Automation health check failed', err);
    return NextResponse.json(
      { healthy: false, lastSuccessAt: null, lastDigestAt: null, problems: ['The automation health check itself failed. See the server logs.'], operatorEmailed: false, dryRun },
      { status: 503 }
    );
  }
  return NextResponse.json(
    {
      ...health,
      dryRun,
      emailConfigured: !!settings,
      operatorConfigured: operator.configured,
      operatorSource: operator.source,
      // In a preview this says whether a live call would try the operator
      // email (the once-per-UTC-date dedupe inside the check may still skip it).
      wouldEmailOperator: dryRun && !health.healthy && !!settings && operator.configured,
      operatorAlertDedupe: 'once-per-utc-date',
      schedule: {
        dailyCronUtc: '0 15 * * *',
        dailyCronRegina: '09:00 America/Regina (CST year-round, no DST)',
        reginaNow: reginaNow(),
      },
    },
    { status: health.healthy ? 200 : 503 }
  );
}

/** Legacy live surface (daily job, uptime monitors). Add ?dryRun=1 to only look. */
export async function GET(request: Request) {
  const preview = new URL(request.url).searchParams.get('dryRun');
  const dryRun = preview !== null && !['0', 'false'].includes(preview.trim().toLowerCase());
  return run(request, dryRun);
}

/** New-trigger surface: a preview unless dryRun is exactly false everywhere it appears. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { dryRun?: unknown } | null;
  return run(request, isDryRun(request, body?.dryRun));
}

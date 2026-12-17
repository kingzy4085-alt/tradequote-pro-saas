import { NextResponse } from 'next/server';
import { readJson } from '@/lib/api';
import { senderVerified } from '@/lib/brevo-sender';
import { isDryRun, requireCron } from '@/lib/cron';
import { runOutreachBatch } from '@/lib/outreach';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * The outreach batch alone, for n8n: `{ dryRun }`. It is a dry run unless dryRun is exactly false, and a real run
 * still needs sending_enabled in outreach_settings. It shares the daily job's cap and lead claiming.
 * A dry run asked with `checkSender` also says whether Brevo has the sending address verified. That only reads.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const body = (await readJson(request).catch(() => null)) as { dryRun?: unknown; checkSender?: unknown } | null;
  try {
    const dryRun = isDryRun(request, body?.dryRun);
    const outreach = await runOutreachBatch(createSupabaseAdminClient(), { dryRun });
    return NextResponse.json({ ok: true, outreach, ...(dryRun && body?.checkSender === true ? { senderVerified: await senderVerified() } : {}) });
  } catch (err) {
    console.error('Outreach batch failed', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { readJson } from '@/lib/api';
import { isDryRun, requireCron } from '@/lib/cron';
import { runOutreachBatch } from '@/lib/outreach';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * The outreach batch alone, for n8n: `{ dryRun }`. It is a dry run unless dryRun is exactly false, and a real run
 * still needs sending_enabled in outreach_settings. It shares the daily job's cap and lead claiming.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const body = (await readJson(request).catch(() => null)) as { dryRun?: unknown } | null;
  try {
    const outreach = await runOutreachBatch(createSupabaseAdminClient(), { dryRun: isDryRun(request, body?.dryRun) });
    return NextResponse.json({ ok: true, outreach });
  } catch (err) {
    console.error('Outreach batch failed', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

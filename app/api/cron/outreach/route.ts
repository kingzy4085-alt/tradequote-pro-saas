import { NextResponse } from 'next/server';
import { readJson } from '@/lib/api';
import { senderVerified } from '@/lib/brevo-sender';
import { isDryRun, requireCron } from '@/lib/cron';
import { outreachScoreboard, runOutreachBatch, runSeedTest } from '@/lib/outreach';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * The outreach batch alone, for n8n: `{ dryRun }`. It is a dry run unless dryRun is exactly false, and a real run
 * still needs sending_enabled in outreach_settings. It shares the daily job's cap and lead claiming.
 * With `seed: true` it emails our own two inboxes instead and never touches the lead queue.
 * A dry run asked with `checkSender` also says whether Brevo has the sending address verified. That only reads.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const body = (await readJson(request).catch(() => null)) as { dryRun?: unknown; checkSender?: unknown; seed?: unknown; scoreboard?: unknown } | null;
  try {
    if (body?.scoreboard === true) {
      // Read-only counts for n8n/Kyle. Never sends, never returns an address.
      return NextResponse.json({ ok: true, scoreboard: await outreachScoreboard(createSupabaseAdminClient()) });
    }
    const dryRun = isDryRun(request, body?.dryRun);
    if (body?.seed !== undefined) {
      if (body.seed !== true) return NextResponse.json({ ok: false, error: 'seed must be true' }, { status: 400 });
      return NextResponse.json({ ok: true, seed: await runSeedTest(createSupabaseAdminClient(), { dryRun }), ...(dryRun && body?.checkSender === true ? { senderVerified: await senderVerified() } : {}) });
    }
    const outreach = await runOutreachBatch(createSupabaseAdminClient(), { dryRun });
    return NextResponse.json({ ok: true, outreach, ...(dryRun && body?.checkSender === true ? { senderVerified: await senderVerified() } : {}) });
  } catch (err) {
    console.error('Outreach batch failed', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

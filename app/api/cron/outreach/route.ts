import { NextResponse } from 'next/server';
import { readJson } from '@/lib/api';
import { senderVerified } from '@/lib/brevo-sender';
import { isDryRun, requireCron } from '@/lib/cron';
import { outreachScoreboard, runOutreachBatch, runSeedTest } from '@/lib/outreach';
import { REPLY_CLASSES, markReply } from '@/lib/outreach-reply';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * The outreach batch alone, for n8n: `{ dryRun }`. It is a dry run unless dryRun is exactly false, and a real run
 * still needs sending_enabled in outreach_settings. It shares the daily job's cap and lead claiming.
 * With `seed: true` it emails our own two inboxes instead and never touches the lead queue.
 * A dry run asked with `checkSender` also says whether Brevo has the sending address verified. That only reads.
 * With `reply: { email, classification, note? }` it records a manually classified reply instead (see
 * lib/outreach-reply.ts): that never sends, ends the lead's sequence, and suppresses negative classes. Like
 * sending, it is a preview unless dryRun is exactly false.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const body = (await readJson(request).catch(() => null)) as { dryRun?: unknown; checkSender?: unknown; seed?: unknown; scoreboard?: unknown; reply?: unknown } | null;
  try {
    if (body?.scoreboard === true) {
      // Read-only counts for n8n/Kyle. Never sends, never returns an address.
      return NextResponse.json({ ok: true, scoreboard: await outreachScoreboard(createSupabaseAdminClient()) });
    }
    const dryRun = isDryRun(request, body?.dryRun);
    if (body?.reply !== undefined) {
      const reply = body.reply as { email?: unknown; classification?: unknown; note?: unknown } | null;
      if (!reply || typeof reply !== 'object') return NextResponse.json({ ok: false, error: `reply must be { email, classification } with classification one of ${REPLY_CLASSES.join(', ')}` }, { status: 400 });
      if (dryRun) return NextResponse.json({ ok: true, reply: { dryRun: true, wouldMark: { email: reply.email ?? null, classification: reply.classification ?? null } } });
      const marked = await markReply(createSupabaseAdminClient(), reply);
      return NextResponse.json({ ok: marked.ok, reply: marked }, { status: marked.ok ? 200 : 400 });
    }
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

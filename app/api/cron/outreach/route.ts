import { NextResponse } from 'next/server';
import { readJson } from '@/lib/api';
import { isDryRun, requireCron } from '@/lib/cron';
import { outreachDryRun, outreachScoreboard, runDueSeedTests, runOutreachBatch, runSeedTest } from '@/lib/outreach';
import { REPLY_CLASSES, markReply } from '@/lib/outreach-reply';
import { outreachDailyReport, sendOutreachReport } from '@/lib/outreach-report';
import { senderChecks } from '@/lib/outreach-senders';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * One hourly outreach batch, for the Vercel schedules in vercel.json. Vercel calls with GET and the cron secret, and
 * the free plan runs each schedule once a day, so there is one per hour. It sends under the same switches as the daily
 * job (OUTREACH_DRY_RUN, OUTREACH_ENABLED, sending_enabled) and the same caps and lead claiming, so a repeated or
 * late call is safe. A live hour also sends any seed test that is due, to our own inboxes only. `?dryRun=1` (any
 * value but 0 or false) always previews; no query value can force a send.
 */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const preview = new URL(request.url).searchParams.get('dryRun');
  const dryRun = outreachDryRun() || (preview !== null && !['0', 'false'].includes(preview.trim().toLowerCase()));
  try {
    const admin = createSupabaseAdminClient();
    // First, because a batch refuses to run on an old seed test. A failure here must not cost the hour's emails.
    const seedTests = dryRun
      ? []
      : await runDueSeedTests(admin).catch((err) => {
          console.error('Seed test failed', err);
          return [];
        });
    if (seedTests.length) console.info(`Outreach seed test: ${seedTests.map((t) => `${t.domain} sent ${t.sent}${t.reason ? `, ${t.reason}` : ''}`).join('; ')}`);
    const outreach = await runOutreachBatch(admin, { dryRun });
    // One sender can stop while another goes on, which would otherwise read as a slow hour
    const held = (outreach.senders ?? []).filter((s) => ['paused', 'unverified', 'untested'].includes(s.state)).map((s) => `${s.domain} ${s.state} (${s.reason})`).filter((h) => !outreach.reason?.includes(h));
    // Counts and reasons only, never an address, so a stopped hour can be read in the Vercel logs
    console.info(`Outreach hourly: ${dryRun ? 'preview' : 'live'}, sent ${outreach.sent}${[outreach.reason, ...held].filter(Boolean).map((why) => `, ${why}`).join('')}`);
    return NextResponse.json({ ok: true, outreach, ...(seedTests.length ? { seedTests } : {}) });
  } catch (err) {
    console.error('Outreach batch failed', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

/**
 * The outreach batch alone, for n8n: `{ dryRun }`. It is a dry run unless dryRun is exactly false, and a real run
 * still needs sending_enabled in outreach_settings. It shares the daily job's cap and lead claiming.
 * With `seed: true` it emails our own two inboxes instead and never touches the lead queue.
 * `from` tests another sender listed in lib/sending-domains.json, before it is switched on.
 * A dry run asked with `checkSender` also says whether Brevo has each sending address verified. That only reads.
 * With `reply: { email, classification, note? }` it records a manually classified reply instead (see
 * lib/outreach-reply.ts): that never sends, ends the lead's sequence, and suppresses negative classes. Like
 * sending, it is a preview unless dryRun is exactly false.
 * With `report: true` (and optionally `date: 'YYYY-MM-DD'`, an America/Regina day) it returns the daily delivery
 * report (lib/outreach-report.ts): counts only, never an address. It reads Brevo's event log and never sends
 * outreach. Adding `email: true` with dryRun exactly false also emails it to the operator, once per date.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const body = (await readJson(request).catch(() => null)) as { dryRun?: unknown; checkSender?: unknown; seed?: unknown; from?: unknown; scoreboard?: unknown; reply?: unknown; report?: unknown; date?: unknown; email?: unknown } | null;
  try {
    if (body?.scoreboard === true) {
      // Read-only counts for n8n/Kyle. Never sends, never returns an address.
      return NextResponse.json({ ok: true, scoreboard: await outreachScoreboard(createSupabaseAdminClient()) });
    }
    const dryRun = isDryRun(request, body?.dryRun);
    if (body?.report === true) {
      const admin = createSupabaseAdminClient();
      const date = typeof body.date === 'string' ? body.date : undefined;
      const apiKey = (process.env.BREVO_API_KEY || '').trim() || null;
      if (body.email === true && !dryRun) return NextResponse.json({ ok: true, delivery: await sendOutreachReport(admin, { date, apiKey }) });
      return NextResponse.json({ ok: true, report: await outreachDailyReport(admin, { date, apiKey }) });
    }
    if (body?.reply !== undefined) {
      const reply = body.reply as { email?: unknown; classification?: unknown; note?: unknown } | null;
      if (!reply || typeof reply !== 'object') return NextResponse.json({ ok: false, error: `reply must be { email, classification } with classification one of ${REPLY_CLASSES.join(', ')}` }, { status: 400 });
      if (dryRun) return NextResponse.json({ ok: true, reply: { dryRun: true, wouldMark: { email: reply.email ?? null, classification: reply.classification ?? null } } });
      const marked = await markReply(createSupabaseAdminClient(), reply);
      return NextResponse.json({ ok: marked.ok, reply: marked }, { status: marked.ok ? 200 : 400 });
    }
    if (body?.seed !== undefined) {
      if (body.seed !== true) return NextResponse.json({ ok: false, error: 'seed must be true' }, { status: 400 });
      return NextResponse.json({ ok: true, seed: await runSeedTest(createSupabaseAdminClient(), { dryRun, from: body.from }), ...(dryRun && body?.checkSender === true ? await senderChecks() : {}) });
    }
    const outreach = await runOutreachBatch(createSupabaseAdminClient(), { dryRun });
    return NextResponse.json({ ok: true, outreach, ...(dryRun && body?.checkSender === true ? await senderChecks() : {}) });
  } catch (err) {
    console.error('Outreach batch failed', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

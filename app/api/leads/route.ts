import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/lib/api';
import { notifyOperatorOfLead } from '@/lib/lead-notify';
import { LeadSchema } from '@/lib/leads';
import { checkRateLimit, clientIp, hashForLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const HOUR = 3_600;

async function triggerN8nLeadEvent(lead: Record<string, unknown>, source: string) {
  const webhookUrl = process.env.N8N_LEAD_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const secret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (secret) headers['X-ScopeIron-Webhook-Secret'] = secret;

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      cache: 'no-store',
      headers,
      body: JSON.stringify({
        event: 'lead.captured',
        source,
        captured_at: new Date().toISOString(),
        lead,
      }),
      signal: AbortSignal.timeout(4_000),
    });
  } catch (err) {
    console.warn('n8n lead webhook skipped/failed', err);
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 5_000);
  } catch {
    return jsonError(400, 'Invalid request');
  }
  const parsed = LeadSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  const { website, ...lead } = parsed.data;
  if (website) return NextResponse.json({ ok: true });

  const admin = createSupabaseAdminClient();
  const allowed =
    (await checkRateLimit(admin, `leads:ip:${hashForLimit(clientIp(request))}`, 5, HOUR)) &&
    (await checkRateLimit(admin, `leads:email:${hashForLimit(lead.email.toLowerCase())}`, 3, 24 * HOUR));
  if (!allowed) return jsonError(429, 'Too many signups from here. Try again in an hour.');

  const { error } = await admin.from('leads').insert(lead);
  if (error) {
    console.error('Could not save lead', error);
    return jsonError(500, 'Could not save your signup. Try again.');
  }
  await notifyOperatorOfLead(lead);
  await triggerN8nLeadEvent(lead as Record<string, unknown>, 'scopeiron.ca/api/leads');
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/lib/api';
import { requireCron } from '@/lib/cron';
import { blockInBrevo, pullFromBrevo, suppress, type SuppressReason } from '@/lib/suppressions';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const Body = z.union([
  z.object({ sync: z.literal(true) }).strict(),
  z.object({ email: z.string().trim().toLowerCase().email().max(320), reason: z.enum(['unsubscribe', 'bounce', 'complaint', 'not_interested']) }).strict(),
]);

/**
 * For n8n. `{ email, reason }` stops all outreach to one person, such as someone who replied "not interested".
 * `{ sync: true }` copies Brevo's bounces, complaints and opt-outs into our list. Neither sends an email.
 */
export async function POST(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const parsed = Body.safeParse(await readJson(request, 2_000).catch(() => null));
  if (!parsed.success) return jsonError(400, 'Send { email, reason } or { sync: true }');
  const admin = createSupabaseAdminClient();

  if ('sync' in parsed.data) {
    const apiKey = (process.env.BREVO_API_KEY || '').trim();
    if (!apiKey) return jsonError(500, 'BREVO_API_KEY is not set');
    try {
      const { ok, refused } = await pullFromBrevo(admin, apiKey);
      return ok ? NextResponse.json({ ok: true, refused: refused.size }) : jsonError(500, 'Could not save the suppression list');
    } catch (err) {
      console.error('Brevo suppressions could not be read', err);
      return jsonError(502, "Brevo's lists could not be read");
    }
  }

  const { email, reason } = parsed.data as { email: string; reason: SuppressReason };
  if (!(await suppress(admin, [email], reason, 'n8n'))) return jsonError(500, 'Could not save the suppression list');
  return NextResponse.json({ ok: true, brevo: await blockInBrevo(email) });
}

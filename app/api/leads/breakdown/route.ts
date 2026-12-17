// "Email me this breakdown" on the public calculators. Sends the one message asked for, and records whether
// the person also agreed to hear from us. Someone who didn't tick the box is never passed to marketing.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/lib/api';
import { AttributionSchema } from '@/lib/attribution';
import { BreakdownSchema, breakdownEmail, buildBreakdown } from '@/lib/breakdown';
import { MARKETING_CONSENT_WORDING } from '@/lib/consent';
import { sendEmail, type EmailConfig } from '@/lib/email';
import { env } from '@/lib/env';
import { notifyN8nOfLead } from '@/lib/lead-notify';
import { isOptedOut } from '@/lib/outreach';
import { checkRateLimit, clientIp, hashForLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { unsubscribeUrl } from '@/lib/trial-emails';

export const dynamic = 'force-dynamic';

const HOUR = 3_600;
const Body = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(320),
  marketing: z.boolean().default(false),
  /** Honeypot: people never see it. */
  website: z.string().max(200).optional(),
  page: z.string().regex(/^\/[a-z0-9/-]*$/).max(200).optional(),
  breakdown: BreakdownSchema,
  attribution: AttributionSchema.optional(),
});

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await readJson(request, 8_000);
  } catch {
    return jsonError(400, 'Invalid request');
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return jsonError(400, parsed.error.issues.some((i) => i.path[0] === 'email') ? 'Enter a valid email address.' : 'Invalid request');
  const { email, marketing, website, page, breakdown, attribution } = parsed.data;
  if (website) return NextResponse.json({ ok: true });

  let config: EmailConfig, sender: { business: string; address: string }, unsubscribe: string;
  try {
    config = { apiKey: env.brevoApiKey(), from: env.emailFrom(), replyTo: env.emailReplyTo() };
    sender = { business: env.businessName(), address: env.businessAddress() };
    unsubscribe = unsubscribeUrl(env.siteUrl(), email, env.unsubscribeSecret());
  } catch (err) {
    console.error('Breakdown email is not configured', err instanceof Error ? err.message : err);
    return jsonError(503, 'Email is not available right now. You can still copy the link to this quote.');
  }

  const admin = createSupabaseAdminClient();
  const allowed =
    (await checkRateLimit(admin, `breakdown:ip:${hashForLimit(clientIp(request))}`, 10, HOUR)) &&
    (await checkRateLimit(admin, `breakdown:email:${hashForLimit(email)}`, 5, 24 * HOUR));
  if (!allowed) return jsonError(429, 'That is a lot of emails. Try again in an hour.');

  // Anyone can type any address here, so one that opted out, bounced or reported spam is never emailed
  const optedOut = await isOptedOut(admin, email);
  if (optedOut === null) return jsonError(503, 'Email is not available right now. You can still copy the link to this quote.');
  if (optedOut) return jsonError(409, 'We can’t email that address. You can still copy the link to this quote.');

  const result = buildBreakdown(breakdown);
  const at = new Date().toISOString();
  const record = {
    name: 'Not given',
    company: 'Not given',
    email,
    data: {
      source: 'calculator',
      tool: breakdown.kind === 'job' ? breakdown.quote.job : breakdown.kind,
      page,
      trade: result.trade,
      province: result.province ?? attribution?.province,
      attribution,
      consent: { marketing, at, purpose: marketing ? 'breakdown and marketing' : 'the requested breakdown only', wording: marketing ? MARKETING_CONSENT_WORDING : null },
    },
  };
  // Consent is worth nothing without a record of it, so save first and send second
  const { error } = await admin.from('leads').insert(record);
  if (error) {
    console.error('Could not save calculator lead', error);
    return jsonError(500, 'Could not send it. Try again.');
  }

  const sent = await sendEmail(config, { to: email, ...breakdownEmail(result, { site: env.siteUrl(), sender, unsubscribe }), unsubscribeUrl: unsubscribe });
  if (!sent.ok) {
    console.error('Breakdown email failed', sent.error);
    return jsonError(502, 'Could not send it. Check the address and try again.');
  }
  if (marketing) await notifyN8nOfLead(record, `calculator:${record.data.tool}`);
  return NextResponse.json({ ok: true });
}

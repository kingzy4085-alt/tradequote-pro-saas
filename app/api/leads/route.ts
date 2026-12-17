import { NextResponse } from 'next/server';
import { jsonError, readJson } from '@/lib/api';
import { MARKETING_CONSENT_WORDING } from '@/lib/consent';
import { notifyN8nOfLead, notifyOperatorOfLead } from '@/lib/lead-notify';
import { LeadSchema } from '@/lib/leads';
import { FOUNDING_OFFER } from '@/lib/plan';
import { checkRateLimit, clientIp, hashForLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const HOUR = 3_600;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 5_000);
  } catch {
    return jsonError(400, 'Invalid request');
  }
  const parsed = LeadSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  const { website, marketing, founding, attribution, ...lead } = parsed.data;
  if (website) return NextResponse.json({ ok: true });
  if (founding && !FOUNDING_OFFER.enabled) return jsonError(404, 'The founding group is not open.');

  const admin = createSupabaseAdminClient();
  const allowed =
    (await checkRateLimit(admin, `leads:ip:${hashForLimit(clientIp(request))}`, 5, HOUR)) &&
    (await checkRateLimit(admin, `leads:email:${hashForLimit(lead.email.toLowerCase())}`, 3, 24 * HOUR));
  if (!allowed) return jsonError(429, 'Too many signups from here. Try again in an hour.');

  const source = founding ? 'founding' : 'signup list';
  const record = {
    ...lead,
    data: {
      source,
      ...(founding ?? {}),
      attribution,
      consent: { marketing, at: new Date().toISOString(), purpose: marketing ? `${source} and marketing` : `${source} only`, wording: marketing ? MARKETING_CONSENT_WORDING : null },
    },
  };
  const { error } = await admin.from('leads').insert(record);
  if (error) {
    console.error('Could not save lead', error);
    return jsonError(500, 'Could not save your signup. Try again.');
  }
  await notifyOperatorOfLead(lead, founding ? `Someone applied to the founding group: ${founding.trade}, ${founding.province}.${founding.now ? ` They quote now with: ${founding.now}` : ''}` : undefined);
  // Follow-up is automated, so it only starts for someone who ticked the box
  if (marketing) await notifyN8nOfLead(record, 'scopeiron.ca/api/leads');
  return NextResponse.json({ ok: true });
}

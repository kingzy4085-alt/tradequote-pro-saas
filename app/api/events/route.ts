// Visits to the public pages and calculators, counted without names, addresses or cookies.
import { z } from 'zod';
import { readJson } from '@/lib/api';
import { AttributionSchema } from '@/lib/attribution';
import { BROWSER_EVENTS, EventsNotReady, recordEvents } from '@/lib/growth-events';
import { PROVINCES } from '@/lib/provinces';
import { checkRateLimit, clientIp, hashForLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const Body = z.object({
  type: z.enum(BROWSER_EVENTS),
  /** Random, made new for each browser tab. */
  visit: z.string().uuid(),
  tool: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
  trade: z.enum(['electrical', 'plumbing', 'hvac', 'carpentry']).optional().catch(undefined),
  province: z.string().refine((p) => PROVINCES.some((x) => x.code === p)).optional().catch(undefined),
  attribution: AttributionSchema.optional(),
});

/** Always answers 204: a visitor never sees whether counting worked. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  try {
    const parsed = Body.safeParse(await readJson(request, 3_000));
    if (!parsed.success) return done;
    const { type, visit, tool, trade, province, attribution: a = {} } = parsed.data;
    const admin = createSupabaseAdminClient();
    if (!(await checkRateLimit(admin, `events:ip:${hashForLimit(clientIp(request))}`, 120, 3_600))) return done;
    const landing = a.landing && /^\/[a-z0-9/-]*$/.test(a.landing) ? a.landing : undefined;
    await recordEvents(admin, [
      {
        key: `${type}:${visit}${tool ? `:${tool}` : ''}`,
        type,
        occurred_at: new Date().toISOString(),
        trade,
        province,
        campaign: a.utm_campaign,
        data: { tool, landing, utm_source: a.utm_source, utm_medium: a.utm_medium, referrer: a.referrer },
      },
    ]);
  } catch (err) {
    if (!(err instanceof EventsNotReady)) console.warn('A visit was not counted', err instanceof Error ? err.message : err);
  }
  return done;
}

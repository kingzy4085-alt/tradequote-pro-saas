// Visits to the public pages and calculators, counted without names, addresses or cookies.
// The server decides who counts (lib/funnel.ts classifyVisit): bots, automated browsers,
// Kyle's self-marked traffic, and Do Not Track / Global Privacy Control are all dropped
// here too, not just in the browser code, and campaign tags are scrubbed by the schema
// before anything is stored. See docs/funnel-scoreboard.md.
import { z } from 'zod';
import { readJson } from '@/lib/api';
import { AttributionSchema } from '@/lib/attribution';
import { browserEventKey, classifyVisit } from '@/lib/funnel';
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
  /** Kyle's own browser / a proof run marking itself. Counted as nothing. */
  self: z.boolean().optional(),
  attribution: AttributionSchema.optional(),
});

/** Always answers 204: a visitor never sees whether counting worked. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  try {
    const parsed = Body.safeParse(await readJson(request, 3_000));
    if (!parsed.success) return done;
    const { type, visit, tool, trade, province, self, attribution: a = {} } = parsed.data;
    const verdict = classifyVisit({
      userAgent: request.headers.get('user-agent'),
      dnt: request.headers.get('dnt'),
      secGpc: request.headers.get('sec-gpc'),
      self,
    });
    if (!verdict.count) return done;
    const admin = createSupabaseAdminClient();
    if (!(await checkRateLimit(admin, `events:ip:${hashForLimit(clientIp(request))}`, 120, 3_600))) return done;
    await recordEvents(admin, [
      {
        // Idempotent: the same tab reporting the same step again is the same row.
        key: browserEventKey(type, visit, tool),
        type,
        occurred_at: new Date().toISOString(),
        trade,
        province,
        // The scoreboard splits by first-tagged campaign; last touch rides in data so the
        // two can be compared without either overwriting the other.
        campaign: a.utm_campaign,
        data: {
          tool,
          landing: a.landing,
          referrer: a.referrer,
          utm_source: a.utm_source,
          utm_medium: a.utm_medium,
          utm_content: a.utm_content,
          first_tagged_at: a.first_tagged_at,
          last_utm_source: a.last_utm_source,
          last_utm_medium: a.last_utm_medium,
          last_utm_campaign: a.last_utm_campaign,
          last_utm_content: a.last_utm_content,
        },
      },
    ]);
  } catch (err) {
    if (!(err instanceof EventsNotReady)) console.warn('A visit was not counted', err instanceof Error ? err.message : err);
  }
  return done;
}

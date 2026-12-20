import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { getModule } from '@/lib/modules';
import { QuoteChoiceSchema } from '@/lib/quote-link';
import { SAMPLE_PREFIX } from '@/lib/first-win';
import { TRADES, isTrade, sampleChoice, starterEstimate } from '@/lib/starter-estimate';

export const dynamic = 'force-dynamic';

const Body = z.union([z.object({ quote: QuoteChoiceSchema }), z.object({ trade: z.enum(TRADES.map((t) => t.id) as [string, ...string[]]) })]);

/** Makes a draft estimate from a quote built on the public site, or from the sample job for a trade. */
export async function POST(request: Request) {
  const ctx = await requireApi({ minRank: getModule('estimates')!.write, write: true });
  if (ctx instanceof Response) return ctx;

  let parsed;
  try {
    parsed = Body.safeParse(await readJson(request, 5_000));
  } catch {
    return jsonError(400, 'Invalid request');
  }
  if (!parsed.success) return jsonError(400, 'Invalid request');
  const body = parsed.data;
  const sample = 'trade' in body;
  const starter = starterEstimate(sample && isTrade(body.trade) ? sampleChoice(body.trade, ctx.company.province) : (body as { quote: z.infer<typeof QuoteChoiceSchema> }).quote, sample);

  // A double submit or a retried onboarding must not stack up sample jobs: the sample is
  // one labelled estimate, returned again instead of recreated. A quote the visitor
  // built themselves is theirs, so that path always creates.
  if (sample) {
    const { data: existing } = await ctx.supabase
      .from('estimates')
      .select('id')
      .like('title', `${SAMPLE_PREFIX}%`)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (existing) return NextResponse.json({ data: { id: existing.id, existing: true } });
  }

  // Company and author come from database defaults tied to the session
  const { data, error } = await ctx.supabase.from('estimates').insert(starter.estimate).select('id').single();
  if (error) return dbError(error, 'starting the estimate');
  const { error: linesError } = await ctx.supabase.rpc('save_estimate_items', { p_estimate: data.id, p_items: starter.items });
  if (linesError) {
    // Never leave an empty estimate behind. The visitor's quote stays in their browser, so they can try again
    const { error: undoError } = await ctx.supabase.from('estimates').delete().eq('id', data.id);
    if (undoError) console.error('An empty starter estimate was left behind', undoError);
    return dbError(linesError, 'saving the estimate lines');
  }
  return NextResponse.json({ data: { id: data.id } }, { status: 201 });
}

import { NextResponse } from 'next/server';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { EstimateLinesSchema } from '@/lib/estimate-math';
import { fromCanonicalEstimateLines, toCanonicalEstimateLines, type StoredEstimateLine } from '@/lib/estimate-workflow';
import { getModule } from '@/lib/modules';
import { uuidSchema } from '@/lib/validation';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const estimates = getModule('estimates')!;
type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, props: Params) {
  const params = await props.params;
  if (!uuidSchema.safeParse(params.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: estimates.read });
  if (ctx instanceof Response) return ctx;
  const { data, error } = await ctx.supabase
    .from('estimate_lines')
    .select('position, item_type, description, unit, quantity, unit_cost, markup')
    .eq('estimate_id', params.id)
    .order('position');
  if (error) return dbError(error, 'loading estimate lines');
  const mapped = fromCanonicalEstimateLines((data ?? []) as StoredEstimateLine[]);
  return NextResponse.json({ data: mapped.items, labour_rate: mapped.labourRate, markup_percentage: mapped.markup });
}

const saveLinesSchema = z.object({
  items: EstimateLinesSchema.shape.items,
  labour_rate: z.coerce.number().finite().min(0).max(1_000_000).default(0),
  markup_percentage: z.coerce.number().finite().min(0).max(1000).default(0),
});

// Replaces the canonical estimate lines atomically under the caller's row security.
export async function PUT(request: Request, props: Params) {
  const params = await props.params;
  if (!uuidSchema.safeParse(params.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: estimates.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request, 1_000_000);
  } catch (err) {
    return jsonError(err instanceof RangeError ? 413 : 400, err instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }
  const parsed = saveLinesSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const line = typeof issue?.path[1] === 'number' ? `Line ${issue.path[1] + 1}: ` : '';
    return jsonError(400, `${line}${issue?.message ?? 'Invalid lines'}`);
  }

  const { error: saveError } = await ctx.supabase.rpc('save_estimate', {
    p_estimate: params.id,
    p_header: {},
    p_lines: toCanonicalEstimateLines(parsed.data.items, parsed.data.labour_rate, parsed.data.markup_percentage),
  });
  if (saveError) return dbError(saveError, 'saving estimate lines');

  const { data: totals, error } = await ctx.supabase.rpc('estimate_totals', { p_estimate: params.id });
  if (error) return dbError(error, 'calculating the estimate total');
  return NextResponse.json({ data: { totals: Array.isArray(totals) ? totals[0] : totals } });
}

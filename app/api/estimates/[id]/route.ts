import { NextResponse } from 'next/server';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { EstimateLinesSchema } from '@/lib/estimate-math';
import { toCanonicalEstimateLines } from '@/lib/estimate-workflow';
import { getModule } from '@/lib/modules';
import { uuidSchema } from '@/lib/validation';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const headerSchema = z.object({
  title: z.string().trim().min(1).max(300),
  scope: z.string().max(20_000),
  terms: z.string().max(20_000),
  client_name: z.string().max(300),
  client_address: z.string().max(2000),
  labour_rate: z.coerce.number().finite().min(0).max(1_000_000),
  markup_percentage: z.coerce.number().finite().min(0).max(1000),
  tax_percentage: z.coerce.number().finite().min(0).max(100),
});

const saveSchema = z.object({
  header: headerSchema,
  items: EstimateLinesSchema.shape.items,
});

export async function GET(_request: Request, props: Params) {
  const { id } = await props.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: getModule('estimates')!.read });
  if (ctx instanceof Response) return ctx;

  const { data, error } = await ctx.supabase.from('estimate_headers').select('*').eq('id', id).maybeSingle();
  if (error) return dbError(error, 'loading the estimate');
  if (!data) return jsonError(404, 'Not found');
  return NextResponse.json({ data });
}

export async function PUT(request: Request, props: Params) {
  const { id } = await props.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: getModule('estimates')!.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request, 1_000_000);
  } catch (error) {
    return jsonError(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }
  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonError(400, issue?.message ?? 'Invalid estimate');
  }

  const { data: current, error: readError } = await ctx.supabase.from('estimate_headers').select('*').eq('id', id).maybeSingle();
  if (readError) return dbError(readError, 'loading the estimate');
  if (!current) return jsonError(404, 'Not found');
  if (current.status !== 'draft') return jsonError(409, 'Only a draft estimate can be changed.');

  const header: Record<string, unknown> = {
    title: parsed.data.header.title,
    scope: parsed.data.header.scope,
    tax_pct: parsed.data.header.tax_percentage,
  };
  for (const key of ['terms', 'client_name', 'client_address'] as const) {
    if (key in current) header[key] = parsed.data.header[key];
  }
  const lines = toCanonicalEstimateLines(parsed.data.items, parsed.data.header.labour_rate, parsed.data.header.markup_percentage);
  const { error } = await ctx.supabase.rpc('save_estimate', {
    p_estimate: id,
    p_header: header,
    p_lines: lines,
  });
  if (error) return dbError(error, 'saving the estimate');

  const { data: totals, error: totalsError } = await ctx.supabase.rpc('estimate_totals', { p_estimate: id });
  if (totalsError) return dbError(totalsError, 'calculating the estimate total');
  const result = Array.isArray(totals) ? totals[0] : totals;
  return NextResponse.json({ data: { id, total: result?.total ?? null } });
}

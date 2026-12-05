import { NextResponse } from 'next/server';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { getModule } from '@/lib/modules';
import { uuidSchema } from '@/lib/validation';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

// The "Create proposal" button: makes a draft proposal, or returns the one this estimate already has.
export async function POST(_request: Request, props: Params) {
  const params = await props.params;
  if (!uuidSchema.safeParse(params.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: getModule('proposals')!.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown = {};
  try {
    body = await readJson(_request, 30_000);
  } catch (error) {
    return jsonError(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }
  const parsed = z.object({
    terms: z.string().max(20_000).nullable().optional(),
    valid_days: z.coerce.number().int().min(1).max(365).default(30),
  }).safeParse(body);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid proposal terms');

  const { data, error } = await ctx.supabase.rpc('create_proposal_from_estimate', {
    p_estimate: params.id,
    p_terms: parsed.data.terms ?? null,
    p_valid_days: parsed.data.valid_days,
  });
  if (error) return dbError(error, 'creating the proposal');
  return NextResponse.json({ data: { id: data } }, { status: 201 });
}

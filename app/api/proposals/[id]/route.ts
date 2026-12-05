import { NextResponse } from 'next/server';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { getModule } from '@/lib/modules';
import { uuidSchema } from '@/lib/validation';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  title: z.string().trim().min(1).max(300),
  scope_of_work: z.string().max(20_000).nullable(),
  terms: z.string().max(20_000).nullable(),
});

export async function PUT(request: Request, props: Params) {
  const { id } = await props.params;
  if (!uuidSchema.safeParse(id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: getModule('proposals')!.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return jsonError(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid proposal');

  const { data: current, error: readError } = await ctx.supabase.from('proposal_headers').select('*').eq('id', id).maybeSingle();
  if (readError) return dbError(readError, 'loading the proposal');
  if (!current) return jsonError(404, 'Not found');
  if (current.status !== 'pending') return jsonError(409, 'Only a pending proposal can be changed.');

  const { data, error } = await ctx.supabase
    .from('proposal_headers')
    .update({ title: parsed.data.title, scope: parsed.data.scope_of_work, terms: parsed.data.terms })
    .eq('id', id)
    .select('id, title, status, scope, terms, total, valid_until, estimate_id')
    .maybeSingle();
  if (error) return dbError(error, 'updating the proposal');
  if (!data) return jsonError(404, 'Not found');
  return NextResponse.json({
    data: {
      id: data.id,
      title: data.title,
      status: 'Sent',
      notes: null,
      client_name: current.client_name ?? '',
      total_amount: data.total,
      valid_until: data.valid_until,
      scope_of_work: data.scope,
      terms: data.terms,
      project_id: null,
      estimate_id: data.estimate_id,
    },
  });
}

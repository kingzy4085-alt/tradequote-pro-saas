import { NextResponse } from 'next/server';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { EntrySchema, firstIssue } from '@/lib/job-cost';
import { refreshStoredTotals } from '@/lib/job-cost-live';
import { getModule } from '@/lib/modules';
import { recordIdSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Params) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: getModule('job-costing')!.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request);
  } catch {
    return jsonError(400, 'Invalid JSON');
  }
  const parsed = EntrySchema.safeParse(body);
  if (!parsed.success) return jsonError(400, firstIssue(parsed.error));

  const { data, error } = await ctx.supabase.from('job_cost_entries').update(parsed.data).eq('id', resolvedParams.id).select('id, project_id, category, description, amount, entry_date').maybeSingle();
  if (error) return dbError(error, 'saving the cost');
  if (!data) return jsonError(404, 'Not found');
  await refreshStoredTotals(ctx.supabase, data.project_id);
  return NextResponse.json({ data });
}

export async function DELETE(_request: Request, { params }: Params) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: getModule('job-costing')!.write, write: true });
  if (ctx instanceof Response) return ctx;

  const { data, error } = await ctx.supabase.from('job_cost_entries').delete().eq('id', resolvedParams.id).select('id, project_id');
  if (error) return dbError(error, 'deleting the cost');
  if (!data?.length) return jsonError(404, 'Not found');
  await refreshStoredTotals(ctx.supabase, data[0].project_id);
  return NextResponse.json({ data: { ok: true } });
}

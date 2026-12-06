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
  status: z.enum(['Draft', 'Sent', 'Accepted', 'Declined']).optional(),
});

const STATUS_TO_DB: Record<string, string> = {
  Sent: 'sent',
  Accepted: 'accepted',
  Declined: 'declined',
};

const DB_TO_UI: Record<string, string> = {
  pending: 'Sent',
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
};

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

  const currentUiStatus = DB_TO_UI[String(current.status ?? '').toLowerCase()] ?? String(current.status ?? '');
  const nextUiStatus = parsed.data.status ?? currentUiStatus;
  const statusChanged = nextUiStatus !== currentUiStatus;

  if (statusChanged) {
    const targetDbStatus = STATUS_TO_DB[nextUiStatus];
    if (!targetDbStatus) {
      return jsonError(400, `Cannot set proposal status to ${nextUiStatus}.`);
    }
    const { error: statusError } = await ctx.supabase.rpc('set_proposal_status', {
      p_proposal: id,
      p_status: targetDbStatus,
    });
    if (statusError) return dbError(statusError, 'updating the proposal status');
  }

  const { data: updated, error } = await ctx.supabase
    .from('proposal_headers')
    .update({ title: parsed.data.title, scope: parsed.data.scope_of_work, terms: parsed.data.terms })
    .eq('id', id)
    .select('id, title, status, scope, terms, total, valid_until, estimate_id')
    .maybeSingle();
  if (error) return dbError(error, 'updating the proposal');
  if (!updated) return jsonError(404, 'Not found');

  const finalUiStatus = DB_TO_UI[String(updated.status ?? '').toLowerCase()] ?? String(updated.status ?? 'Sent');
  return NextResponse.json({
    data: {
      id: updated.id,
      title: updated.title,
      status: finalUiStatus,
      notes: null,
      client_name: current.client_name ?? '',
      total_amount: updated.total,
      valid_until: updated.valid_until,
      scope_of_work: updated.scope,
      terms: updated.terms,
      project_id: null,
      estimate_id: updated.estimate_id,
    },
  });
}
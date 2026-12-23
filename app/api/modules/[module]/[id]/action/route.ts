import { NextResponse } from 'next/server';
import { companyToday } from '@/lib/alerts';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { IMMEDIATE_MODULES, notifyImmediateAlerts } from '@/lib/automation';
import { recordColumns } from '@/lib/crud';
import { actionsFor, readAnswers, runAction, type ToolRow } from '@/lib/module-tools';
import { moduleWithTools } from '@/lib/module-tools/resolve';
import { parseRecord, recordIdSchema } from '@/lib/validation';
import { recordEvidenceError } from '@/lib/status-guards';
import { resourceGuardError } from '@/lib/resource-guards';

export const dynamic = 'force-dynamic';

/** Takes one workflow step on a record. The step is worked out from the record as stored, never from what the page sent. */
export async function POST(request: Request, { params }: { params: Promise<{ module: string; id: string }> }) {
  const { module: slug, id } = await params;
  const found = moduleWithTools(slug);
  if (!found) return jsonError(404, 'Unknown module');
  const { mod, tools } = found;
  if (!recordIdSchema.safeParse(id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.write, write: true });
  if (ctx instanceof Response) return ctx;

  let body: { action?: unknown; answers?: unknown; updated_at?: unknown };
  try {
    body = ((await readJson(request, 20_000)) ?? {}) as typeof body;
  } catch (err) {
    return jsonError(err instanceof RangeError ? 413 : 400, err instanceof RangeError ? 'Request too large' : 'Invalid JSON');
  }

  const { data: stored, error: readError } = await ctx.supabase.from(mod.table).select(recordColumns(mod)).eq('id', id).maybeSingle();
  if (readError) return dbError(readError, `loading ${mod.label}`);
  if (!stored) return jsonError(404, 'Not found');
  const row = stored as unknown as ToolRow;

  // Taken from a screen that is out of date, or sent again after the first one went through
  if (body.updated_at !== undefined && JSON.stringify(body.updated_at ?? null) !== JSON.stringify(row.updated_at ?? null))
    return NextResponse.json({ error: 'This record changed after you opened it. It is up to date now. Check it, then try again.', data: row }, { status: 409 });

  const action = actionsFor(tools, row).find((a) => a.id === body.action);
  if (!action) return jsonError(409, `This record is ${row.status || 'changed'} now, so that step no longer applies. Reload the list.`);
  const read = readAnswers(action, body.answers);
  if (!read.ok) return jsonError(400, 'Please fix the highlighted fields', read.errors);
  const result = runAction(tools, action.id, row, read.answers, companyToday(ctx.company.province));
  if ('error' in result) return jsonError(409, result.error);

  // The same checks an ordinary edit goes through, so a step can't save what the form couldn't
  const parsed = parseRecord(mod, result.patch, 'update');
  if (!parsed.ok) return jsonError(400, Object.values(parsed.errors)[0] ?? 'Some values were not valid', parsed.errors);
  // And the record the step leaves behind has to carry its evidence: awarding
  // a legacy quote with no amount, or winning a bid with no price, is refused
  // here the same as in the edit form. Resources records likewise cannot land
  // in a status their own fields contradict.
  const evidence = recordEvidenceError(mod.slug, { ...row, ...parsed.data }, companyToday(ctx.company.province));
  if (evidence) return jsonError(400, evidence.message, { [evidence.field]: evidence.message });
  const guard = resourceGuardError(mod.slug, parsed.data, row, companyToday(ctx.company.province));
  if (guard) return jsonError(400, guard.message, { [guard.field]: guard.message });

  // Only if nobody changed the record since it was read: two people can't both take the last coil off the shelf
  const version = row.updated_at as string | null;
  let update = ctx.supabase.from(mod.table).update(parsed.data).eq('id', id);
  update = version ? update.eq('updated_at', version) : update.is('updated_at', null);
  const { data, error } = await update.select(recordColumns(mod)).maybeSingle();
  if (error) return dbError(error, `updating ${mod.label}`);
  if (!data) return jsonError(409, 'Someone else just changed this record. Reload the list and try again.');
  if (IMMEDIATE_MODULES.has(mod.slug)) await notifyImmediateAlerts(ctx.company.id);
  return NextResponse.json({ data, done: result.done });
}

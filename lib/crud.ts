import { NextResponse } from 'next/server';
import { companyToday } from '@/lib/alerts';
import { listViewFilter } from '@/lib/list-views';
import type { AppContext } from '@/lib/context';
import { getModule, type ModuleDef } from '@/lib/modules';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { withRestrictedMoney } from '@/lib/project-money';
import { parseRecord, recordIdSchema, uuidSchema } from '@/lib/validation';
import { JOB_PHOTOS_BUCKET } from '@/lib/daily-log';
import { ATTACHMENTS_BUCKET, isAttachmentModule, recordFilePaths, recordNoun } from '@/lib/attachments';
import { LINK_OPTION_LIMIT, parsePage } from '@/lib/pagination';
import { RECORD_MODULES, deleteBlock, recordConfig, withDerivedRecordState } from '@/lib/records';
import { IMMEDIATE_MODULES, notifyImmediateAlerts } from '@/lib/automation';
import { EVIDENCE_GUARDED, recordEvidenceError, statusGuarded, statusMoveAllowed, statusMoveRefusal } from '@/lib/status-guards';
import { complianceStatus } from '@/lib/module-tools/resources';
import { DUPLICATE_FIELDS, RESOURCE_SLUGS, resourceGuardError } from '@/lib/resource-guards';

type Params = { params: Promise<{ module: string; id?: string }> };

function resolve(slug: string): ModuleDef | Response {
  return getModule(slug) ?? jsonError(404, 'Unknown module');
}

/** Escapes characters that are special inside a PostgREST ilike filter. */
export function escapeSearch(q: string): string {
  return q.replace(/[\\%_]/g, (c) => '\\' + c).replace(/[,()]/g, ' ');
}

/**
 * Columns list search looks in: title, status and notes, plus every text-like
 * field the form shows — including select fields (severity, disposition,
 * confidentiality), which are text in the database and used to be unsearchable
 * even though related links and filters point people at searching them.
 */
export function searchColumns(mod: ModuleDef): string[] {
  const cols = ['title', 'status', 'notes', ...mod.fields.filter((f) => ['text', 'email', 'tel', 'select', 'textarea'].includes(f.type) && !f.hidden && !f.restricted && !f.computed).map((f) => f.key)];
  return [...new Set(cols)];
}

/** Columns a list returns. Explicit, so signature images and other large extras stay on the detail pages. */
export function listColumns(mod: ModuleDef): string {
  return ['id', 'title', 'status', 'notes', 'created_at', 'updated_at', ...(mod.slug === 'daily-logs' ? ['signed_at'] : []), ...mod.fields.filter((f) => f.type !== 'list' && !f.restricted).map((f) => f.key)].join(', ');
}

/** Columns one record returns. Everything, unless the database hides a column from signed-in users, which makes `*` fail outright. */
export function recordColumns(mod: ModuleDef): string {
  if (!mod.fields.some((f) => f.restricted)) return '*';
  return ['id', 'company_id', 'title', 'status', 'notes', 'created_by', 'created_at', 'updated_at', ...mod.fields.filter((f) => !f.restricted).map((f) => f.key), ...(RECORD_EXTRAS[mod.slug] ?? [])].join(', ');
}

// Columns on the row that aren't registry fields, which `*` would otherwise have brought
const RECORD_EXTRAS: Record<string, string[]> = { 'change-orders': ['signature', 'billed_in_old_app'] };

async function parseBody(request: Request) {
  try {
    return { ok: true as const, body: await readJson(request) };
  } catch (err) {
    return { ok: false as const, response: jsonError(err instanceof RangeError ? 413 : 400, err instanceof RangeError ? 'Request too large' : 'Invalid JSON') };
  }
}

/** Adds the columns only a rank-gated function can read, for those who may see them. Without them a project manager's edit form would save a blank contract. */
async function withRestricted<T extends { id: string }>(ctx: Pick<AppContext, 'supabase' | 'role'>, mod: ModuleDef, rows: T[]) {
  return withRestrictedMoney(mod.slug, ctx.supabase, ctx.role, rows);
}

export async function listRecords(request: Request, { params }: Params) {
  const { module: moduleSlug } = await params;
  const mod = resolve(moduleSlug);
  if (mod instanceof Response) return mod;
  const ctx = await requireApi({ minRank: mod.read });
  if (ctx instanceof Response) return ctx;

  const url = new URL(request.url);
  const { limit, offset } = parsePage(url.searchParams);
  const q = url.searchParams.get('q')?.trim().slice(0, 100);
  const statuses = url.searchParams.getAll('status').filter((s) => mod.statuses.includes(s));
  const project = url.searchParams.get('project');
  const view = listViewFilter(mod.slug, url.searchParams.get('view'), companyToday(ctx.company.province));
  const projectField = mod.fields.find((f) => f.type === 'project');
  if (project && projectField && !uuidSchema.safeParse(project).success) return jsonError(400, 'Unknown project');

  // Signed records (tailgate, inspections, LOTO) read their status and attendee
  // count from the signatures, not the cached columns, which can lag. The
  // signatures come along server-side only and are stripped before responding.
  const signed = !!recordConfig(mod.slug);
  let query = ctx.supabase
    .from(mod.table)
    .select(signed ? `${listColumns(mod)}, signatures` : listColumns(mod), { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
  if (q) { if (uuidSchema.safeParse(q).success) query = query.eq('id', q); else { const cols = searchColumns(mod); query = query.or(cols.map((c) => `${c}.ilike.%${escapeSearch(q).replace(/[,()"]/g, ' ')}%`).join(',')); } }
  // A status filter on a signed record has to match the derived status, so it
  // is applied below after deriving, not against the cached column.
  if (!signed && statuses.length === 1) query = query.eq('status', statuses[0]);
  else if (!signed && statuses.length > 1) query = query.in('status', statuses);
  if (project && projectField) query = query.eq(projectField.key, project);
  if (view) query = query.or(view);

  const deriveAll = signed && statuses.length > 0;
  const { data, error, count } = await query.range(deriveAll ? 0 : offset, deriveAll ? 19_999 : offset + limit - 1);
  if (error) return dbError(error, `loading ${mod.label}`);
  let rows = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => withDerivedRecordState(mod.slug, r));
  let total = count;
  if (deriveAll) {
    rows = rows.filter((r) => statuses.includes(String(r.status)));
    total = rows.length;
    rows = rows.slice(offset, offset + limit);
  }
  const full = await withRestricted(ctx, mod, rows as unknown as { id: string }[]);
  if ('error' in full) return dbError(full.error, `loading ${mod.label}`);
  return NextResponse.json({ data: full.rows, count: total, limit, offset });
}

const LINK_MODULES: Record<string, string> = { project: 'projects', client: 'crm', purchase_order: 'purchase-orders' };

/** The choices for a project or client picker: id and title only, as the signed-in user sees them. */
export async function listLinkOptions(request: Request) {
  const type = new URL(request.url).searchParams.get('type') ?? '';
  if (type === 'worker') {
    // Names only, never rates or contact details: the timecard_workers RPC
    // already scopes this — foreman and up see the crew, crew see only
    // themselves — so assignee pickers can use it without opening the
    // admin-only employees list to everyone.
    const ctx = await requireApi({ minRank: 1 });
    if (ctx instanceof Response) return ctx;
    const { data, error } = await ctx.supabase.rpc('timecard_workers');
    if (error) return dbError(error, 'loading your crew');
    const names = [...new Set(((data ?? []) as { name?: unknown }[]).map((w) => String(w.name ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return NextResponse.json({ data: names.map((name) => ({ id: name, title: name })) });
  }
  const mod = getModule(LINK_MODULES[type] ?? '');
  if (!mod) return jsonError(400, 'Unknown list');
  const ctx = await requireApi({ minRank: mod.read });
  if (ctx instanceof Response) return ctx;

  const { data, error } = await ctx.supabase.from(mod.table).select('id, title').order('title', { ascending: true }).order('id', { ascending: true }).limit(LINK_OPTION_LIMIT);
  if (error) return dbError(error, `loading ${mod.label}`);
  return NextResponse.json({ data });
}

/** A second record carrying the same asset tag, plate or SKU is the same thing twice. Case-insensitive, company-scoped. */
async function duplicateIdentity(ctx: Pick<AppContext, 'supabase' | 'company'>, mod: ModuleDef, patch: Record<string, unknown>, excludeId?: string) {
  for (const [field, label] of DUPLICATE_FIELDS[mod.slug] ?? []) {
    const value = typeof patch[field] === 'string' ? patch[field].trim() : '';
    if (!value) continue;
    const { data, error } = await ctx.supabase.from(mod.table).select('id').eq('company_id', ctx.company.id).ilike(field, value.replace(/[%_\\]/g, '\\$&')).limit(2);
    if (error) return dbError(error, `checking ${mod.label}`);
    if ((data ?? []).some((r) => String((r as { id: unknown }).id) !== excludeId)) {
      const message = `${label} ${value} is already on another record. Two records with the same ${label.toLowerCase()} cannot be told apart.`;
      return jsonError(400, message, { [field]: message });
    }
  }
  return null;
}

export async function createRecord(request: Request, { params }: Params) {
  const { module: moduleSlug } = await params;
  const mod = resolve(moduleSlug);
  if (mod instanceof Response) return mod;
  const ctx = await requireApi({ minRank: mod.write, write: true });
  if (ctx instanceof Response) return ctx;

  const body = await parseBody(request);
  if (!body.ok) return body.response;
  const parsed = parseRecord(mod, body.body, 'create');
  if (!parsed.ok) return jsonError(400, 'Please fix the highlighted fields', parsed.errors);
  // Resources records cannot be created contradicting their own status, or
  // carrying an identity another record already has.
  if (RESOURCE_SLUGS.has(mod.slug)) {
    const guard = resourceGuardError(mod.slug, parsed.data, null, companyToday(ctx.company.province));
    if (guard) return jsonError(400, guard.message, { [guard.field]: guard.message });
    const duplicate = await duplicateIdentity(ctx, mod, parsed.data);
    if (duplicate) return duplicate;
  }
  // A subtrade's status follows its paperwork dates, never the picker.
  if (mod.slug === 'sub-compliance') parsed.data.status = complianceStatus(parsed.data, companyToday(ctx.company.province));

  // company_id and created_by come from database defaults tied to the session — never from the client
  const { data, error } = await ctx.supabase.from(mod.table).insert(parsed.data).select(recordColumns(mod)).single();
  if (error) return dbError(error, `saving ${mod.label}`);
  const full = await withRestricted(ctx, mod, [data as unknown as { id: string }]);
  if ('error' in full) return dbError(full.error, `saving ${mod.label}`);
  // A trigger raised any safety alert with the save. Its email goes out now, and a failure here doesn't touch the record.
  if (IMMEDIATE_MODULES.has(mod.slug)) await notifyImmediateAlerts(ctx.company.id);
  return NextResponse.json({ data: full.rows[0] }, { status: 201 });
}

export async function getRecord(_request: Request, { params }: Params) {
  const { module: moduleSlug, id } = await params;
  const mod = resolve(moduleSlug);
  if (mod instanceof Response) return mod;
  if (!recordIdSchema.safeParse(id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.read });
  if (ctx instanceof Response) return ctx;

  const { data, error } = await ctx.supabase.from(mod.table).select(recordColumns(mod)).eq('id', id!).maybeSingle();
  if (error) return dbError(error, `loading ${mod.label}`);
  if (!data) return jsonError(404, 'Not found');
  const full = await withRestricted(ctx, mod, [data as unknown as { id: string }]);
  if ('error' in full) return dbError(full.error, `loading ${mod.label}`);
  return NextResponse.json({ data: full.rows[0] });
}

export async function updateRecord(request: Request, { params }: Params) {
  const { module: moduleSlug, id } = await params;
  const mod = resolve(moduleSlug);
  if (mod instanceof Response) return mod;
  if (!recordIdSchema.safeParse(id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.write, write: true });
  if (ctx instanceof Response) return ctx;

  const body = await parseBody(request);
  if (!body.ok) return body.response;
  const parsed = parseRecord(mod, body.body, 'update');
  if (!parsed.ok) return jsonError(400, 'Please fix the highlighted fields', parsed.errors);

  // Guarded workflows only move along their steps, and a status has to carry
  // its evidence. Both checks run against the record as it stands now merged
  // with this edit, so a stale form cannot jump a status, and a partial edit
  // (only the expiry date, only the status, clearing the reading) cannot
  // leave the record claiming more than it records.
  if (statusGuarded(mod.slug) || EVIDENCE_GUARDED.has(mod.slug)) {
    const { data: current, error: readError } = await ctx.supabase.from(mod.table).select(recordColumns(mod)).eq('id', id!).maybeSingle();
    if (readError) return dbError(readError, `updating ${mod.label}`);
    if (!current) return jsonError(404, 'Not found');
    const stored = current as unknown as Record<string, unknown>;
    if (statusGuarded(mod.slug) && typeof parsed.data.status === 'string') {
      const from = String(stored.status);
      // A draw on an invoice follows that invoice. Back to Draft here is only
      // the recovery for a draw the old app marked invoiced with no invoice
      // behind it; voiding or deleting the invoice frees a linked draw itself.
      if (mod.slug === 'progress-billing' && parsed.data.status === 'Draft' && from !== 'Draft' && stored.invoice_id) {
        const message = 'This draw is on an invoice, so it follows that invoice. Void or delete the invoice to free the draw.';
        return jsonError(400, message, { status: message });
      }
      if (!statusMoveAllowed(mod.slug, from, parsed.data.status)) {
        const message = statusMoveRefusal(mod.recordLabel ?? mod.titleLabel, from, parsed.data.status);
        return jsonError(400, message, { status: message });
      }
    }
    const evidence = recordEvidenceError(mod.slug, { ...stored, ...parsed.data }, companyToday(ctx.company.province));
    if (evidence) return jsonError(400, evidence.message, { [evidence.field]: evidence.message });
  }
  // A tool back in the crib (or lost/retired) carries no holder or due date,
  // however it got there — otherwise the stale name is who gets chased.
  if (mod.slug === 'tool-crib' && ['Available', 'In Repair', 'Lost', 'Retired'].includes(String(parsed.data.status))) {
    parsed.data.assigned_to = null;
    parsed.data.due_back = null;
  }
  // The same resources guards as create, checked on the stored record merged
  // with this edit, so clearing the field that proves the status is refused.
  if (RESOURCE_SLUGS.has(mod.slug)) {
    const { data: current, error: readError } = await ctx.supabase.from(mod.table).select(recordColumns(mod)).eq('id', id!).maybeSingle();
    if (readError) return dbError(readError, `updating ${mod.label}`);
    if (!current) return jsonError(404, 'Not found');
    const guard = resourceGuardError(mod.slug, parsed.data, current as unknown as Record<string, unknown>, companyToday(ctx.company.province));
    if (guard) return jsonError(400, guard.message, { [guard.field]: guard.message });
    const duplicate = await duplicateIdentity(ctx, mod, parsed.data, id!);
    if (duplicate) return duplicate;
  }
  if (mod.slug === 'sub-compliance') {
    const { data: current, error: readError } = await ctx.supabase.from(mod.table).select('liability_expiry, wcb_clearance_expiry').eq('id', id!).maybeSingle();
    if (readError) return dbError(readError, `updating ${mod.label}`);
    if (!current) return jsonError(404, 'Not found');
    parsed.data.status = complianceStatus({ ...(current as unknown as Record<string, unknown>), ...parsed.data }, companyToday(ctx.company.province));
  }

  const { data, error } = await ctx.supabase.from(mod.table).update(parsed.data).eq('id', id!).select(recordColumns(mod)).maybeSingle();
  if (error) return dbError(error, `updating ${mod.label}`);
  if (!data) return jsonError(404, 'Not found');
  const full = await withRestricted(ctx, mod, [data as unknown as { id: string }]);
  if ('error' in full) return dbError(full.error, `updating ${mod.label}`);
  if (IMMEDIATE_MODULES.has(mod.slug)) await notifyImmediateAlerts(ctx.company.id);
  return NextResponse.json({ data: full.rows[0] });
}

// Modules whose rows list storage photos: what to read before a delete, and why a delete is refused.
const PHOTO_DELETE_RULES: Record<string, { columns: string; noun: string; block: (row: Record<string, unknown>) => string | null }> = {
  'daily-logs': { columns: 'id, photos, signed_at', noun: 'log', block: (row) => (row.signed_at ? 'This log is signed. Reopen it before deleting it.' : null) },
  ...Object.fromEntries(Object.values(RECORD_MODULES).map((c) => [c.slug, { columns: 'id, photos, signatures, reopen_log', noun: c.noun, block: deleteBlock }])),
};

export async function deleteRecord(_request: Request, { params }: Params) {
  const { module: moduleSlug, id } = await params;
  const mod = resolve(moduleSlug);
  if (mod instanceof Response) return mod;
  if (!recordIdSchema.safeParse(id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: mod.remove, write: true });
  if (ctx instanceof Response) return ctx;

  // Photos live in storage, not the row. Storage only lets them go while their record
  // exists and is unsigned, so they have to be removed before the record.
  const rule = PHOTO_DELETE_RULES[mod.slug];
  if (rule) {
    const { data: row, error: readError } = await ctx.supabase.from(mod.table).select(rule.columns).eq('id', id!).maybeSingle();
    if (readError) return dbError(readError, `deleting from ${mod.label}`);
    if (!row) return jsonError(404, 'Not found');
    const record = row as unknown as Record<string, unknown>;
    const blocked = rule.block(record);
    if (blocked) return jsonError(409, blocked);
    const photos = (record.photos ?? []) as string[];
    if (photos.length) {
      const { error: storageError } = await ctx.supabase.storage.from(JOB_PHOTOS_BUCKET).remove(photos);
      if (storageError) {
        console.error(`Could not remove ${mod.label} photos`, storageError);
        return jsonError(502, `Could not remove the photos, so the ${rule.noun} was kept. Try again.`);
      }
    }
  }

  // Attached files are the same: storage only lets them go while their record exists. The record's
  // rows in record_attachments go with it in the database; this takes the files themselves.
  if (isAttachmentModule(mod.slug)) {
    const files = await recordFilePaths(ctx.supabase, mod.slug, id!, ctx.company.id);
    const removed = 'error' in files ? { error: files.error } : files.paths.length ? await ctx.supabase.storage.from(ATTACHMENTS_BUCKET).remove(files.paths) : { error: null };
    if (removed.error) {
      console.error(`Could not remove ${mod.label} attachments`, removed.error);
      return jsonError(502, `Could not remove the attached files, so the ${recordNoun(mod)} was kept. Try again.`);
    }
  }

  const { data, error } = await ctx.supabase.from(mod.table).delete().eq('id', id!).select('id');
  if (error) return dbError(error, `deleting from ${mod.label}`);
  if (!data?.length) return jsonError(404, 'Not found');
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { companyToday } from '@/lib/alerts';
import { dbError, jsonError, requireApi } from '@/lib/api';
import { listColumns } from '@/lib/crud';
import { summarize, type ToolRow } from '@/lib/module-tools';
import { moduleWithTools } from '@/lib/module-tools/resolve';
import { provinceTimeZone } from '@/lib/provinces';
import { uuidSchema } from '@/lib/validation';
import { recordConfig, withDerivedRecordState } from '@/lib/records';

export const dynamic = 'force-dynamic';

const PAGE = 1000;
/** Enough for years of one company's records. Past it the page says how many were counted. */
const MOST = 20_000;

/** The figures, warnings and next number above a module's list, over all its records and not just the page on screen. */
export async function GET(request: Request, { params }: { params: Promise<{ module: string }> }) {
  const found = moduleWithTools((await params).module);
  if (!found) return jsonError(404, 'Unknown module');
  const { mod, tools } = found;
  const ctx = await requireApi({ minRank: mod.read });
  if (ctx instanceof Response) return ctx;

  const project = new URL(request.url).searchParams.get('project');
  if (project && !uuidSchema.safeParse(project).success) return jsonError(400, 'Unknown project');
  const projectField = mod.fields.find((f) => f.type === 'project')?.key;

  const rows: ToolRow[] = [];
  let more = true;
  while (more && rows.length < MOST) {
    const { data, error } = await ctx.supabase.from(mod.table).select(recordConfig(mod.slug) ? `${listColumns(mod)}, signatures` : listColumns(mod)).order('created_at', { ascending: false }).order('id', { ascending: false }).range(rows.length, rows.length + PAGE - 1);
    if (error) return dbError(error, `loading ${mod.label}`);
    const page = (data ?? []) as unknown as ToolRow[];
    rows.push(...page);
    more = page.length === PAGE;
  }
  // A bill made from an invoice keeps the full amount until it is paid off, so what came in so far is taken from the payments
  if (mod.slug === 'receivables') {
    const paid = new Map<string, number>();
    for (let from = 0, left = true; left && from < MOST; from += PAGE) {
      const { data, error } = await ctx.supabase.from('invoice_payments').select('invoice_id, amount').order('id').range(from, from + PAGE - 1);
      if (error) return dbError(error, 'loading payments');
      for (const p of data ?? []) paid.set(p.invoice_id, (paid.get(p.invoice_id) ?? 0) + Number(p.amount));
      left = data?.length === PAGE;
    }
    for (const r of rows) if (r.invoice_id) r.paid_so_far = paid.get(String(r.invoice_id)) ?? 0;
  }
  // Saved in UTC, and an evening's entry would otherwise count as tomorrow's
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: provinceTimeZone(ctx.company.province), year: 'numeric', month: '2-digit', day: '2-digit' });
  for (const r of rows) if (r.created_at) r.created_at = day.format(new Date(String(r.created_at)));

  // Tiles count the signed-off state from the signatures, not cached columns.
  const derived = rows.map((r) => withDerivedRecordState(mod.slug, r as unknown as Record<string, unknown>) as unknown as ToolRow);
  const shown = project && projectField ? derived.filter((r) => r[projectField] === project) : derived;
  const summary = summarize(tools, shown, companyToday(ctx.company.province), derived);
  return NextResponse.json({ data: { ...summary, ...(more ? { countedFirst: rows.length } : {}) } });
}

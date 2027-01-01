import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { ASSEMBLY_COLUMNS, JOB_TEMPLATE_CATEGORY, toAssembly } from '@/lib/assemblies';
import { loadCompanyPrices } from '@/lib/company-prices';
import { billingRate, type LabourClass } from '@/lib/costbook';
import { ESTIMATE_SEEDS, getSeed, seedLines } from '@/lib/estimate-templates';
import type { EstimateLine } from '@/lib/estimate-math';
import { getModule } from '@/lib/modules';
import { withCompanyRates } from '@/lib/project-money';
import { uuidSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const Body = z.union([z.strictObject({ seed: z.enum(ESTIMATE_SEEDS.map((s) => s.id) as [string, ...string[]]) }), z.strictObject({ template: uuidSchema })]);

/** Starts a draft estimate from a built-in job or one of the company's own templates. The caller only says which. */
export async function POST(request: Request) {
  const ctx = await requireApi({ minRank: getModule('estimates')!.write, write: true });
  if (ctx instanceof Response) return ctx;

  let parsed;
  try {
    parsed = Body.safeParse(await readJson(request, 1_000));
  } catch {
    return jsonError(400, 'Invalid request');
  }
  if (!parsed.success) return jsonError(400, 'Pick a template to start from');
  const body = parsed.data;

  let start: { title: string; scope?: string; labourClass: LabourClass; lines: EstimateLine[] };
  if ('seed' in body) {
    const seed = getSeed(body.seed)!;
    const prices = await loadCompanyPrices(ctx.supabase, ctx.company.id);
    start = { title: seed.name, scope: seed.scope, labourClass: seed.labourClass, lines: seedLines(seed, ctx.company.province, prices) };
  } else {
    // Row level security keeps this to the company's own; anything else is simply not found
    const { data, error } = await ctx.supabase.from('assemblies').select(ASSEMBLY_COLUMNS).eq('id', body.template).eq('category', JOB_TEMPLATE_CATEGORY).maybeSingle();
    if (error) return dbError(error, 'loading the template');
    if (!data) return jsonError(404, 'That template was not found. It may have been deleted.');
    const template = toAssembly(data as unknown as Parameters<typeof toAssembly>[0]);
    start = { title: template.name, labourClass: 'electrician', lines: template.lines };
  }

  // Markup, tax, terms and the labour rate come from the company's defaults, set by the database. Only a
  // company with no labour rate yet gets the province's suggested one, so its hours don't go out at $0.
  const rates = await withCompanyRates<{ default_labour_rate?: unknown }>(ctx.supabase, ctx.role, {});
  if ('error' in rates) return dbError(rates.error, 'loading your labour rate');
  const labour = Number(rates.profile.default_labour_rate) > 0 ? {} : { labour_rate: billingRate(start.labourClass, ctx.company.province) };

  const { data, error } = await ctx.supabase
    .from('estimates')
    .insert({ title: start.title, status: 'Draft', ...(start.scope ? { scope: start.scope } : {}), ...labour })
    .select('id')
    .single();
  if (error) return dbError(error, 'starting the estimate');
  const { error: linesError } = await ctx.supabase.rpc('save_estimate_items', { p_estimate: data.id, p_items: start.lines });
  if (linesError) {
    // Never leave an empty estimate behind
    const { error: undoError } = await ctx.supabase.from('estimates').delete().eq('id', data.id);
    if (undoError) console.error('An empty estimate was left behind by a template', undoError);
    return dbError(linesError, 'saving the estimate lines');
  }
  return NextResponse.json({ data: { id: data.id } }, { status: 201 });
}

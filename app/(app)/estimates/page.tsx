import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ButtonLink, Panel, PageHeader } from '@/components/ui';
import { formatMoney, formatValue } from '@/lib/format';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';
import CreateEstimateButton from './create-estimate-button';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Estimates · Scope Iron Pro' };

export default async function EstimatesPage() {
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  const mod = getModule('estimates')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const { data: estimates, error } = await ctx.supabase
    .from('estimate_headers')
    .select('id, title, status, created_at')
    .order('created_at', { ascending: false });
  if (error) throw new Error('Could not load estimates.');

  const rows = await Promise.all(
    (estimates ?? []).map(async (estimate) => {
      const { data, error: totalsError } = await ctx.supabase.rpc('estimate_totals', { p_estimate: estimate.id });
      if (totalsError) throw new Error('Could not calculate an estimate total.');
      const totals = Array.isArray(data) ? data[0] : data;
      return { ...estimate, total: totals?.total ?? null };
    }),
  );

  return (
    <>
      <PageHeader
        title="Estimates"
        subtitle="Draft and converted estimates for your company."
        actions={ctx.canWrite && hasRank(ctx.role, mod.write) ? <CreateEstimateButton /> : <ButtonLink variant="secondary" href="/pipeline">Quote Pipeline</ButtonLink>}
      />
      {rows.length === 0 ? (
        <Panel>
          <div className="space-y-2">
            <p className="font-semibold text-white">No estimates yet.</p>
            <p className="text-sm text-slate-300">
              Click <span className="font-semibold text-amber-400">+ New Estimate</span> to add line items, set your labour rate and markup %, and generate a client proposal link.
            </p>
          </div>
        </Panel>
      ) : (
        <div className="space-y-3">
          {rows.map((estimate) => (
            <Link
              key={estimate.id}
              href={`/estimates/${estimate.id}`}
              className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-4 hover:border-slate-600 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="min-w-0">
                <span className="block font-semibold text-white">{estimate.title}</span>
                <span className="block text-sm text-slate-400">
                  {String(estimate.status)} · {formatValue('date', String(estimate.created_at).slice(0, 10))}
                </span>
              </span>
              <span className="font-semibold text-slate-200">{estimate.total === null ? 'â€”' : formatMoney(estimate.total)}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}


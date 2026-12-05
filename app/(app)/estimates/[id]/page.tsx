import { notFound } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';
import { uuidSchema } from '@/lib/validation';
import { estimateStatusLabel, fromCanonicalEstimateLines, type StoredEstimateLine } from '@/lib/estimate-workflow';
import EstimateEditor from './estimate-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Estimate · Scope Iron Pro' };

export default async function EstimatePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!uuidSchema.safeParse(params.id).success) notFound();
  const result = await getPageContext();
  if (result.status !== 'ok') notFound();
  const { ctx } = result;
  const mod = getModule('estimates')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const [{ data: estimate, error: estimateError }, { data: items, error: itemsError }, { data: proposal, error: proposalError }] = await Promise.all([
    ctx.supabase.from('estimate_headers').select('*').eq('id', params.id).maybeSingle(),
    ctx.supabase
      .from('estimate_lines')
      .select('position, item_type, description, unit, quantity, unit_cost, markup')
      .eq('estimate_id', params.id)
      .order('position'),
    ctx.supabase.from('proposal_headers').select('id, status').eq('estimate_id', params.id).maybeSingle(),
  ]);
  if (estimateError || itemsError || proposalError) throw new Error('Could not load this estimate.');
  if (!estimate) notFound();
  const mappedLines = fromCanonicalEstimateLines((items ?? []) as StoredEstimateLine[]);
  const editorEstimate = {
    ...(estimate as Record<string, unknown>),
    id: params.id,
    status: estimateStatusLabel(estimate.status),
    client_name: String(estimate.client_name ?? ''),
    client_address: String(estimate.client_address ?? ''),
    labour_rate: mappedLines.labourRate,
    markup_percentage: mappedLines.markup,
    tax_percentage: estimate.tax_pct ?? 0,
    scope: estimate.scope ?? '',
    terms: estimate.terms ?? '',
  };
  const proposalStatus = String(proposal?.status ?? '').toLowerCase();

  return (
    <EstimateEditor
      estimate={editorEstimate}
      initialItems={mappedLines.items}
      proposal={proposal ? { id: proposal.id, status: proposalStatus === 'pending' ? 'Sent' : proposalStatus[0].toUpperCase() + proposalStatus.slice(1) } : null}
      province={ctx.company.province}
      canWrite={ctx.canWrite && hasRank(ctx.role, mod.write) && estimate.status === 'draft'}
      supportedFields={Object.keys(estimate)}
    />
  );
}

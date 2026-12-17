import { notFound } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { savedTrade } from '@/lib/core-trades';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';
import { recordIdSchema } from '@/lib/validation';
import EstimateEditor from './estimate-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Estimate · Scope Iron Pro' };

export default async function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) notFound();
  const result = await getPageContext();
  if (result.status !== 'ok') notFound();
  const { ctx } = result;
  const mod = getModule('estimates')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const [{ data: estimate }, { data: items }, { data: proposal }] = await Promise.all([
    ctx.supabase.from('estimates').select('*').eq('id', resolvedParams.id).maybeSingle(),
    ctx.supabase
      .from('estimate_items')
      .select('description, quantity, unit, material_unit_cost, labour_hours_per_unit')
      .eq('estimate_id', resolvedParams.id)
      .order('sort'),
    ctx.supabase.from('proposals').select('id, status').eq('estimate_id', resolvedParams.id).maybeSingle(),
  ]);
  if (!estimate) notFound();

  return (
    <EstimateEditor
      estimate={estimate}
      initialItems={items ?? []}
      statuses={mod.statuses}
      proposal={proposal}
      province={ctx.company.province}
      trade={savedTrade(ctx.user.user_metadata) ?? undefined}
      canWrite={ctx.canWrite && hasRank(ctx.role, mod.write)}
    />
  );
}

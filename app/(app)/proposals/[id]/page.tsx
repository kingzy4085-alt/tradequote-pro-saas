import { notFound } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';
import { uuidSchema } from '@/lib/validation';
import ProposalEditor, { type Proposal } from './proposal-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Proposal · Scope Iron Pro' };

export default async function ProposalPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!uuidSchema.safeParse(params.id).success) notFound();
  const result = await getPageContext();
  if (result.status !== 'ok') notFound();
  const { ctx } = result;
  const mod = getModule('proposals')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const { data: canonical, error: canonicalError } = await ctx.supabase.from('proposal_headers').select('*').eq('id', params.id).maybeSingle();
  if (canonicalError) throw new Error('Could not load this proposal.');
  const { data: legacy, error: legacyError } = canonical
    ? { data: null, error: null }
    : await ctx.supabase.from(mod.table).select('*').eq('id', params.id).maybeSingle();
  if (legacyError) throw new Error('Could not load this proposal.');
  const isCanonical = !!canonical;
  const data = canonical
    ? {
        id: canonical.id,
        title: canonical.title,
        status: String(canonical.status).toLowerCase() === 'pending' ? 'Sent' : String(canonical.status).charAt(0).toUpperCase() + String(canonical.status).slice(1),
        notes: null,
        client_name: canonical.client_name ?? '',
        total_amount: canonical.total,
        valid_until: canonical.valid_until,
        scope_of_work: canonical.scope,
        terms: canonical.terms,
        project_id: null,
        estimate_id: canonical.estimate_id,
      }
    : legacy;
  if (!data) notFound();

  // Linked to a job is not the same as having made one: only a project made from this proposal locks it as accepted
  const { data: made, error: madeError } = await ctx.supabase.from('projects').select('id').eq('proposal_id', params.id).maybeSingle();
  if (madeError) throw new Error('Could not load this proposal.');

  return <ProposalEditor initial={data as Proposal} madeProject={!!made} statuses={mod.statuses} canWrite={ctx.canWrite && hasRank(ctx.role, mod.write)} canCreateProject={ctx.canWrite && hasRank(ctx.role, getModule('projects')!.write)} canonical={isCanonical} />;
}

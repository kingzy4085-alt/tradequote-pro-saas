import { notFound } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { env } from '@/lib/env';
import { getModule } from '@/lib/modules';
import { remindersEnabled, replyAddress } from '@/lib/proposal-follow-ups';
import { hasRank } from '@/lib/roles';
import { recordIdSchema } from '@/lib/validation';
import ProposalEditor, { type Proposal } from './proposal-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Proposal · Scope Iron Pro' };

export default async function ProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) notFound();
  const result = await getPageContext();
  if (result.status !== 'ok') notFound();
  const { ctx } = result;
  const mod = getModule('proposals')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const { data, error } = await ctx.supabase.from(mod.table).select('*').eq('id', resolvedParams.id).maybeSingle();
  if (error) throw new Error('Could not load this proposal.');
  if (!data) notFound();

  // Linked to a job is not the same as having made one: only a project made from this proposal locks it as accepted
  const { data: made, error: madeError } = await ctx.supabase.from('projects').select('id').eq('proposal_id', resolvedParams.id).maybeSingle();
  if (madeError) throw new Error('Could not load this proposal.');

  // Only fills in the email box, so a failed read leaves it blank rather than failing the page
  const clientId = (data as Proposal).client_id;
  const { data: client } = clientId ? await ctx.supabase.from('crm').select('email').eq('id', clientId).maybeSingle() : { data: null };

  // Shown beside the Email button. Null reminders: this database or server does not send any yet, so nothing is said about them.
  const [{ data: company }, reminders] = await Promise.all([ctx.supabase.from('companies').select('email').eq('id', ctx.company.id).maybeSingle(), env.proposalLinkSecret() ? remindersEnabled(ctx.supabase, ctx.company.id) : null]);

  return <ProposalEditor initial={data as Proposal} clientEmail={client?.email?.trim() ?? ''} replyTo={company ? replyAddress(company.email, ctx.user.email) : null} reminders={reminders} madeProject={!!made} statuses={mod.statuses} canWrite={ctx.canWrite && hasRank(ctx.role, mod.write)} canCreateProject={ctx.canWrite && hasRank(ctx.role, getModule('projects')!.write)} />;
}

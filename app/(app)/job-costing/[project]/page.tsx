import { notFound } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { loadRollup, type CostEntry } from '@/lib/job-cost';
import { getModule } from '@/lib/modules';
import { companyDate } from '@/lib/timecards';
import { hasRank } from '@/lib/roles';
import { recordIdSchema } from '@/lib/validation';
import JobEditor from './job-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Job Cost · Scope Iron Pro' };

export default async function JobCostPage({ params }: { params: Promise<{ project: string }> }) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.project).success) notFound();
  const result = await getPageContext();
  if (result.status !== 'ok') notFound();
  const { ctx } = result;
  const mod = getModule('job-costing')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const [[job], entries, approved] = await Promise.all([
    loadRollup(ctx.supabase, ctx.role, resolvedParams.project),
    ctx.supabase.from('job_cost_entries').select('id, project_id, category, description, amount, entry_date').eq('project_id', resolvedParams.project).order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(500),
    ctx.supabase.from('timecards').select('id').eq('project_id', resolvedParams.project).in('status', ['Approved', 'Exported']).limit(1000),
  ]);
  if (!job) notFound();
  if (entries.error) throw new Error('Could not load the costs on this job.');

  if (approved.error) throw new Error('Could not load the timecards on this job.');
  // Approved hours from a worker with no pay rate count as $0, which makes the margin look better than it is.
  // Pay is readable only through timecard_pay, which checks the caller's role.
  const ids = (approved.data ?? []).map((c) => c.id as string);
  const pay = ids.length ? await ctx.supabase.rpc('timecard_pay', { p_ids: ids }) : { data: [], error: null };
  if (pay.error) throw new Error('Could not load the labour cost on this job.');
  const unpriced = ((pay.data ?? []) as { hourly_cost: number | string | null }[]).filter((c) => Number(c.hourly_cost) === 0).length;

  return <JobEditor job={job} entries={(entries.data ?? []) as CostEntry[]} unpricedCards={unpriced} canEditRates={hasRank(ctx.role, getModule('employees')!.write)} today={companyDate(ctx.company.province)} canWrite={ctx.canWrite && hasRank(ctx.role, mod.write)} />;
}

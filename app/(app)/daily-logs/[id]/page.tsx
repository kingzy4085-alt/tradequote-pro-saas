import { notFound } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';
import { recordIdSchema } from '@/lib/validation';
import { statusChoices } from '@/lib/status-guards';
import DailyLogEditor, { type DailyLog } from './daily-log-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Daily Log · Scope Iron Pro' };

export default async function DailyLogPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) notFound();
  const result = await getPageContext();
  if (result.status !== 'ok') notFound();
  const { ctx } = result;
  const mod = getModule('daily-logs')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const { data: log } = await ctx.supabase.from(mod.table).select('*').eq('id', resolvedParams.id).maybeSingle();
  if (!log) notFound();

  return (
    <DailyLogEditor
      initial={log as DailyLog}
      statuses={statusChoices('daily-logs', String((log as { status?: unknown }).status ?? '')) ?? mod.statuses}
      canWrite={ctx.canWrite && hasRank(ctx.role, mod.write)}
      canReopen={ctx.canWrite && hasRank(ctx.role, 2)}
      canDelete={ctx.canWrite && hasRank(ctx.role, mod.remove)}
    />
  );
}

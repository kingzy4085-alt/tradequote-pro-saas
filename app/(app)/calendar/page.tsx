import { redirect } from 'next/navigation';
import { Alert, PageHeader } from '@/components/ui';
import { companyToday } from '@/lib/alerts';
import { parseCalendarParams, parseOnly, viewRange, visibleSources } from '@/lib/calendar';
import { PER_MODULE, loadCalendar } from '@/lib/calendar-feed';
import { getPageContext } from '@/lib/context';
import CalendarInteractiveView from './calendar-interactive-view';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Calendar · Scope Iron Pro' };

type Param = string | string[];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: Param; date?: Param; only?: Param }> }) {
  const params = await searchParams;
  const result = await getPageContext();
  if (result.status === 'signed-out') redirect('/login');
  if (result.status === 'no-company') redirect('/onboarding');
  const { ctx } = result;

  const today = companyToday(ctx.company.province);
  const { view, date } = parseCalendarParams(params, today);
  const { from, to } = viewRange(view, date);
  const sources = visibleSources(ctx.role);
  const only = parseOnly(params.only, sources);
  const { items, failed, cut } = await loadCalendar(ctx.supabase, only.length ? sources.filter((source) => only.includes(source.module)) : sources, from, to);

  return (
    <>
      <PageHeader title="Calendar" subtitle="Crew, jobs, due dates and field records in one place. Pick a day to see it all, or an item to open it." />
      {failed.length > 0 && (
        <div className="mb-6">
          <Alert>{failed.join(', ')} could not be loaded, so the calendar is missing them. Reload the page to try again.</Alert>
        </div>
      )}
      {cut.length > 0 && (
        <div className="mb-6">
          <Alert tone="info">
            Showing the first {PER_MODULE} records for {cut.join(', ')} in this range. The rest are on their own lists.
          </Alert>
        </div>
      )}
      <CalendarInteractiveView
        view={view}
        date={date}
        today={today}
        sources={sources}
        only={only}
        items={items}
        incomplete={failed.length > 0}
        role={ctx.role}
        canWrite={ctx.canWrite}
      />
    </>
  );
}

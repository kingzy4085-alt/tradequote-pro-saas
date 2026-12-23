import Link from 'next/link';
import { ButtonLink } from '@/components/ui';
import {
  CALENDAR_GROUPS,
  CALENDAR_VIEWS,
  WEEKDAYS,
  calendarHref,
  calendarSummary,
  dayLabel,
  daysBetween,
  itemTiming,
  itemsOnDay,
  monthWeeks,
  quickAdds,
  rangeLabel,
  shortDay,
  startOfMonth,
  stepDate,
  toggleOnly,
  viewRange,
  weekDays,
  type CalendarFilters,
  type CalendarGroup,
  type CalendarItem,
  type CalendarShow,
  type CalendarSummary,
  type CalendarSource,
  type CalendarView as View,
} from '@/lib/calendar';
import { getModule } from '@/lib/modules';
import type { Role } from '@/lib/roles';

// Colour per group. Every item also says what its date is, so colour is never the only cue.
const SWATCH: Record<CalendarGroup, string> = {
  'Crew and jobs': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'Work due': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Sales: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Money: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
  'Expiry dates': 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  'Field records': 'bg-slate-500/20 text-slate-200 border-slate-500/40',
};
const PLAIN = SWATCH['Field records'];

// Most items a month cell lists before it points at the day.
const PER_CELL = 3;

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500';
const TAP = `inline-flex items-center justify-center min-h-[48px] lg:min-h-0 rounded-lg border text-sm font-semibold ${FOCUS}`;
const NAV = `${TAP} px-4 py-2 border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200`;
const NAV_ON = `${TAP} px-4 py-2 border-amber-500 bg-amber-500 text-slate-950`;

const VIEW_LABEL: Record<View, string> = { month: 'Month', week: 'Week', day: 'Day', agenda: 'Agenda' };
const SHOW_LABEL: Record<CalendarShow, string> = { all: 'Everything', open: 'Still open', overdue: 'Overdue', today: 'Due today' };

export interface CalendarViewProps {
  view: View;
  date: string;
  today: string;
  /** Everything this person can see, filtered or not. */
  sources: CalendarSource[];
  /** Module slugs picked in the filter. Empty shows them all. */
  only: string[];
  items: CalendarItem[];
  /** Items in range after module/project/search filters, before the show filter. Defaults to items.length. */
  totalInRange?: number;
  summary?: CalendarSummary;
  /** Projects named by items in range, for the project filter. */
  projects?: { id: string; title: string; count: number }[];
  project?: string;
  show?: CalendarShow;
  q?: string;
  /** Some modules failed to load, so an empty view can't be called empty. */
  incomplete: boolean;
  role: Role;
  canWrite: boolean;
  onPickDay?: (day: string) => void;
}

type Sources = Map<string, CalendarSource>;
const bySourceKey = (sources: CalendarSource[]): Sources => new Map(sources.map((source) => [source.key, source]));

/** Every calendar link keeps the filters that are on, unless the link itself changes one. */
const href = (props: CalendarViewProps, view: View, date: string, only: readonly string[] = props.only, filters: CalendarFilters = {}) =>
  calendarHref(view, date, only, { project: props.project, show: props.show, q: props.q, ...filters });

function Toolbar(props: CalendarViewProps) {
  const { view, date, today, only } = props;
  const unit = view === 'day' ? 'day' : view === 'week' ? 'week' : 'month';
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(props, view, stepDate(view, date, -1))} className={NAV} aria-label={`Previous ${unit}`}>
          Previous
        </Link>
        <Link href={href(props, view, today)} className={NAV}>
          Today
        </Link>
        <Link href={href(props, view, stepDate(view, date, 1))} className={NAV} aria-label={`Next ${unit}`}>
          Next
        </Link>
      </div>
      <h2 className="order-first w-full text-lg font-semibold text-slate-100 lg:order-none lg:w-auto">{rangeLabel(view, date)}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2" role="group" aria-label="Calendar view">
          {CALENDAR_VIEWS.map((v) => (
            <Link key={v} href={href(props, v, date)} className={view === v ? NAV_ON : NAV} aria-current={view === v ? 'page' : undefined}>
              {VIEW_LABEL[v]}
            </Link>
          ))}
        </div>
        {/* A plain form, so a half-typed year doesn't send anyone to the year 2 */}
        <form action="/calendar" method="get" className="flex items-center gap-2">
          <input type="hidden" name="view" value={view} />
          {only.length > 0 && <input type="hidden" name="only" value={only.join(',')} />}
          {props.project && <input type="hidden" name="project" value={props.project} />}
          {props.show && props.show !== 'all' && <input type="hidden" name="show" value={props.show} />}
          {props.q && <input type="hidden" name="q" value={props.q} />}
          <input
            key={date}
            type="date"
            name="date"
            required
            defaultValue={date}
            aria-label="Go to a date"
            className="min-h-[48px] lg:min-h-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 [color-scheme:dark]"
          />
          <button type="submit" className={NAV}>
            Go
          </button>
        </form>
      </div>
    </div>
  );
}

function Filters(props: CalendarViewProps) {
  const { view, date, sources, only, items } = props;
  const moduleOf = new Map(sources.map((source) => [source.key, source.module]));
  const counts = new Map<string, number>();
  for (const item of items) {
    const slug = moduleOf.get(item.source);
    if (slug) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  return (
    <details className="group mb-4 rounded-xl border border-slate-800 bg-slate-900/40" open={only.length > 0 || !!props.project || (!!props.show && props.show !== 'all') || !!props.q}>
      <summary className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-3 px-4 py-2 text-sm font-semibold text-slate-200 ${FOCUS}`}>
        <span>
          Filter: {only.length ? only.map((slug) => getModule(slug)!.label).join(', ') : 'everything'}
          {props.project ? ` · ${props.projects?.find((p) => p.id === props.project)?.title ?? 'One project'}` : ''}
          {props.show && props.show !== 'all' ? ` · ${SHOW_LABEL[props.show]}` : ''}
          {props.q ? ` · “${props.q}”` : ''}
        </span>
        <span className="shrink-0 text-amber-400">
          <span className="group-open:hidden">Choose modules</span>
          <span className="hidden group-open:inline">Hide</span>
        </span>
      </summary>
      <div className="space-y-3 border-t border-slate-800 p-4">
        {(only.length > 0 || props.project || (props.show && props.show !== 'all') || props.q) && (
          <Link href={calendarHref(view, date)} className={NAV}>
            Clear all filters
          </Link>
        )}
        <div role="group" aria-label="Show" className="flex flex-wrap items-center gap-2">
          <span className="w-full text-xs font-semibold uppercase tracking-wide text-slate-400 lg:w-32">Show</span>
          {(Object.keys(SHOW_LABEL) as CalendarShow[]).map((show) => {
            const on = (props.show ?? 'all') === show;
            return (
              <Link key={show} href={href(props, view, date, only, { show })} aria-current={on ? 'true' : undefined} className={`${TAP} px-3 py-1.5 border-slate-700 bg-slate-800 text-slate-200 ${on ? 'ring-2 ring-amber-500' : ''}`}>
                {on ? '✓ ' : ''}
                {SHOW_LABEL[show]}
              </Link>
            );
          })}
        </div>
        {(props.projects?.length ?? 0) > 0 && (
          <div role="group" aria-label="Project" className="flex flex-wrap items-center gap-2">
            <span className="w-full text-xs font-semibold uppercase tracking-wide text-slate-400 lg:w-32">Project</span>
            {props.projects!.map((project) => {
              const on = props.project === project.id;
              return (
                <Link
                  key={project.id}
                  href={href(props, view, date, only, { project: on ? '' : project.id })}
                  aria-current={on ? 'true' : undefined}
                  className={`${TAP} px-3 py-1.5 ${SWATCH['Crew and jobs']} ${on ? 'ring-2 ring-amber-500' : ''}`}
                >
                  {on ? '✓ ' : ''}
                  {project.title} ({project.count})
                </Link>
              );
            })}
          </div>
        )}
        <form action="/calendar" method="get" className="flex flex-wrap items-center gap-2" role="search">
          <input type="hidden" name="view" value={view} />
          <input type="hidden" name="date" value={date} />
          {only.length > 0 && <input type="hidden" name="only" value={only.join(',')} />}
          {props.project && <input type="hidden" name="project" value={props.project} />}
          {props.show && props.show !== 'all' && <input type="hidden" name="show" value={props.show} />}
          <label className="w-full text-xs font-semibold uppercase tracking-wide text-slate-400 lg:w-32" htmlFor="calendar-q">
            Search
          </label>
          <input
            id="calendar-q"
            key={props.q ?? ''}
            type="search"
            name="q"
            defaultValue={props.q ?? ''}
            placeholder="Title, person, project…"
            className="min-h-[48px] min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 lg:min-h-0"
          />
          <button type="submit" className={NAV}>
            Search
          </button>
          {props.q && (
            <Link href={href(props, view, date, only, { q: '' })} className={NAV}>
              Clear search
            </Link>
          )}
        </form>
        {CALENDAR_GROUPS.map((group) => {
          const slugs = [...new Set(sources.filter((source) => source.group === group).map((source) => source.module))];
          if (slugs.length === 0) return null;
          return (
            <div key={group} role="group" aria-label={group} className="flex flex-wrap items-center gap-2">
              <span className="w-full text-xs font-semibold uppercase tracking-wide text-slate-400 lg:w-32">{group}</span>
              {slugs.map((slug) => {
                const on = only.includes(slug);
                const count = counts.get(slug) ?? 0;
                return (
                  <Link
                    key={slug}
                    href={href(props, view, date, toggleOnly(only, slug))}
                    aria-current={on ? 'true' : undefined}
                    className={`${TAP} px-3 py-1.5 ${SWATCH[group]} ${on ? 'ring-2 ring-amber-500' : ''}`}
                  >
                    {on ? '✓ ' : ''}
                    {getModule(slug)!.label}
                    {count > 0 ? ` (${count})` : ''}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
    </details>
  );
}

/** What needs attention in this range. Tapping a count filters to it; counts never claim dates outside the range. */
function Summary(props: CalendarViewProps) {
  const summary = props.summary ?? calendarSummary(props.items, props.sources, props.today);
  if (summary.overdue === 0 && summary.today === 0 && summary.next7 === 0 && (!props.show || props.show === 'all')) return null;
  const chip = (show: CalendarShow, label: string, tone: string) => (
    <Link
      href={href(props, props.view, props.date, props.only, { show: props.show === show ? 'all' : show })}
      aria-current={props.show === show ? 'true' : undefined}
      className={`${TAP} px-3 py-1.5 ${tone} ${props.show === show ? 'ring-2 ring-amber-500' : ''}`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Needs attention in this range">
      {summary.overdue > 0 && chip('overdue', `${summary.overdue} overdue in this range`, 'border-red-500/40 bg-red-500/15 text-red-200')}
      {summary.today > 0 && chip('today', `${summary.today} due today`, 'border-amber-500/40 bg-amber-500/15 text-amber-200')}
      {summary.next7 > 0 && <span className="inline-flex min-h-[48px] items-center rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-semibold text-slate-300 lg:min-h-0">{summary.next7} in the next 7 days</span>}
      {props.show && props.show !== 'all' && (
        <Link href={href(props, props.view, props.date, props.only, { show: 'all' })} className={NAV}>
          Show everything
        </Link>
      )}
    </div>
  );
}

/** One item in full: what the date is, its span, its name and its status. */
export function ItemRow({ item, source, today }: { item: CalendarItem; source?: CalendarSource; today?: string }) {
  const timing = today ? itemTiming(item, source, today) : null;
  const meta = [item.projectTitle && item.projectTitle !== item.title ? item.projectTitle : null, item.person, item.status || null].filter(Boolean).join(' · ');
  return (
    <Link
      href={item.href}
      className={`flex min-h-[48px] flex-col justify-center rounded-lg border px-3 py-2 hover:brightness-125 ${FOCUS} ${source ? SWATCH[source.group] : PLAIN} ${timing?.kind === 'overdue' ? 'ring-1 ring-red-500/60' : ''}`}
    >
      <span className="text-xs font-semibold uppercase tracking-wide">
        {source?.label ?? 'Item'}
        {item.end !== item.start ? ` · ${shortDay(item.start)} to ${shortDay(item.end)}` : ''}
        {timing?.label && (
          <span className={timing.kind === 'overdue' ? 'text-red-300' : timing.kind === 'today' ? 'text-amber-300' : 'text-slate-300'}> · {timing.label}</span>
        )}
      </span>
      <span className={`break-words text-sm text-slate-100 ${item.done ? 'line-through opacity-70' : ''}`}>{item.title}</span>
      {meta && <span className="break-words text-xs text-slate-400">{meta}</span>}
    </Link>
  );
}

function Chip({ item, source, today }: { item: CalendarItem; source?: CalendarSource; today: string }) {
  const label = source?.label ?? 'Item';
  const timing = itemTiming(item, source, today);
  return (
    <Link
      href={item.href}
      title={`${label}: ${item.title}${item.status ? ` (${item.status})` : ''}${timing.label ? ` — ${timing.label}` : ''}`}
      className={`block rounded border px-1.5 py-1 text-xs hover:brightness-125 ${source ? SWATCH[source.group] : PLAIN} ${item.done ? 'opacity-60' : ''} ${timing.kind === 'overdue' ? 'ring-1 ring-red-500/60' : ''}`}
    >
      <span className="line-clamp-2 break-words">
        <span className="font-semibold">{source?.short ?? label}:</span> <span className={item.done ? 'line-through' : undefined}>{item.title}</span>
        {timing.kind === 'overdue' && <span className="font-semibold text-red-300"> · {timing.label}</span>}
      </span>
    </Link>
  );
}

/** Days across, items listed in each on a desk. On a phone a day shows its count, and tapping it opens the list. */
function Grid({ view, date, today, sources, items, onPickDay }: CalendarViewProps) {
  const weeks = view === 'week' ? [weekDays(date)] : monthWeeks(date);
  const month = startOfMonth(date).slice(0, 7);
  const byKey = bySourceKey(sources);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-800">
      <div className="grid grid-cols-7 border-b border-slate-800 bg-slate-900">
        {WEEKDAYS.map((name) => (
          <div key={name} className="px-1 py-2 text-center text-xs font-semibold text-slate-400 lg:px-2 lg:text-left">
            {name}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} className="grid grid-cols-7 border-b border-slate-800 last:border-b-0">
          {week.map((day) => {
            const all = itemsOnDay(items, day, today);
            const shown = view === 'week' ? all : all.slice(0, PER_CELL);
            const outside = view === 'month' && day.slice(0, 7) !== month;
            const isToday = day === today;
            const overdue = all.filter((item) => itemTiming(item, byKey.get(item.source), today).kind === 'overdue').length;
            return (
              <div key={day} className={`min-w-0 border-r border-slate-800 last:border-r-0 lg:p-1.5 ${view === 'week' ? 'lg:min-h-[320px]' : 'lg:min-h-[120px]'} ${outside ? 'bg-slate-950/60' : 'bg-slate-900/40'}`}>
                <button
                  type="button"
                  onClick={() => onPickDay?.(day)}
                  aria-haspopup="dialog"
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${dayLabel(day)}${isToday ? ', today' : ''}, ${all.length === 1 ? '1 item' : `${all.length} items`}${overdue ? `, ${overdue} overdue` : ''}`}
                  className={`flex min-h-[56px] w-full flex-col items-center justify-center gap-1 rounded text-xs hover:bg-slate-800 lg:mb-1 lg:min-h-0 lg:flex-row lg:justify-start lg:py-0.5 ${FOCUS}`}
                >
                  <span className={`rounded px-1.5 py-0.5 ${isToday ? 'bg-amber-500 font-bold text-slate-950' : outside ? 'text-slate-500' : 'font-semibold text-slate-300'}`}>
                    <span className="lg:hidden">{Number(day.slice(8))}</span>
                    <span className="hidden lg:inline">{day.endsWith('-01') || view === 'week' ? shortDay(day) : Number(day.slice(8))}</span>
                  </span>
                  {isToday && <span className="hidden font-semibold text-amber-400 lg:inline">Today</span>}
                  <span className={`rounded-full px-1.5 font-semibold lg:hidden ${overdue ? 'bg-red-500/80 text-white' : all.length ? 'bg-slate-700 text-slate-100' : 'invisible'}`}>{all.length}</span>
                </button>
                <div className="hidden space-y-1 lg:block">
                  {shown.map((item) => (
                    <Chip key={item.key} item={item} source={byKey.get(item.source)} today={today} />
                  ))}
                  {all.length > shown.length && (
                    <button type="button" onClick={() => onPickDay?.(day)} aria-haspopup="dialog" className={`block min-h-[48px] w-full rounded px-1.5 py-1 text-left text-xs font-semibold text-amber-400 hover:text-amber-300 lg:min-h-0 ${FOCUS}`}>
                      + {all.length - shown.length} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function DayList({ days, today, sources, items, onPickDay, canWrite }: { days: string[]; today: string; sources: CalendarSource[]; items: CalendarItem[]; onPickDay?: (day: string) => void; canWrite?: boolean }) {
  const byKey = bySourceKey(sources);
  return (
    <div className="space-y-4">
      {days.map((day) => {
        const all = itemsOnDay(items, day, today);
        const overdue = all.filter((item) => itemTiming(item, byKey.get(item.source), today).kind === 'overdue').length;
        return (
          <section key={day} aria-label={dayLabel(day)}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className={`text-sm font-semibold ${day === today ? 'text-amber-400' : 'text-slate-300'}`}>
                {dayLabel(day)}
                {day === today ? ' · Today' : ''}
                {all.length > 0 && <span className="font-normal text-slate-400"> · {all.length === 1 ? '1 item' : `${all.length} items`}</span>}
                {overdue > 0 && <span className="text-red-300"> · {overdue} overdue</span>}
              </h3>
              {canWrite && onPickDay && (
                <button type="button" onClick={() => onPickDay(day)} aria-haspopup="dialog" aria-label={`Add to ${dayLabel(day)}`} className={`${NAV} px-3`}>
                  + Add
                </button>
              )}
            </div>
            {all.length === 0 ? (
              <p className="text-sm text-slate-400">Nothing scheduled.</p>
            ) : (
              <ul className="space-y-2">
                {all.map((item) => (
                  <li key={item.key}>
                    <ItemRow item={item} source={byKey.get(item.source)} today={today} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Empty(props: CalendarViewProps) {
  const { view, date, only, role, canWrite } = props;
  const filteredOut = (props.totalInRange ?? 0) > 0;
  const anyFilter = only.length > 0 || !!props.project || (!!props.show && props.show !== 'all') || !!props.q;
  return (
    <div role="status" className="mb-4 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
      <p className="text-base font-semibold text-slate-100">
        {filteredOut
          ? `Nothing matches these filters for ${rangeLabel(view, date)}`
          : only.length
            ? `Nothing from ${only.map((slug) => getModule(slug)!.label).join(', ')} for ${rangeLabel(view, date)}`
            : `Nothing dated yet for ${rangeLabel(view, date)}`}
      </p>
      <p className="mt-1 text-sm text-slate-400">
        {filteredOut
          ? `${props.totalInRange} ${props.totalInRange === 1 ? 'item is' : 'items are'} in this range before the show filter. Clear the filters to see ${props.totalInRange === 1 ? 'it' : 'them'}.`
          : only.length
            ? 'Other modules may have dates here.'
            : 'The calendar fills itself from the dates on your records: job start and end, crew bookings, tasks, inspections, due dates, expiries and field records.'}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {anyFilter && (
          <ButtonLink href={calendarHref(view, date)} variant="secondary" size="sm">
            Clear all filters
          </ButtonLink>
        )}
        {quickAdds(role, canWrite, date).map((add) => (
          <ButtonLink key={add.href} href={add.href} variant="secondary" size="sm">
            {add.label}
          </ButtonLink>
        ))}
      </div>
    </div>
  );
}

export default function CalendarView(props: CalendarViewProps) {
  const { view, date, today, sources, items, incomplete } = props;
  const empty = items.length === 0 && !incomplete;
  const { from, to } = viewRange(view, date);
  return (
    <>
      <Toolbar {...props} />
      <Summary {...props} />
      <Filters {...props} />
      {empty && <Empty {...props} />}
      {view === 'month' && <Grid {...props} />}
      {view === 'week' && (
        <>
          <div className="hidden lg:block">
            <Grid {...props} />
          </div>
          <div className="lg:hidden">
            <DayList days={weekDays(date)} today={today} sources={sources} items={items} onPickDay={props.onPickDay} canWrite={props.canWrite} />
          </div>
        </>
      )}
      {view === 'day' && (
        <>
          <DayList days={[date]} today={today} sources={sources} items={items} onPickDay={props.onPickDay} canWrite={props.canWrite} />
          {props.canWrite && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-4" aria-label="Quick add">
              {quickAdds(props.role, props.canWrite, date).map((add) => (
                <ButtonLink key={add.href} href={add.href} variant="secondary" size="sm">
                  {add.label}
                </ButtonLink>
              ))}
            </div>
          )}
        </>
      )}
      {view === 'agenda' && <DayList days={daysBetween(from, to).filter((day) => itemsOnDay(items, day, today).length > 0)} today={today} sources={sources} items={items} onPickDay={props.onPickDay} canWrite={props.canWrite} />}
    </>
  );
}

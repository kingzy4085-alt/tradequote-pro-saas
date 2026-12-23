// The schedule calendar's pure logic: date math on plain YYYY-MM-DD strings and turning
// rows into calendar items. Every date is handled as a UTC midnight so nothing drifts a
// day in any time zone or across a clock change. No database, safe to import anywhere.
import { getModule } from '@/lib/modules';
import { hasRank, type Role } from '@/lib/roles';
import { hitHref } from '@/lib/search';

export const CALENDAR_VIEWS = ['month', 'week', 'day', 'agenda'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

const DAY_MS = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');
const parts = (date: string) => date.split('-').map(Number) as [number, number, number];
const toUtc = (date: string) => {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** A real calendar day written YYYY-MM-DD. 2026-02-30 is not one. */
export function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtc(toUtc(value)) === value;
}

/** The date part of a date or timestamp column, or null. */
export function dateOnly(value: unknown): string | null {
  const day = typeof value === 'string' ? value.slice(0, 10) : null;
  return isDate(day) ? day : null;
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** 0 is Sunday. */
export function weekday(date: string): number {
  return new Date(toUtc(date)).getUTCDay();
}

/** Weeks run Sunday to Saturday. */
export function startOfWeek(date: string): string {
  return addDays(date, -weekday(date));
}

export function startOfMonth(date: string): string {
  return `${date.slice(0, 8)}01`;
}

/** Same day in another month, pulled back to that month's last day when it is shorter. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(Math.min(d, daysInMonth(year, month)))}`;
}

export function weekDays(date: string): string[] {
  const start = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Every week that touches the month, each a full Sunday to Saturday. */
export function monthWeeks(date: string): string[][] {
  const [y, m] = parts(date);
  const first = startOfMonth(date);
  const last = `${first.slice(0, 8)}${pad(daysInMonth(y, m))}`;
  const weeks: string[][] = [];
  for (let day = startOfWeek(first); day <= last; day = addDays(day, 7)) weeks.push(weekDays(day));
  return weeks;
}

/** First and last day the view shows, inclusive. */
export function viewRange(view: CalendarView, date: string): { from: string; to: string } {
  if (view === 'day') return { from: date, to: date };
  if (view === 'week') return { from: startOfWeek(date), to: addDays(startOfWeek(date), 6) };
  const weeks = monthWeeks(date);
  if (view === 'agenda') return { from: startOfMonth(date), to: addDays(startOfMonth(addMonths(date, 1)), -1) };
  return { from: weeks[0][0], to: weeks[weeks.length - 1][6] };
}

/** Every day from one to the other, inclusive. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** One step back (-1) or forward (1): a week, or a month for the month and agenda views. */
export function stepDate(view: CalendarView, date: string, direction: 1 | -1): string {
  return view === 'day' ? addDays(date, direction) : view === 'week' ? addDays(date, 7 * direction) : addMonths(date, direction);
}

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

/** Reads ?view= and ?date= from the URL. Anything missing or malformed falls back to this month and today. */
export function parseCalendarParams(params: { view?: Param; date?: Param }, today: string): { view: CalendarView; date: string } {
  const view = first(params.view);
  const date = first(params.date);
  return { view: CALENDAR_VIEWS.find((v) => v === view) ?? 'month', date: isDate(date) ? date : today };
}

/** Reads ?only=tasks,invoices: the modules picked in the filter, of the ones this person can see. Empty means all of them. */
export function parseOnly(only: Param, sources: CalendarSource[]): string[] {
  const asked = (first(only) ?? '').split(',');
  return [...new Set(sources.map((source) => source.module))].filter((slug) => asked.includes(slug));
}

export const CALENDAR_SHOWS = ['all', 'open', 'overdue', 'today'] as const;
export type CalendarShow = (typeof CALENDAR_SHOWS)[number];

export interface CalendarFilters {
  /** Project id picked in the filter, or '' for every project. */
  project?: string;
  show?: CalendarShow;
  /** Free text matched against title, person, project, status and source label. */
  q?: string;
}

export function parseShow(show: Param): CalendarShow {
  const value = first(show);
  return CALENDAR_SHOWS.find((s) => s === value) ?? 'all';
}

/** A project id from the URL, or '' — anything that is not a uuid filters nothing. */
export function parseProject(project: Param): string {
  const value = first(project) ?? '';
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : '';
}

export function parseQuery(q: Param): string {
  return (first(q) ?? '').trim().slice(0, 80);
}

export function calendarHref(view: CalendarView, date: string, only: readonly string[] = [], filters: CalendarFilters = {}): string {
  let href = `/calendar?view=${view}&date=${date}`;
  if (only.length) href += `&only=${only.join(',')}`;
  if (filters.project) href += `&project=${filters.project}`;
  if (filters.show && filters.show !== 'all') href += `&show=${filters.show}`;
  if (filters.q) href += `&q=${encodeURIComponent(filters.q)}`;
  return href;
}

/** The filter after a module is tapped: added if it was off, removed if it was on. */
export function toggleOnly(only: readonly string[], slug: string): string[] {
  return only.includes(slug) ? only.filter((s) => s !== slug) : [...only, slug];
}

/** "Nov 8" */
export function shortDay(date: string): string {
  const [, m, d] = parts(date);
  return `${MONTHS[m - 1].slice(0, 3)} ${d}`;
}

/** "Sun, Nov 8" */
export function dayLabel(date: string): string {
  return `${WEEKDAYS[weekday(date)]}, ${shortDay(date)}`;
}

/** "November 2026" for a month or agenda, "Nov 8 to Nov 14, 2026" for a week. */
export function rangeLabel(view: CalendarView, date: string): string {
  if (view === 'day') return `${dayLabel(date)}, ${parts(date)[0]}`;
  if (view !== 'week') return `${MONTHS[parts(date)[1] - 1]} ${parts(date)[0]}`;
  const { from, to } = viewRange('week', date);
  const fromYear = from.slice(0, 4);
  const toYear = to.slice(0, 4);
  return `${shortDay(from)}${fromYear === toYear ? '' : `, ${fromYear}`} to ${shortDay(to)}, ${toYear}`;
}

export const CALENDAR_GROUPS = ['Crew and jobs', 'Work due', 'Sales', 'Money', 'Expiry dates', 'Field records'] as const;
export type CalendarGroup = (typeof CALENDAR_GROUPS)[number];

export interface CalendarSource {
  key: string;
  /** Module slug in lib/modules.ts. Its read rank decides who sees the source. */
  module: string;
  /** Decides the colour and where the module sits in the filter. */
  group: CalendarGroup;
  /** What the date is, in words. */
  label: string;
  /** Prefix on every item, so the colour is never the only cue. */
  short: string;
  /** Date column the item sits on. */
  start: string;
  /** With an end column the item runs over every day from start to end. */
  end?: string;
  /** Records on these statuses stay off the calendar. */
  skipStatuses?: string[];
  /** Records on these statuses are finished: still shown, but crossed out. */
  doneStatuses?: string[];
  /** Word for a date that has passed while the record is still open, e.g. Overdue, Expired. No word, no overdue flag: field records are history, not deadlines. */
  overdueWord?: string;
  /** Only these statuses can be overdue (a draft invoice is not overdue, a sent one is). Omitted means any status that is not done or skipped. */
  overdueStatuses?: string[];
  /** What to say when the date is today. Defaults to "Due today" for deadline sources. */
  todayWord?: string;
  /** Column naming who it belongs to (assignee, crew lead…), shown on the item and matched by search. Never a contact column. */
  personField?: string;
}

export const CALENDAR_SOURCES: CalendarSource[] = [
  { key: 'crew', module: 'crew-schedule', group: 'Crew and jobs', label: 'Crew booking', short: 'Crew', start: 'start_date', end: 'end_date', skipStatuses: ['Cancelled'], doneStatuses: ['Complete'], overdueWord: 'Not marked complete', overdueStatuses: ['Scheduled', 'On Site'], todayWord: 'Booked today' },
  { key: 'project-start', module: 'projects', group: 'Crew and jobs', label: 'Project start', short: 'Start', start: 'start_date', todayWord: 'Starts today' },
  // The revised date, so an approved change order that adds days moves the end. The database keeps it filled from end_date.
  { key: 'project-end', module: 'projects', group: 'Crew and jobs', label: 'Project end', short: 'End', start: 'revised_end_date', doneStatuses: ['Complete'], overdueWord: 'Past end date', overdueStatuses: ['Active'], todayWord: 'Ends today' },

  { key: 'inspection', module: 'inspections', group: 'Work due', label: 'Inspection', short: 'Inspect', start: 'inspection_date', doneStatuses: ['Passed'], overdueWord: 'Result needed', overdueStatuses: ['Scheduled'], personField: 'inspector' },
  { key: 'task', module: 'tasks', group: 'Work due', label: 'Task due', short: 'Task', start: 'due_date', doneStatuses: ['Done'], overdueWord: 'Overdue', overdueStatuses: ['To Do', 'In Progress'], personField: 'assigned_to' },
  { key: 'punch', module: 'punch-list', group: 'Work due', label: 'Punch item due', short: 'Punch', start: 'due_date', doneStatuses: ['Closed'], overdueWord: 'Overdue', overdueStatuses: ['Open', 'In Progress', 'Ready for Review'], personField: 'assigned_trade' },
  { key: 'rfi', module: 'rfis', group: 'Work due', label: 'RFI answer due', short: 'RFI', start: 'due_date', doneStatuses: ['Answered', 'Closed'], overdueWord: 'Overdue', overdueStatuses: ['Open'], personField: 'assignee' },
  { key: 'maintenance', module: 'maintenance', group: 'Work due', label: 'Maintenance due', short: 'Service', start: 'due_date', doneStatuses: ['Complete'], overdueWord: 'Overdue', overdueStatuses: ['Scheduled', 'In Progress'] },
  { key: 'fleet', module: 'fleet', group: 'Work due', label: 'Vehicle service due', short: 'Vehicle', start: 'next_service_date', skipStatuses: ['Out of Service'], overdueWord: 'Service overdue', overdueStatuses: ['Operational', 'Service Due'] },
  { key: 'rental', module: 'equipment-rentals', group: 'Work due', label: 'Rental off-rent date', short: 'Off rent', start: 'off_rent_date', doneStatuses: ['Called Off', 'Returned'], overdueWord: 'Past off-rent', overdueStatuses: ['On Rent'] },
  // Only a tool that is out has a date that still means anything
  { key: 'tool', module: 'tool-crib', group: 'Work due', label: 'Tool due back', short: 'Tool', start: 'due_back', skipStatuses: ['Available', 'Out for Calibration', 'Lost', 'In Repair', 'Retired'], overdueWord: 'Late', overdueStatuses: ['Checked Out'], personField: 'assigned_to' },

  { key: 'bid', module: 'estimates', group: 'Sales', label: 'Bid due', short: 'Bid', start: 'bid_due', doneStatuses: ['Won', 'Lost'], overdueWord: 'Past bid date', overdueStatuses: ['Draft', 'Submitted'] },
  { key: 'proposal', module: 'proposals', group: 'Sales', label: 'Proposal prices expire', short: 'Expires', start: 'valid_until', doneStatuses: ['Accepted', 'Declined'], overdueWord: 'Lapsed', overdueStatuses: ['Sent'] },
  { key: 'rfq', module: 'rfq', group: 'Sales', label: 'Supplier quote due', short: 'Quote', start: 'deadline', doneStatuses: ['Quoted', 'Awarded', 'Closed'], overdueWord: 'Late', overdueStatuses: ['Sent'] },
  { key: 'rfp', module: 'rfp', group: 'Sales', label: 'Bid opportunity closes', short: 'Closes', start: 'closing_date', doneStatuses: ['Submitted', 'Won', 'Lost', 'No Bid'], overdueWord: 'Closed', overdueStatuses: ['Reviewing', 'Bidding'] },

  { key: 'invoice', module: 'invoices', group: 'Money', label: 'Invoice due', short: 'Invoice', start: 'due_date', skipStatuses: ['Void'], doneStatuses: ['Paid'], overdueWord: 'Overdue', overdueStatuses: ['Sent', 'Overdue'] },
  // Holdback is still owed after the rest of a bill is paid, so Paid doesn't finish it
  { key: 'draw-holdback', module: 'progress-billing', group: 'Money', label: 'Holdback release', short: 'Holdback', start: 'holdback_release_date', overdueWord: 'Release date passed', overdueStatuses: ['Invoiced', 'Paid'] },
  { key: 'invoice-holdback', module: 'invoices', group: 'Money', label: 'Holdback release', short: 'Holdback', start: 'holdback_release_date', skipStatuses: ['Void'], overdueWord: 'Release date passed', overdueStatuses: ['Sent', 'Overdue', 'Paid'] },
  { key: 'payable', module: 'payables', group: 'Money', label: 'Bill due', short: 'Bill', start: 'due_date', doneStatuses: ['Paid'], overdueWord: 'Overdue', overdueStatuses: ['To Approve', 'Approved'] },
  { key: 'po', module: 'purchase-orders', group: 'Money', label: 'Material needed on site', short: 'Material', start: 'required_date', doneStatuses: ['Received', 'Closed'], overdueWord: 'Late', overdueStatuses: ['Issued', 'Partially Received'] },

  { key: 'sub-liability', module: 'sub-compliance', group: 'Expiry dates', label: 'Sub liability insurance expires', short: 'Insurance', start: 'liability_expiry', overdueWord: 'Expired' },
  { key: 'sub-wcb', module: 'sub-compliance', group: 'Expiry dates', label: 'Sub WCB clearance expires', short: 'WCB', start: 'wcb_clearance_expiry', overdueWord: 'Expired' },
  { key: 'vendor-insurance', module: 'vendors', group: 'Expiry dates', label: 'Vendor insurance expires', short: 'Insurance', start: 'insurance_expiry', overdueWord: 'Expired', overdueStatuses: ['Preferred', 'Approved'] },
  { key: 'vendor-wcb', module: 'vendors', group: 'Expiry dates', label: 'Vendor WCB clearance expires', short: 'WCB', start: 'wcb_clearance_expiry', overdueWord: 'Expired', overdueStatuses: ['Preferred', 'Approved'] },
  { key: 'ticket', module: 'employees', group: 'Expiry dates', label: 'Employee ticket expires', short: 'Ticket', start: 'ticket_expiry', skipStatuses: ['Terminated'], overdueWord: 'Expired', overdueStatuses: ['Active'] },
  { key: 'warranty', module: 'warranty', group: 'Expiry dates', label: 'Warranty ends', short: 'Warranty', start: 'expiry_date', doneStatuses: ['Claimed'], overdueWord: 'Expired', overdueStatuses: ['Active', 'Expiring'] },
  { key: 'vault', module: 'site-vault', group: 'Expiry dates', label: 'Vault document expires', short: 'Document', start: 'expiry_date', overdueWord: 'Expired', overdueStatuses: ['Secure', 'Expired'] },

  { key: 'timecard', module: 'timecards', group: 'Field records', label: 'Timecard', short: 'Time', start: 'work_date', personField: 'employee_name' },
  { key: 'daily-log', module: 'daily-logs', group: 'Field records', label: 'Daily log', short: 'Log', start: 'log_date', doneStatuses: ['Reviewed'], personField: 'crew_lead' },
  { key: 'tailgate', module: 'tailgate-logs', group: 'Field records', label: 'Tailgate meeting', short: 'Tailgate', start: 'meeting_date', doneStatuses: ['Completed'] },
  { key: 'safety-inspection', module: 'safety-inspections', group: 'Field records', label: 'Safety inspection', short: 'Safety', start: 'record_date', doneStatuses: ['Signed Off'] },
  { key: 'incident', module: 'safety-logs', group: 'Field records', label: 'Safety incident', short: 'Incident', start: 'incident_date', doneStatuses: ['Resolved'] },
  { key: 'loto', module: 'loto-permits', group: 'Field records', label: 'LOTO permit', short: 'LOTO', start: 'record_date', doneStatuses: ['Released'] },
];

/** The sources whose module this role may read. */
export function visibleSources(role: Role): CalendarSource[] {
  return CALENDAR_SOURCES.filter((source) => {
    const mod = getModule(source.module);
    return !!mod && hasRank(role, mod.read);
  });
}

export interface QuickAdd {
  label: string;
  href: string;
}

const QUICK_ADD: [slug: string, label: string][] = [
  ['crew-schedule', 'Book crew'],
  ['tasks', 'Add task'],
  ['inspections', 'Book inspection'],
  ['daily-logs', 'Daily log'],
  ['tailgate-logs', 'Tailgate'],
  ['punch-list', 'Punch item'],
];

/** Links that open a module's own "new" form with the day filled in, for people who can save one. */
export function quickAdds(role: Role, canWrite: boolean, day: string): QuickAdd[] {
  if (!canWrite) return [];
  return QUICK_ADD.filter(([slug]) => hasRank(role, getModule(slug)!.write)).map(([slug, label]) => ({ label, href: `/${slug}?new=1&date=${day}` }));
}

/** The fields a new record gets when the calendar opens its form for a day. Anything but a real day fills nothing. */
export function newRecordFill(slug: string, day: unknown): Record<string, string> {
  const source = QUICK_ADD.some(([s]) => s === slug) ? CALENDAR_SOURCES.find((x) => x.module === slug) : undefined;
  if (!source || !isDate(day)) return {};
  // A crew booking picked from one day starts and ends that day until it is stretched on the form
  return source.end ? { [source.start]: day, [source.end]: day } : { [source.start]: day };
}

export interface CalendarItem {
  /** Unique on the page. */
  key: string;
  source: string;
  title: string;
  status: string;
  /** Finished, so it's shown crossed out. */
  done: boolean;
  start: string;
  /** Same as start for a one-day item. */
  end: string;
  href: string;
  /** The job it belongs to, when the record names one. A project's own items name themselves. */
  projectId: string | null;
  /** The project's name, filled in by the feed when this person may read projects. */
  projectTitle: string | null;
  /** Who it belongs to (assignee, crew lead…), when the record names someone. */
  person: string | null;
}

/** One item per row that has the source's date. An end before the start is treated as a one-day item. */
export function toItems(source: CalendarSource, rows: Record<string, unknown>[]): CalendarItem[] {
  const items: CalendarItem[] = [];
  for (const row of rows) {
    const start = dateOnly(row[source.start]);
    const id = typeof row.id === 'string' ? row.id : '';
    const status = typeof row.status === 'string' ? row.status : '';
    if (!start || !id || source.skipStatuses?.includes(status)) continue;
    const end = source.end ? dateOnly(row[source.end]) : null;
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const projectId = source.module === 'projects' ? id : typeof row.project_id === 'string' && row.project_id ? row.project_id : null;
    const person = source.personField && typeof row[source.personField] === 'string' ? (row[source.personField] as string).trim() : '';
    items.push({
      key: `${source.key}:${id}`,
      source: source.key,
      title: title || 'Untitled',
      status,
      done: !!source.doneStatuses?.includes(status),
      start,
      end: end && end > start ? end : start,
      href: hitHref(source.module, id, title),
      projectId,
      projectTitle: source.module === 'projects' ? title || null : null,
      person: person || null,
    });
  }
  return items;
}

const sourceOrder = (key: string) => CALENDAR_SOURCES.findIndex((source) => source.key === key);

const TIMING_RANK: Record<ItemTimingKind, number> = { overdue: 0, today: 1, soon: 2, upcoming: 3, past: 4, done: 5 };

/** What falls on a day: overdue first when today is known, then source order and name. */
export function itemsOnDay(items: CalendarItem[], day: string, today?: string): CalendarItem[] {
  const rank = (item: CalendarItem) => (today ? TIMING_RANK[itemTiming(item, CALENDAR_SOURCES[sourceOrder(item.source)], today).kind] : 0);
  return items
    .filter((item) => item.start <= day && day <= item.end)
    .sort((a, b) => rank(a) - rank(b) || sourceOrder(a.source) - sourceOrder(b.source) || a.title.localeCompare(b.title));
}

/** Whole days from one day to another: positive when `to` is later. Plain-date math, so no time zone can shift it. */
export function daysApart(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export type ItemTimingKind = 'done' | 'overdue' | 'today' | 'soon' | 'past' | 'upcoming';
export interface ItemTiming {
  kind: ItemTimingKind;
  /** "Overdue by 3 days", "Due today", "Tomorrow"… or null when there is nothing to flag. */
  label: string | null;
}

/**
 * Where an item sits against today. Only deadline sources can be overdue, and only on the
 * statuses the alert rules count (a draft invoice past its date is not overdue; a sent one is).
 * `today` is the company's own day (America/Regina for Saskatchewan), never the UTC date.
 */
export function itemTiming(item: CalendarItem, source: CalendarSource | undefined, today: string): ItemTiming {
  if (item.done) return { kind: 'done', label: null };
  const canBeOverdue = !!source?.overdueWord && (!source.overdueStatuses || source.overdueStatuses.includes(item.status));
  if (canBeOverdue && item.end < today) {
    const days = daysApart(item.end, today);
    const ago = days === 1 ? '1 day ago' : `${days} days ago`;
    return { kind: 'overdue', label: source!.overdueWord === 'Overdue' ? `Overdue by ${days === 1 ? '1 day' : `${days} days`}` : `${source!.overdueWord} · ${ago}` };
  }
  if (item.start <= today && today <= item.end) {
    const label = source?.todayWord ?? (source?.overdueWord ? 'Due today' : null);
    return { kind: 'today', label };
  }
  if (item.end < today) return { kind: 'past', label: null };
  const until = daysApart(today, item.start);
  if (source?.overdueWord && until <= 7) return { kind: 'soon', label: until === 1 ? 'Tomorrow' : `In ${until} days` };
  return { kind: 'upcoming', label: null };
}

export interface CalendarSummary {
  total: number;
  overdue: number;
  /** Open deadline or booking items that land on today. */
  today: number;
  /** Open deadline items starting in the next 7 days, not counting today. */
  next7: number;
  open: number;
}

/** Counts over the items actually loaded for this range — never a claim about dates outside it. */
export function calendarSummary(items: CalendarItem[], sources: CalendarSource[], today: string): CalendarSummary {
  const byKey = new Map(sources.map((source) => [source.key, source]));
  const summary: CalendarSummary = { total: items.length, overdue: 0, today: 0, next7: 0, open: 0 };
  for (const item of items) {
    const timing = itemTiming(item, byKey.get(item.source), today);
    if (!item.done) summary.open += 1;
    if (timing.kind === 'overdue') summary.overdue += 1;
    else if (timing.kind === 'today' && timing.label) summary.today += 1;
    else if (timing.kind === 'soon') summary.next7 += 1;
  }
  return summary;
}

/** The project / show / search filters, applied to loaded items. Search matches title, person, project, status and what the date is. */
export function filterItems(items: CalendarItem[], sources: CalendarSource[], filters: CalendarFilters, today: string): CalendarItem[] {
  const byKey = new Map(sources.map((source) => [source.key, source]));
  const q = (filters.q ?? '').trim().toLowerCase();
  return items.filter((item) => {
    if (filters.project && item.projectId !== filters.project) return false;
    const timing = itemTiming(item, byKey.get(item.source), today);
    if (filters.show === 'open' && item.done) return false;
    if (filters.show === 'overdue' && timing.kind !== 'overdue') return false;
    if (filters.show === 'today' && !(timing.kind === 'today' && timing.label)) return false;
    if (q) {
      const source = byKey.get(item.source);
      const haystack = [item.title, item.person, item.projectTitle, item.status, source?.label, source?.short].filter(Boolean).join(' ').toLowerCase();
      if (!q.split(/\s+/).every((word) => haystack.includes(word))) return false;
    }
    return true;
  });
}

/** Projects named by these items, for the filter. Only ones with a known name are offered. */
export function projectOptions(items: CalendarItem[]): { id: string; title: string; count: number }[] {
  const byId = new Map<string, { id: string; title: string; count: number }>();
  for (const item of items) {
    if (!item.projectId || !item.projectTitle) continue;
    const entry = byId.get(item.projectId) ?? { id: item.projectId, title: item.projectTitle, count: 0 };
    entry.count += 1;
    byId.set(item.projectId, entry);
  }
  return [...byId.values()].sort((a, b) => a.title.localeCompare(b.title));
}

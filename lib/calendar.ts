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

export function calendarHref(view: CalendarView, date: string, only: readonly string[] = []): string {
  return `/calendar?view=${view}&date=${date}${only.length ? `&only=${only.join(',')}` : ''}`;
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
}

export const CALENDAR_SOURCES: CalendarSource[] = [
  { key: 'crew', module: 'crew-schedule', group: 'Crew and jobs', label: 'Crew booking', short: 'Crew', start: 'start_date', end: 'end_date', skipStatuses: ['Cancelled'], doneStatuses: ['Complete'] },
  { key: 'project-start', module: 'projects', group: 'Crew and jobs', label: 'Project start', short: 'Start', start: 'start_date' },
  // The revised date, so an approved change order that adds days moves the end. The database keeps it filled from end_date.
  { key: 'project-end', module: 'projects', group: 'Crew and jobs', label: 'Project end', short: 'End', start: 'revised_end_date', doneStatuses: ['Complete'] },

  { key: 'inspection', module: 'inspections', group: 'Work due', label: 'Inspection', short: 'Inspect', start: 'inspection_date', doneStatuses: ['Passed'] },
  { key: 'task', module: 'tasks', group: 'Work due', label: 'Task due', short: 'Task', start: 'due_date', doneStatuses: ['Done'] },
  { key: 'punch', module: 'punch-list', group: 'Work due', label: 'Punch item due', short: 'Punch', start: 'due_date', doneStatuses: ['Closed'] },
  { key: 'rfi', module: 'rfis', group: 'Work due', label: 'RFI answer due', short: 'RFI', start: 'due_date', doneStatuses: ['Answered', 'Closed'] },
  { key: 'maintenance', module: 'maintenance', group: 'Work due', label: 'Maintenance due', short: 'Service', start: 'due_date', doneStatuses: ['Complete'] },
  { key: 'fleet', module: 'fleet', group: 'Work due', label: 'Vehicle service due', short: 'Vehicle', start: 'next_service_date' },
  { key: 'rental', module: 'equipment-rentals', group: 'Work due', label: 'Rental off-rent date', short: 'Off rent', start: 'off_rent_date', doneStatuses: ['Called Off', 'Returned'] },
  // Only a tool that is out has a date that still means anything
  { key: 'tool', module: 'tool-crib', group: 'Work due', label: 'Tool due back', short: 'Tool', start: 'due_back', skipStatuses: ['Available', 'Out for Calibration', 'Lost'] },

  { key: 'bid', module: 'estimates', group: 'Sales', label: 'Bid due', short: 'Bid', start: 'bid_due', doneStatuses: ['Won', 'Lost'] },
  { key: 'proposal', module: 'proposals', group: 'Sales', label: 'Proposal prices expire', short: 'Expires', start: 'valid_until', doneStatuses: ['Accepted', 'Declined'] },
  { key: 'rfq', module: 'rfq', group: 'Sales', label: 'Supplier quote due', short: 'Quote', start: 'deadline', doneStatuses: ['Quoted', 'Awarded', 'Closed'] },
  { key: 'rfp', module: 'rfp', group: 'Sales', label: 'Bid opportunity closes', short: 'Closes', start: 'closing_date', doneStatuses: ['Submitted', 'Won', 'Lost', 'No Bid'] },

  { key: 'invoice', module: 'invoices', group: 'Money', label: 'Invoice due', short: 'Invoice', start: 'due_date', skipStatuses: ['Void'], doneStatuses: ['Paid'] },
  // Holdback is still owed after the rest of a bill is paid, so Paid doesn't finish it
  { key: 'draw-holdback', module: 'progress-billing', group: 'Money', label: 'Holdback release', short: 'Holdback', start: 'holdback_release_date' },
  { key: 'invoice-holdback', module: 'invoices', group: 'Money', label: 'Holdback release', short: 'Holdback', start: 'holdback_release_date', skipStatuses: ['Void'] },
  { key: 'payable', module: 'payables', group: 'Money', label: 'Bill due', short: 'Bill', start: 'due_date', doneStatuses: ['Paid'] },
  { key: 'po', module: 'purchase-orders', group: 'Money', label: 'Material needed on site', short: 'Material', start: 'required_date', doneStatuses: ['Received', 'Closed'] },

  { key: 'sub-liability', module: 'sub-compliance', group: 'Expiry dates', label: 'Sub liability insurance expires', short: 'Insurance', start: 'liability_expiry' },
  { key: 'sub-wcb', module: 'sub-compliance', group: 'Expiry dates', label: 'Sub WCB clearance expires', short: 'WCB', start: 'wcb_clearance_expiry' },
  { key: 'vendor-insurance', module: 'vendors', group: 'Expiry dates', label: 'Vendor insurance expires', short: 'Insurance', start: 'insurance_expiry' },
  { key: 'vendor-wcb', module: 'vendors', group: 'Expiry dates', label: 'Vendor WCB clearance expires', short: 'WCB', start: 'wcb_clearance_expiry' },
  { key: 'ticket', module: 'employees', group: 'Expiry dates', label: 'Employee ticket expires', short: 'Ticket', start: 'ticket_expiry', skipStatuses: ['Terminated'] },
  { key: 'warranty', module: 'warranty', group: 'Expiry dates', label: 'Warranty ends', short: 'Warranty', start: 'expiry_date' },
  { key: 'vault', module: 'site-vault', group: 'Expiry dates', label: 'Vault document expires', short: 'Document', start: 'expiry_date' },

  { key: 'timecard', module: 'timecards', group: 'Field records', label: 'Timecard', short: 'Time', start: 'work_date' },
  { key: 'daily-log', module: 'daily-logs', group: 'Field records', label: 'Daily log', short: 'Log', start: 'log_date' },
  { key: 'tailgate', module: 'tailgate-logs', group: 'Field records', label: 'Tailgate meeting', short: 'Tailgate', start: 'meeting_date' },
  { key: 'safety-inspection', module: 'safety-inspections', group: 'Field records', label: 'Safety inspection', short: 'Safety', start: 'record_date' },
  { key: 'incident', module: 'safety-logs', group: 'Field records', label: 'Safety incident', short: 'Incident', start: 'incident_date' },
  { key: 'loto', module: 'loto-permits', group: 'Field records', label: 'LOTO permit', short: 'LOTO', start: 'record_date' },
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
  return source && isDate(day) ? { [source.start]: day } : {};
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
    items.push({
      key: `${source.key}:${id}`,
      source: source.key,
      title: title || 'Untitled',
      status,
      done: !!source.doneStatuses?.includes(status),
      start,
      end: end && end > start ? end : start,
      href: hitHref(source.module, id, title),
    });
  }
  return items;
}

const sourceOrder = (key: string) => CALENDAR_SOURCES.findIndex((source) => source.key === key);

/** What falls on a day, in source order and then by name. */
export function itemsOnDay(items: CalendarItem[], day: string): CalendarItem[] {
  return items
    .filter((item) => item.start <= day && day <= item.end)
    .sort((a, b) => sourceOrder(a.source) - sourceOrder(b.source) || a.title.localeCompare(b.title));
}

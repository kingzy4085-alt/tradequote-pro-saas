// Field modules: notes, crew bookings, incidents, inspections, punch items, tools and tasks.
import { addDays, isDate } from '../calendar';
import { addMonthsTo, addWorkDays, askWhat, askWhen, askWho, daysTo, dollars, logged, needNumbers, num, on, past, percent, plain, plural, repeatFindings, said, same, step, text, total, within } from './types';
import type { Finding, ModuleTools, ToolRow } from './types';
import { attendeeCount, withDerivedRecordState } from '../records';

/** Signed-record rows with status/attendees derived from signatures, never the cached columns. */
const derived = (slug: string, rows: ToolRow[]): ToolRow[] => rows.map((r) => withDerivedRecordState(slug, r as unknown as Record<string, unknown>) as unknown as ToolRow);
const derivedRow = (slug: string, row: ToolRow): ToolRow => derived(slug, [row])[0];

const age = (row: ToolRow, today: string) => Math.max(0, -(daysTo(row.created_at, today) ?? 0));

const fieldLogs: ModuleTools = {
  summary: (rows, today) => {
    const open = on(rows, 'Logged');
    const oldest = Math.max(0, ...open.map((r) => age(r, today)));
    return [
      { label: 'Not dealt with', value: plain(open.length), tone: open.length ? 'warn' : 'good', statuses: ['Logged'] },
      { label: 'Actioned', value: plain(on(rows, 'Actioned').length), statuses: ['Actioned'] },
      { label: 'Closed', value: percent(on(rows, 'Closed').length, rows.length), statuses: ['Closed'] },
      { label: 'Oldest open', value: open.length ? plural(oldest, 'day') : '—', tone: oldest > 7 ? 'bad' : 'plain' },
    ];
  },
  findings: (rows, today) => {
    const open = on(rows, 'Logged', 'Actioned');
    const orphan = open.filter((r) => !r.project_id).length;
    const unlocated = open.filter((r) => !text(r.location)).length;
    const old = open.filter((r) => age(r, today) > 7).length;
    return [
      ...(old ? [{ tone: 'bad' as const, text: `${plural(old, 'field log has', 'field logs have')} sat open over a week — action or close them while the issue is still findable.` }] : []),
      ...(orphan ? [{ tone: 'warn' as const, text: `${plural(orphan, 'open field log is', 'open field logs are')} not linked to a project, so they will not show on the job record.` }] : []),
      ...(unlocated ? [{ tone: 'warn' as const, text: `${plural(unlocated, 'open field log has', 'open field logs have')} no location, so the crew cannot find the issue.` }] : []),
    ];
  },
  facts: (row, today) =>
    row.status === 'Closed'
      ? []
      : [
          ...(row.status === 'Logged' && age(row, today) > 7 ? [{ tone: 'bad' as const, text: `Open ${plural(age(row, today), 'day')}` }] : []),
          ...(!row.project_id ? [{ tone: 'warn' as const, text: 'No project linked' }] : []),
          ...(!text(row.location) ? [{ tone: 'warn' as const, text: 'No location' }] : []),
          ...(!text(row.author) ? [{ tone: 'warn' as const, text: 'No author' }] : []),
        ],
  check: (f) => [
    ...(!text(f.project_id) ? ['No project linked — this note will not show on the job record.'] : []),
    ...(!text(f.location) ? ['No location — add the grid, room or area so the crew can find it.'] : []),
  ],
  actions: [
    step('action', 'Record action', ['Logged'], 'Actioned', (a) => `Action: ${a.what}`, [askWhat('What was done')]),
    step('close', 'Close', ['Logged', 'Actioned'], 'Closed', 'Closed'),
    step('reopen', 'Reopen', ['Actioned', 'Closed'], 'Logged', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
  ],
  calculator: {
    title: 'Cost of a delay',
    help: 'What standing time costs, so it goes in the log on the day and can back up a claim later.',
    inputs: [
      { key: 'people', label: 'People held up' },
      { key: 'hours', label: 'Hours each' },
      { key: 'rate', label: 'Charge-out rate ($/hr)' },
      { key: 'equipment', label: 'Equipment standing ($)', initial: '0' },
    ],
    run: (v) => {
      const n = needNumbers(v, { people: 'how many people', hours: 'the hours each', rate: 'the rate', equipment: 'the equipment cost' });
      if (typeof n === 'string') return n;
      const labour = n.people * n.hours * n.rate;
      const sum = labour + n.equipment;
      return {
        lines: [['Labour hours', plain(n.people * n.hours)], ['Labour', dollars(labour)], ['Total cost of the delay', dollars(sum)]],
        fill: { notes: `Delay cost: ${plain(n.people)} people × ${plain(n.hours)} h at ${dollars(n.rate)}/h${n.equipment ? ` + ${dollars(n.equipment)} equipment` : ''} = ${dollars(sum)}` },
      };
    },
  },
};

const lastDay = (r: ToolRow) => (isDate(r.end_date) ? r.end_date : String(r.start_date));
const runsOn = (r: ToolRow, day: string) => isDate(r.start_date) && r.start_date <= day && lastDay(r) >= day;

/** Pairs of live bookings that put the same crew in two places on the same day and shift. */
export function doubleBookings(rows: ToolRow[]): [ToolRow, ToolRow][] {
  const live = on(rows, 'Scheduled', 'On Site').filter((r) => isDate(r.start_date));
  const out: [ToolRow, ToolRow][] = [];
  live.forEach((a, i) => {
    for (const b of live.slice(i + 1)) {
      const sameShift = !a.shift || !b.shift || a.shift === b.shift;
      if (same(a.title) === same(b.title) && sameShift && String(a.start_date) <= lastDay(b) && String(b.start_date) <= lastDay(a)) out.push([a, b]);
    }
  });
  return out;
}

const crewSchedule: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'Scheduled', 'On Site');
    const clash = doubleBookings(rows).length;
    return [
      { label: 'Booked today', value: plain(live.filter((r) => runsOn(r, today)).length) },
      { label: 'Booked tomorrow', value: plain(live.filter((r) => runsOn(r, addDays(today, 1))).length) },
      { label: 'On site', value: plain(on(rows, 'On Site').length), statuses: ['On Site'] },
      { label: 'Double bookings', value: plain(clash), tone: clash ? 'bad' : 'good' },
    ];
  },
  findings: (rows, today) => [
    ...doubleBookings(rows).slice(0, 4).map(([a, b]): Finding => ({
      tone: 'bad',
      text: `${a.title} is booked twice: from ${a.start_date}${a.location ? ` at ${a.location}` : ''} and from ${b.start_date}${b.location ? ` at ${b.location}` : ''}.`,
    })),
    ...past(on(rows, 'Scheduled'), 'start_date', today).slice(0, 3).map((r): Finding => ({ tone: 'warn', text: `${r.title} was due to start ${r.start_date} and isn’t marked on site.` })),
    ...past(on(rows, 'On Site'), 'end_date', today).slice(0, 3).map((r): Finding => ({ tone: 'bad', text: `${r.title} is still marked on site past its end date ${r.end_date}. Extend the booking or complete it.` })),
    ...(on(rows, 'Scheduled', 'On Site').filter((r) => !text(r.location) && !r.project_id).length
      ? [{ tone: 'warn' as const, text: `${plural(on(rows, 'Scheduled', 'On Site').filter((r) => !text(r.location) && !r.project_id).length, 'booking has', 'bookings have')} no site or project, so the crew does not know where to go.` }]
      : []),
  ],
  actions: [
    step('arrive', 'On site', ['Scheduled'], 'On Site', 'Arrived on site'),
    step('complete', 'Complete', ['On Site', 'Scheduled'], 'Complete', 'Booking complete'),
    {
      id: 'move',
      label: 'Move dates',
      from: ['Scheduled', 'On Site'],
      ask: [
        { ...askWhen('New start', (r, t) => text(r.start_date) || t), key: 'start' },
        { ...askWhen('New end', (r, t) => text(r.end_date) || text(r.start_date) || t), key: 'end' },
      ],
      apply: (row, a, today) => (a.end < a.start ? { error: 'The end date is before the start date.' } : { start_date: a.start, end_date: a.end, ...logged(row, today, `Moved to ${a.start} to ${a.end}`) }),
      done: 'Dates moved.',
    },
    step('cancel', 'Cancel booking', ['Scheduled', 'On Site'], 'Cancelled', (a) => `Cancelled: ${a.what}`, [askWhat('Why')]),
    step('reopen', 'Reopen booking', ['Complete', 'Cancelled'], 'Scheduled', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
    {
      id: 'extend',
      label: 'Extend booking',
      from: ['Scheduled', 'On Site'],
      ask: [askWhen('New end date', (r, t) => addDays(text(r.end_date) || t, 7))],
      apply: (row, a, today) =>
        isDate(row.start_date) && a.when < String(row.start_date)
          ? { error: 'The end date is before the start date.' }
          : { end_date: a.when, ...logged(row, today, `Extended to ${a.when}`) },
      done: 'Booking extended.',
    },
  ],
  facts: (row, today) => {
    if (!['Scheduled', 'On Site'].includes(row.status)) return [];
    return [
      ...(!isDate(row.start_date) ? [{ tone: 'warn' as const, text: 'No start date' }] : []),
      ...(isDate(row.start_date) && isDate(row.end_date) && String(row.end_date) < String(row.start_date) ? [{ tone: 'bad' as const, text: 'End is before start' }] : []),
      ...(row.status === 'Scheduled' && isDate(row.start_date) && String(row.start_date) < today ? [{ tone: 'warn' as const, text: 'Start passed, not marked on site' }] : []),
      ...(!text(row.location) && !row.project_id ? [{ tone: 'warn' as const, text: 'No site or project' }] : []),
      ...(row.status === 'On Site' && isDate(row.end_date) && String(row.end_date) < today ? [{ tone: 'bad' as const, text: `Past end date ${String(row.end_date)}` }] : []),
      ...(isDate(row.end_date) && String(row.end_date) === today ? [{ tone: 'warn' as const, text: 'Ends today' }] : []),
      ...(!text(row.shift) ? [{ tone: 'warn' as const, text: 'No shift picked' }] : []),
    ];
  },
  check: (f) => [
    ...(isDate(f.start_date) && isDate(f.end_date) && f.end_date < f.start_date ? ['The end date is before the start date.'] : []),
    ...(!text(f.shift) ? ['No shift picked — days, nights or swing changes who can take it.'] : []),
    ...(!isDate(f.start_date) ? ['No start date — this booking will not show on the calendar.'] : []),
    ...(!text(f.location) && !text(f.project_id) ? ['No site or project picked — the crew will not know where to go.'] : []),
  ],
  calculator: {
    title: 'Crew size and finish date',
    help: 'Turns estimated labour hours into working days. Weekends are skipped; add your province’s holidays yourself.',
    inputs: [
      { key: 'hours', label: 'Labour hours in the job' },
      { key: 'crew', label: 'People on the crew' },
      { key: 'shift', label: 'Productive hours a day each', initial: '7.5' },
      { key: 'start', label: 'Start date', type: 'date' },
    ],
    run: (v) => {
      const n = needNumbers(v, { hours: 'the labour hours', crew: 'the crew size', shift: 'the hours a day' });
      if (typeof n === 'string') return n;
      if (!n.crew || !n.shift || !n.hours) return 'Hours, crew size and hours a day all have to be more than zero.';
      if (!isDate(v.start)) return 'Pick a start date.';
      const days = Math.ceil(n.hours / (n.crew * n.shift) - 1e-9);
      if (days > 2000) return 'That is more than 2,000 working days. Check the hours and crew size.';
      // The first day counts, so a one-day job ends the day it starts. A weekend start moves to Monday.
      const first = addWorkDays(addDays(v.start, -1), 1);
      const end = addWorkDays(first, days - 1);
      return { lines: [['Working days', plain(days)], ['First day', first], ['Last day', end]], fill: { start_date: first, end_date: end } };
    },
  },
};


// Sign-off records (tailgate, safety inspections, LOTO) get totals, findings and facts on the
// list, but no workflow steps: their status is worked out from signatures on the detail page,
// and a list step must never be a way around signing in order.
const stale = (rows: ToolRow[], column: string, today: string, days: number) =>
  rows.filter((r) => { const d = daysTo(r[column] ?? r.created_at, today); return d !== null && d < -days; });

const dailyLogs: ModuleTools = {
  summary: (rows, today) => {
    const week = rows.filter((r) => { const d = daysTo(r.log_date ?? r.created_at, today); return d !== null && d <= 0 && d >= -6; });
    return [
      { label: 'Drafts', value: plain(on(rows, 'Draft').length), tone: on(rows, 'Draft').length ? 'warn' : 'good', statuses: ['Draft'] },
      { label: 'Submitted', value: plain(on(rows, 'Submitted').length), statuses: ['Submitted'] },
      { label: 'Reviewed', value: percent(on(rows, 'Reviewed').length, rows.length), statuses: ['Reviewed'] },
      { label: 'Crew hours, 7 days', value: plain(total(week, 'hours')), caption: `${plural(week.length, 'log')} in the last 7 days` },
    ];
  },
  findings: (rows, today) => {
    const old = stale(on(rows, 'Draft'), 'log_date', today, 2);
    const bare = on(rows, 'Draft', 'Submitted').filter((r) => !text(r.work_done)).length;
    const odd = rows.filter((r) => { const crew = num(r.crew_count); const hours = num(r.hours); return crew !== null && hours !== null && crew > 0 && hours > crew * 16; }).length;
    const seen = new Set<string>();
    let duplicates = 0;
    for (const r of rows) {
      if (!r.project_id || !isDate(r.log_date)) continue;
      const key = `${String(r.project_id)}|${String(r.log_date)}`;
      if (seen.has(key)) duplicates++;
      seen.add(key);
    }
    const noLead = on(rows, 'Submitted', 'Reviewed').filter((r) => !text(r.crew_lead)).length;
    return [
      ...(duplicates ? [{ tone: 'warn' as const, text: `${plural(duplicates, 'extra daily log shares', 'extra daily logs share')} a project and date with another log — check for a double entry before hours are counted twice.` }] : []),
      ...(old.length ? [{ tone: 'warn' as const, text: `${plural(old.length, 'draft log is', 'draft logs are')} more than 2 days old — submit or sign them while the day is still fresh.` }] : []),
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'log has', 'logs have')} nothing under work completed.` }] : []),
      ...(odd ? [{ tone: 'bad' as const, text: `${plural(odd, 'log shows', 'logs show')} more than 16 hours a person — check the crew count and hours.` }] : []),
      ...(noLead ? [{ tone: 'warn' as const, text: `${plural(noLead, 'submitted log names', 'submitted logs name')} no crew lead, so nobody stands behind the day.` }] : []),
    ];
  },
  facts: (row, today) => {
    const crew = num(row.crew_count); const hours = num(row.hours);
    return [
      ...(row.status === 'Draft' && stale([row], 'log_date', today, 2).length ? [{ tone: 'warn' as const, text: 'Draft over 2 days old' }] : []),
      ...(!isDate(row.log_date) ? [{ tone: 'warn' as const, text: 'No date' }] : []),
      ...(!text(row.crew_lead) ? [{ tone: 'warn' as const, text: 'No crew lead' }] : []),
      ...(crew !== null && hours !== null && crew > 0 && hours > crew * 16 ? [{ tone: 'bad' as const, text: 'Hours look too high for the crew' }] : []),
    ];
  },
  check: (f) => {
    const crew = num(f.crew_count); const hours = num(f.hours);
    return [
      ...(!isDate(f.log_date) ? ['No date — this log will not land on the calendar or in the week’s hours.'] : []),
      ...(crew !== null && hours !== null && crew > 0 && hours > crew * 16 ? ['That is more than 16 hours a person. Check the crew count and total hours.'] : []),
      ...(crew === 0 && hours !== null && hours > 0 ? ['Crew count is zero but hours are entered.'] : []),
    ];
  },
  actions: [
    step('submit', 'Submit', ['Draft'], 'Submitted', 'Submitted for review', [], (_a, r, t) => (isDate(r.log_date) ? {} : { log_date: t })),
    step('review', 'Mark reviewed', ['Submitted'], 'Reviewed', (a) => `Reviewed by ${a.who}`, [askWho('Reviewed by')], (_a, r, t) => (isDate(r.log_date) ? {} : { log_date: t })),
    step('reopen', 'Back to draft', ['Submitted', 'Reviewed'], 'Draft', (a) => `Back to draft: ${a.what}`, [askWhat('Why')]),
  ],
  calculator: {
    title: 'Total crew hours',
    help: 'Crew size times hours each, the figure that goes on the log and backs up timecards.',
    inputs: [
      { key: 'crew', label: 'People on site' },
      { key: 'each', label: 'Hours each' },
    ],
    run: (v) => {
      const n = needNumbers(v, { crew: 'the crew size', each: 'the hours each' });
      if (typeof n === 'string') return n;
      if (!n.crew || !n.each) return 'Crew size and hours each both have to be more than zero.';
      if (n.each > 24) return 'Hours each cannot be more than 24 in a day.';
      return { lines: [['Total crew hours', plain(n.crew * n.each)]], fill: { crew_count: String(n.crew), hours: String(n.crew * n.each) } };
    },
  },
};

const tailgateLogs: ModuleTools = {
  summary: (input, today) => {
    const rows = derived('tailgate-logs', input);
    const month = rows.filter((r) => { const d = daysTo(r.meeting_date ?? r.created_at, today); return d !== null && d <= 0 && d >= -29; });
    return [
      { label: 'Needs sign-off', value: plain(on(rows, 'Needs Sign-off').length), tone: on(rows, 'Needs Sign-off').length ? 'warn' : 'good', statuses: ['Needs Sign-off'] },
      { label: 'Completed', value: percent(on(rows, 'Completed').length, rows.length), statuses: ['Completed'] },
      { label: 'Meetings, 30 days', value: plain(month.length) },
      { label: 'Attendees, 30 days', value: plain(total(month, 'attendees_count')) },
    ];
  },
  findings: (input, today) => {
    const rows = derived('tailgate-logs', input);
    const old = stale(on(rows, 'Needs Sign-off'), 'meeting_date', today, 1);
    const empty = on(rows, 'Completed').filter((r) => !(num(r.attendees_count) ?? 0)).length;
    const bare = rows.filter((r) => !text(r.hazards) || !text(r.controls)).length;
    return [
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'tailgate record has', 'tailgate records have')} no hazards or controls written down — attendees sign for those, so the record should name them.` }] : []),
      ...(old.length ? [{ tone: 'warn' as const, text: `${plural(old.length, 'tailgate meeting is', 'tailgate meetings are')} still waiting on supervisor sign-off from before yesterday.` }] : []),
      ...(empty ? [{ tone: 'bad' as const, text: `${plural(empty, 'completed meeting shows', 'completed meetings show')} no attendees — check the sign-in sheet.` }] : []),
    ];
  },
  facts: (input, today) => {
    const row = derivedRow('tailgate-logs', input);
    const signedIn = attendeeCount((input as unknown as Record<string, unknown>).signatures) || (num(row.attendees_count) ?? 0);
    return [
    ...(row.status === 'Completed' ? [{ tone: 'good' as const, text: `Signed off · ${plural(signedIn, 'attendee')} signed in` }] : signedIn ? [{ tone: 'good' as const, text: `${plural(signedIn, 'attendee')} signed in — waiting on supervisor` }] : []),
    ...(row.status === 'Needs Sign-off' && stale([row], 'meeting_date', today, 1).length ? [{ tone: 'warn' as const, text: 'Sign-off overdue' }] : []),
    ...(!isDate(row.meeting_date) ? [{ tone: 'warn' as const, text: 'No date' }] : []),
    ...(!text(row.topic) ? [{ tone: 'warn' as const, text: 'No topic' }] : []),
    ...(!text(row.hazards) ? [{ tone: 'warn' as const, text: 'No hazards written down' }] : []),
    ...(!text(row.controls) ? [{ tone: 'warn' as const, text: 'No controls written down' }] : []),
    ];
  },
  check: (f) => [
    ...(!text(f.topic) ? ['No topic — attendees sign for the hazards and controls, so name what was covered.'] : []),
    ...(!text(f.hazards) ? ['No hazards — name what could hurt someone on this job today.'] : []),
    ...(!text(f.controls) ? ['No controls — name how each hazard is controlled.'] : []),
    ...(!isDate(f.meeting_date) ? ['No date — the meeting cannot be signed off without one.'] : []),
  ],
  actions: [],
};

const safetyInspections: ModuleTools = {
  summary: (input) => {
    const rows = derived('safety-inspections', input);
    const unsafe = rows.filter((r) => r.result === 'Unsafe: Work Stopped' && r.status !== 'Signed Off').length;
    const corrective = rows.filter((r) => r.result === 'Corrective Action Needed' && r.status !== 'Signed Off').length;
    return [
      { label: 'Drafts', value: plain(on(rows, 'Draft').length), tone: on(rows, 'Draft').length ? 'warn' : 'good', statuses: ['Draft'] },
      { label: 'Signed off', value: percent(on(rows, 'Signed Off').length, rows.length), statuses: ['Signed Off'] },
      { label: 'Corrective action open', value: plain(corrective), tone: corrective ? 'warn' : 'good' },
      { label: 'Work stopped, unsigned', value: plain(unsafe), tone: unsafe ? 'bad' : 'good' },
    ];
  },
  findings: (input, today) => {
    const rows = derived('safety-inspections', input);
    const unsafe = rows.filter((r) => r.result === 'Unsafe: Work Stopped' && r.status !== 'Signed Off');
    const old = stale(on(rows, 'Draft'), 'record_date', today, 2);
    const bareCorrective = rows.filter((r) => r.result === 'Corrective Action Needed' && !text(r.corrective_actions)).length;
    const correctiveOld = stale(rows.filter((r) => r.result === 'Corrective Action Needed' && r.status !== 'Signed Off'), 'record_date', today, 7);
    const bare = rows.filter((r) => r.status !== 'Signed Off' && r.result && r.result !== 'Satisfactory' && !text(r.findings)).length;
    return [
      ...(bareCorrective ? [{ tone: 'bad' as const, text: `${plural(bareCorrective, 'inspection needs', 'inspections need')} corrective action but none is written down — say what, by whom and by when.` }] : []),
      ...unsafe.slice(0, 3).map((r): Finding => ({ tone: 'bad', text: `${r.title}: work was stopped and the inspection is not signed off yet.` })),
      ...(correctiveOld.length ? [{ tone: 'bad' as const, text: `${plural(correctiveOld.length, 'corrective action is', 'corrective actions are')} still unsigned after a week — close them out or escalate.` }] : []),
      ...(old.length ? [{ tone: 'warn' as const, text: `${plural(old.length, 'draft inspection is', 'draft inspections are')} more than 2 days old.` }] : []),
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'inspection needs', 'inspections need')} action but has no findings written down.` }] : []),
    ];
  },
  facts: (input, today) => {
    const row = derivedRow('safety-inspections', input);
    return [
    ...(row.status === 'Signed Off' ? [{ tone: 'good' as const, text: 'Signed off' }] : []),
    ...(row.result === 'Unsafe: Work Stopped' && row.status !== 'Signed Off' ? [{ tone: 'bad' as const, text: 'Work stopped — sign off' }] : []),
    ...(row.result === 'Corrective Action Needed' && row.status !== 'Signed Off' ? [{ tone: 'warn' as const, text: 'Corrective action open' }] : []),
    ...(row.status === 'Draft' && stale([row], 'record_date', today, 2).length ? [{ tone: 'warn' as const, text: 'Draft over 2 days old' }] : []),
    ...(!text(row.location) ? [{ tone: 'warn' as const, text: 'No area / location' }] : []),
    ];
  },
  check: (f) => [
    ...(!text(f.location) ? ['No area or location — the inspector signs for a place, so name it.'] : []),
    ...(f.result === 'Corrective Action Needed' && !text(f.corrective_actions) ? ['Corrective action is needed but none is written down — say what, by whom and by when.'] : []),
  ],
  actions: [],
};

const lotoPermits: ModuleTools = {
  summary: (input, today) => {
    const rows = derived('loto-permits', input);
    const open = on(rows, 'Locked Out', 'Verified Zero Energy');
    const oldest = Math.max(0, ...open.map((r) => -(daysTo(r.record_date ?? r.created_at, today) ?? 0)));
    return [
      { label: 'Drafts', value: plain(on(rows, 'Draft').length), statuses: ['Draft'] },
      { label: 'Locked out now', value: plain(open.length), tone: open.length ? 'warn' : 'good', statuses: ['Locked Out', 'Verified Zero Energy'] },
      { label: 'Released', value: percent(on(rows, 'Released').length, rows.length), statuses: ['Released'] },
      { label: 'Oldest open permit', value: open.length ? plural(oldest, 'day') : '—', tone: oldest >= 1 ? 'bad' : 'plain' },
    ];
  },
  findings: (input, today) => {
    const rows = derived('loto-permits', input);
    const left = stale(on(rows, 'Locked Out', 'Verified Zero Energy'), 'record_date', today, 0);
    const bare = on(rows, 'Draft').filter((r) => !text(r.lock_number) || !text(r.isolation_points)).length;
    const unverified = on(rows, 'Verified Zero Energy', 'Released').filter((r) => !text(r.verification_method)).length;
    const unreleased = on(rows, 'Released').filter((r) => !text(r.release_notes)).length;
    return [
      ...left.slice(0, 3).map((r): Finding => ({ tone: 'bad', text: `${r.title} is still locked out from ${String(r.record_date ?? 'an earlier day')} — confirm the lock is meant to stay on, or release the permit.` })),
      ...(unverified ? [{ tone: 'bad' as const, text: `${plural(unverified, 'permit was', 'permits were')} verified or released with no verification method recorded — meter, points tested and try-start belong on the permit.` }] : []),
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'draft permit is', 'draft permits are')} missing a lock number or isolation points, so lock-on cannot be signed.` }] : []),
      ...(unreleased ? [{ tone: 'warn' as const, text: `${plural(unreleased, 'released permit has', 'released permits have')} no release notes — guards back on and crew clear should be on the record.` }] : []),
    ];
  },
  facts: (input, today) => {
    const row = derivedRow('loto-permits', input);
    return [
    ...(['Locked Out', 'Verified Zero Energy'].includes(row.status) && stale([row], 'record_date', today, 0).length ? [{ tone: 'bad' as const, text: 'Still locked out from an earlier day' }] : []),
    ...(['Verified Zero Energy', 'Released'].includes(row.status) && !text(row.verification_method) ? [{ tone: 'bad' as const, text: 'Zero energy signed with no verification method written down' }] : []),
    ...(row.status === 'Draft' && !text(row.lock_number) ? [{ tone: 'warn' as const, text: 'No lock #' }] : []),
    ...(row.status === 'Draft' && !text(row.isolation_points) ? [{ tone: 'warn' as const, text: 'No isolation points' }] : []),
    ...(!text(row.authorized_person) ? [{ tone: 'warn' as const, text: 'No authorized person' }] : []),
    ];
  },
  check: (f) => [
    ...(!text(f.lock_number) ? ['No lock number — lock-on cannot be signed without it.'] : []),
    ...(!text(f.isolation_points) ? ['No isolation points listed — name every breaker, disconnect and valve locked.'] : []),
  ],
  actions: [],
};

const RECORDABLE = ['Medical Aid', 'Lost Time'];

const safetyLogs: ModuleTools = {
  summary: (rows, today) => {
    const open = on(rows, 'Open', 'Under Investigation');
    const severe = open.filter((r) => r.severity === 'High' || r.severity === 'Critical').length;
    const lost = rows
      .filter((r) => r.incident_type === 'Lost Time')
      .map((r) => daysTo(r.incident_date ?? r.created_at, today))
      .filter((d): d is number => d !== null && d <= 0);
    const year = rows.filter((r) => String(r.incident_date ?? r.created_at ?? '').startsWith(today.slice(0, 4)));
    return [
      { label: 'Open', value: plain(open.length), tone: open.length ? 'warn' : 'good', statuses: ['Open', 'Under Investigation'] },
      { label: 'High or critical, open', value: plain(severe), tone: severe ? 'bad' : 'good' },
      { label: 'Since last lost-time injury', value: lost.length ? plural(-Math.max(...lost), 'day') : 'None logged' },
      { label: 'Recordable this year', value: plain(year.filter((r) => RECORDABLE.includes(String(r.incident_type))).length), caption: `${plural(year.filter((r) => r.incident_type === 'Near Miss').length, 'near miss', 'near misses')} reported` },
    ];
  },
  findings: (rows, today) => {
    const open = on(rows, 'Open', 'Under Investigation');
    const old = stale(open, 'incident_date', today, 7);
    const severe = open.filter((r) => r.severity === 'High' || r.severity === 'Critical');
    const bare = open.filter((r) => !text(r.notes)).length;
    return [
      ...severe.slice(0, 3).map((r): Finding => ({ tone: 'bad', text: `${r.title} is ${String(r.severity).toLowerCase()} severity and still ${r.status.toLowerCase()}.` })),
      ...(old.length ? [{ tone: 'warn' as const, text: `${plural(old.length, 'open incident is', 'open incidents are')} more than a week old — investigate or resolve them.` }] : []),
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'open incident has', 'open incidents have')} no notes — what happened, who was involved and what was done right away belong on the record.` }] : []),
      ...(() => {
        const resolvedBare = on(rows, 'Resolved').filter((r) => !text(r.notes)).length;
        const byType = new Map<string, number>();
        for (const r of rows) if (text(r.incident_type)) byType.set(text(r.incident_type), (byType.get(text(r.incident_type)) ?? 0) + 1);
        const repeat = [...byType].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1])[0];
        return [
          ...(resolvedBare ? [{ tone: 'warn' as const, text: `${plural(resolvedBare, 'resolved incident has', 'resolved incidents have')} no root cause or corrective action on record.` }] : []),
          ...(repeat ? [{ tone: 'warn' as const, text: `${repeat[1]} ${repeat[0].toLowerCase()} records — the same kind keeps happening, so look for the pattern, not just the incident.` }] : []),
        ];
      })(),
    ];
  },
  facts: (row, today) => [
    ...(row.status !== 'Resolved' && RECORDABLE.includes(String(row.incident_type)) ? [{ tone: 'bad' as const, text: 'Check your WCB or WSIB reporting deadline' }] : []),
    ...(row.status !== 'Resolved' && (row.severity === 'High' || row.severity === 'Critical') ? [{ tone: 'bad' as const, text: `${String(row.severity)} severity, still open` }] : []),
    ...(row.status !== 'Resolved' && stale([row], 'incident_date', today, 7).length ? [{ tone: 'warn' as const, text: 'Open over a week' }] : []),
    ...(!isDate(row.incident_date) ? [{ tone: 'warn' as const, text: 'No incident date' }] : []),
    ...(row.status !== 'Resolved' && !text(row.notes) ? [{ tone: 'warn' as const, text: 'No notes yet' }] : []),
  ],
  actions: [
    step('investigate', 'Investigate', ['Open'], 'Under Investigation', (a) => `Investigation led by ${a.who}`, [askWho('Who is leading it')]),
    step('resolve', 'Resolve', ['Open', 'Under Investigation'], 'Resolved', (a) => said(`Cause: ${a.cause}`, `Corrective action: ${a.what}`), [{ key: 'cause', label: 'Root cause', type: 'text', required: true }, askWhat('Corrective action taken')], (_a, r, t) => (isDate(r.incident_date) ? {} : { incident_date: t })),
    step('reopen', 'Reopen', ['Resolved'], 'Open', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
  ],
  check: (f) => [
    ...(RECORDABLE.includes(String(f.incident_type)) && !text(f.incident_date) ? ['Add the date of the injury, and note when you were told about it. Your WCB or WSIB sets the reporting deadline.'] : []),
    ...(!isDate(f.incident_date) ? ['No incident date — reporting deadlines and the days-since count run from it.'] : []),
    ...(!text(f.notes) ? ['No notes — what happened, who was involved, witnesses and what was done right away.'] : []),
    ...((f.severity === 'High' || f.severity === 'Critical') && !text(f.project_id) ? ['High or critical severity with no project picked — link the job so it shows on the project record.'] : []),
  ],
  calculator: {
    title: 'Injury frequency (TRIF and LTIF)',
    help: 'The figures owners and general contractors ask for at prequalification, per 200,000 hours worked.',
    inputs: [
      { key: 'recordable', label: 'Recordable injuries, lost time included' },
      { key: 'lost', label: 'Lost-time injuries' },
      { key: 'hours', label: 'Hours worked in the period' },
    ],
    run: (v) => {
      const n = needNumbers(v, { recordable: 'the recordable injuries', lost: 'the lost-time injuries', hours: 'the hours worked' });
      if (typeof n === 'string') return n;
      if (!n.hours) return 'Enter the hours worked.';
      if (n.lost > n.recordable) return 'Lost-time injuries are part of the recordable count, so there can’t be more of them.';
      return {
        lines: [['TRIF', plain((n.recordable * 200_000) / n.hours)], ['LTIF', plain((n.lost * 200_000) / n.hours)]],
        note: 'Some clients use 1,000,000 hours instead. Multiply by 5 to convert.',
      };
    },
  },
};

const inspections: ModuleTools = {
  summary: (rows, today) => {
    const decided = on(rows, 'Passed', 'Failed', 'Re-inspect').length;
    const redo = on(rows, 'Failed', 'Re-inspect').length;
    return [
      { label: 'Next 7 days', value: plain(within(on(rows, 'Scheduled'), 'inspection_date', today, 7).length) },
      { label: 'Failed or to redo', value: plain(redo), tone: redo ? 'bad' : 'good', statuses: ['Failed', 'Re-inspect'] },
      { label: 'Passed', value: plain(on(rows, 'Passed').length), statuses: ['Passed'] },
      { label: 'Pass rate', value: percent(on(rows, 'Passed').length, decided) },
    ];
  },
  findings: (rows, today) => {
    const bare = on(rows, 'Scheduled').filter((r) => !text(r.permit_number)).length;
    const stale = past(on(rows, 'Scheduled'), 'inspection_date', today);
    const failed = on(rows, 'Failed');
    return [
      ...(stale.length ? [{ tone: 'bad' as const, text: `${plural(stale.length, 'scheduled inspection is', 'scheduled inspections are')} past the date with no result recorded.` }] : []),
      ...(failed.length ? [{ tone: 'bad' as const, text: `${plural(failed.length, 'failed inspection needs', 'failed inspections need')} corrections and a re-inspection booked.` }] : []),
      ...(on(rows, 'Re-inspect').length ? [{ tone: 'warn' as const, text: `${plural(on(rows, 'Re-inspect').length, 'inspection is', 'inspections are')} corrected and waiting on a re-inspection date.` }] : []),
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'booked inspection has', 'booked inspections have')} no permit number.` }] : []),
      ...(() => {
        const redoOld = past(on(rows, 'Re-inspect'), 'inspection_date', today).length;
        const passedBare = on(rows, 'Passed').filter((r) => !text(r.permit_number)).length;
        return [
          ...(redoOld ? [{ tone: 'bad' as const, text: `${plural(redoOld, 're-inspection is', 're-inspections are')} past the date with no result — book it or record what happened.` }] : []),
          ...(passedBare ? [{ tone: 'warn' as const, text: `${plural(passedBare, 'passed inspection has', 'passed inspections have')} no permit number, so the pass cannot be tied to the permit at close-out.` }] : []),
        ];
      })(),
    ];
  },
  facts: (row, today) => {
    const d = daysTo(row.inspection_date, today);
    return [
      ...(row.status === 'Scheduled' && d !== null && d < 0 ? [{ tone: 'bad' as const, text: `Date passed ${plural(-d, 'day')} ago, no result` }] : []),
      ...(row.status === 'Scheduled' && d === 0 ? [{ tone: 'warn' as const, text: 'Inspection today' }] : []),
      ...(row.status === 'Failed' ? [{ tone: 'bad' as const, text: 'Corrections + re-inspection needed' }] : []),
      ...(row.status === 'Re-inspect' ? [{ tone: 'warn' as const, text: 'Corrected — book the re-inspection' }] : []),
      ...(row.status === 'Scheduled' && !text(row.permit_number) ? [{ tone: 'warn' as const, text: 'No permit #' }] : []),
      ...(row.status === 'Scheduled' && !text(row.inspector) ? [{ tone: 'warn' as const, text: 'No inspector/authority named' }] : []),
      ...(row.status === 'Scheduled' && !isDate(row.inspection_date) ? [{ tone: 'warn' as const, text: 'No date booked' }] : []),
    ];
  },
  actions: [
    step('pass', 'Passed', ['Scheduled', 'Re-inspect'], 'Passed', (a) => said('Passed', a.what), [askWhat('Inspector’s notes', false)], (_a, r, t) => (isDate(r.inspection_date) ? {} : { inspection_date: t })),
    step('fail', 'Failed', ['Scheduled', 'Re-inspect'], 'Failed', (a) => `Failed: ${a.what}`, [askWhat('Defects to correct')], (_a, r, t) => (isDate(r.inspection_date) ? {} : { inspection_date: t })),
    step('rebook', 'Book re-inspection', ['Failed', 'Re-inspect'], 'Scheduled', (a) => said(`Corrected: ${a.what}`, `Re-inspection booked for ${a.when}`), [askWhat('What was corrected'), askWhen('New date')], (a) => ({ inspection_date: a.when })),
    step('ready-reinspect', 'Corrected, ready to re-inspect', ['Failed'], 'Re-inspect', (a) => `Corrected: ${a.what}`, [askWhat('What was corrected')], (_a, r, t) => (isDate(r.inspection_date) ? {} : { inspection_date: t })),
  ],
  check: (f) => [
    ...(!text(f.permit_number) ? ['No permit number yet. The inspector will ask for it.'] : []),
    ...(!text(f.inspector) ? ['Name the inspector or authority, so the crew knows who is coming.'] : []),
    ...(!isDate(f.inspection_date) ? ['No inspection date — it will not show on the calendar or flag late.'] : []),
  ],
  calculator: {
    title: 'When to call the inspector',
    help: 'Counts back from the day you want to close up. Use the notice your own inspection authority asks for. Weekends are skipped but holidays aren’t, so allow for any in your province.',
    inputs: [
      { key: 'cover', label: 'Day you want to cover the work', type: 'date' },
      { key: 'notice', label: 'Notice needed (working days)' },
      { key: 'slack', label: 'Full working days kept for corrections', initial: '1' },
    ],
    run: (v, today) => {
      const n = needNumbers(v, { notice: 'the notice needed', slack: 'the days for corrections' });
      if (typeof n === 'string') return n;
      if (!isDate(v.cover)) return 'Pick the day you want to cover the work.';
      if (n.notice > 260 || n.slack > 260) return 'Enter the notice and correction time in working days.';
      const inspect = addWorkDays(v.cover, -(1 + Math.round(n.slack)));
      const call = addWorkDays(inspect, -Math.round(n.notice));
      return {
        lines: [['Have it inspected by', inspect], ['Call for it by', call]],
        note: call < today ? 'That call date has already passed, so the cover-up date is at risk.' : undefined,
        fill: { inspection_date: inspect },
      };
    },
  },
};

const LIVE_PUNCH = ['Open', 'In Progress', 'Ready for Review'];
const isBlocker = (f: Record<string, unknown>) => String(f.priority ?? '').startsWith('Critical');

const punchList: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, ...LIVE_PUNCH);
    const blockers = live.filter(isBlocker).length;
    const late = past(live, 'due_date', today).length;
    return [
      { label: 'Still open', value: plain(live.length), statuses: LIVE_PUNCH },
      { label: 'Holding up inspection', value: plain(blockers), tone: blockers ? 'bad' : 'good' },
      { label: 'Past due', value: plain(late), tone: late ? 'bad' : 'good' },
      { label: 'Closed', value: percent(on(rows, 'Closed').length, rows.length), statuses: ['Closed'] },
    ];
  },
  findings: (rows, today) => {
    const trades = new Map<string, number>();
    for (const r of on(rows, ...LIVE_PUNCH)) {
      const trade = text(r.assigned_trade) || 'nobody assigned';
      trades.set(trade, (trades.get(trade) ?? 0) + 1);
    }
    const list = [...trades].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const blockers = on(rows, ...LIVE_PUNCH).filter(isBlocker);
    const readyOld = stale(on(rows, 'Ready for Review'), 'due_date', today, 3).length;
    const closedBare = on(rows, 'Closed').filter((r) => !text(r.notes)).length;
    return [
      ...blockers.slice(0, 3).map((r): Finding => ({ tone: 'bad', text: `${r.title} is holding up inspection${text(r.location) ? ` at ${text(r.location)}` : ''}${isDate(r.due_date) ? `, due ${String(r.due_date)}` : ', with no due date'}.` })),
      ...(readyOld ? [{ tone: 'warn' as const, text: `${plural(readyOld, 'item has', 'items have')} been ready for review past the due date — accept them or send them back.` }] : []),
      ...(closedBare ? [{ tone: 'warn' as const, text: `${plural(closedBare, 'closed item says', 'closed items say')} nothing about who checked and accepted it.` }] : []),
      ...(list.length > 1 || trades.has('nobody assigned') ? [{ tone: 'warn' as const, text: `Open by trade: ${list.map(([t, c]) => `${t} ${c}`).join(', ')}.` }] : []),
    ];
  },
  facts: (row, today) => {
    if (!LIVE_PUNCH.includes(row.status)) return [];
    const d = daysTo(row.due_date, today);
    return [
      ...(isBlocker(row) ? [{ tone: 'bad' as const, text: 'Inspection blocker' }] : []),
      ...(d !== null && d < 0 ? [{ tone: 'bad' as const, text: `Overdue by ${plural(-d, 'day')}` }] : []),
      ...(d === 0 ? [{ tone: 'warn' as const, text: 'Due today' }] : []),
      ...(!text(row.assigned_trade) ? [{ tone: 'warn' as const, text: 'No trade assigned' }] : []),
      ...(!isDate(row.due_date) ? [{ tone: 'warn' as const, text: 'No due date' }] : []),
      ...(!text(row.location) ? [{ tone: 'warn' as const, text: 'No location' }] : []),
    ];
  },
  actions: [
    step('start', 'Start', ['Open'], 'In Progress', 'Started'),
    step('ready', 'Ready for review', ['Open', 'In Progress'], 'Ready for Review', (a) => said('Ready for review', a.what), [askWhat('What was done', false)]),
    step('accept', 'Accept and close', ['Ready for Review'], 'Closed', (a) => `Accepted by ${a.who}`, [askWho('Checked by')]),
    step('reject', 'Send back', ['Ready for Review', 'Closed'], 'In Progress', (a) => `Sent back: ${a.what}`, [askWhat('What still needs doing')]),
  ],
  check: (f) => [
    ...(isBlocker(f) && !text(f.due_date) ? ['An inspection blocker needs a due date, or nobody is reminded about it.'] : []),
    ...(!text(f.assigned_trade) ? ['No trade assigned — this item will sit until someone owns it.'] : []),
    ...(!text(f.location) ? ['Add the room/area, so the crew can find it without hunting.'] : []),
  ],
  calculator: {
    title: 'Pace to turnover',
    help: 'How many items a day have to close to be finished by the turnover date.',
    inputs: [
      { key: 'open', label: 'Items still open' },
      { key: 'crew', label: 'People on the punch list' },
      { key: 'done', label: 'Turnover date', type: 'date' },
    ],
    run: (v, today) => {
      const n = needNumbers(v, { open: 'the open items', crew: 'how many people' });
      if (typeof n === 'string') return n;
      if (!isDate(v.done) || v.done <= today) return 'Pick a turnover date after today.';
      if (!n.crew) return 'Enter at least one person.';
      if ((daysTo(v.done, today) ?? 0) > 1500) return 'Pick a turnover date within four years.';
      let days = 0;
      for (let d = addWorkDays(today, 1); d <= v.done; d = addWorkDays(d, 1)) days++;
      if (!days) return 'There are no working days left before that date.';
      return { lines: [['Working days left', plain(days)], ['Items a day', plain(n.open / days, 1)], ['Items a day each', plain(n.open / days / n.crew, 1)]] };
    },
  },
};

const toolCrib: ModuleTools = {
  rollingLog: true,
  summary: (rows, today) => {
    const late = past(on(rows, 'Checked Out'), 'due_back', today).length;
    const lost = on(rows, 'Lost').length;
    return [
      { label: 'In the crib', value: plain(on(rows, 'Available').length), statuses: ['Available'] },
      { label: 'Checked out', value: plain(on(rows, 'Checked Out').length), caption: late ? `${late} late back` : undefined, tone: late ? 'bad' : 'plain', statuses: ['Checked Out'] },
      { label: 'Out for calibration', value: plain(on(rows, 'Out for Calibration').length), caption: past(on(rows, 'Out for Calibration'), 'due_back', today).length ? `${past(on(rows, 'Out for Calibration'), 'due_back', today).length} late back` : undefined, tone: past(on(rows, 'Out for Calibration'), 'due_back', today).length ? 'bad' : 'plain', statuses: ['Out for Calibration'] },
      { label: 'In repair / lost', value: plain(on(rows, 'In Repair').length + lost), tone: on(rows, 'In Repair').length + lost ? 'bad' : 'good', statuses: ['In Repair', 'Lost'] },
    ];
  },
  findings: (rows, today) => {
    const open = on(rows, 'Checked Out').filter((r) => !r.due_back).length;
    const late = past(on(rows, 'Checked Out', 'Out for Calibration'), 'due_back', today);
    const unnumbered = rows.filter((r) => r.status !== 'Retired' && !text(r.tool_number)).length;
    return [
      ...repeatFindings(rows, 'tool_number', 'Tool number'),
      ...(late.length ? [{ tone: 'bad' as const, text: `${plural(late.length, 'tool is', 'tools are')} late back — oldest due ${String(late.map((r) => r.due_back).sort()[0])}.` }] : []),
      ...(open ? [{ tone: 'warn' as const, text: `${plural(open, 'tool is', 'tools are')} out with no return date.` }] : []),
      ...(unnumbered ? [{ tone: 'warn' as const, text: `${plural(unnumbered, 'tool has', 'tools have')} no tool number, so it cannot be searched or scanned at the counter.` }] : []),
      ...(() => {
        const longOut = on(rows, 'Checked Out').filter((r) => { const d = daysTo(r.due_back, today); return d !== null && d < -30; }).length;
        const holders = new Map<string, number>();
        for (const r of on(rows, 'Checked Out')) if (text(r.assigned_to)) holders.set(text(r.assigned_to), (holders.get(text(r.assigned_to)) ?? 0) + 1);
        const loaded = [...holders].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1])[0];
        const calibBare = on(rows, 'Out for Calibration').filter((r) => !text(r.assigned_to) || !isDate(r.due_back)).length;
        return [
          ...(longOut ? [{ tone: 'bad' as const, text: `${plural(longOut, 'tool is', 'tools are')} more than a month past due back — chase them or mark them lost.` }] : []),
          ...(calibBare ? [{ tone: 'warn' as const, text: `${plural(calibBare, 'tool out for calibration names', 'tools out for calibration name')} no lab or no return date.` }] : []),
          ...(loaded ? [{ tone: 'warn' as const, text: `${loaded[0]} holds ${plural(loaded[1], 'checked-out tool')} — check nothing is sitting in a truck.` }] : []),
        ];
      })(),
    ];
  },
  facts: (row, today) => {
    const d = daysTo(row.due_back, today);
    return [
      ...(['Checked Out', 'Out for Calibration'].includes(row.status) && d !== null && d < 0 ? [{ tone: 'bad' as const, text: `Late back by ${plural(-d, 'day')}` }] : []),
      ...(['Checked Out', 'Out for Calibration'].includes(row.status) && d === 0 ? [{ tone: 'warn' as const, text: 'Due back today' }] : []),
      ...(row.status === 'Checked Out' && !text(row.assigned_to) ? [{ tone: 'bad' as const, text: 'Out with nobody named' }] : []),
      ...(row.status === 'In Repair' ? [{ tone: 'bad' as const, text: 'Damaged — do not issue' }] : []),
      ...(row.status !== 'Retired' && !text(row.tool_number) ? [{ tone: 'warn' as const, text: 'No tool #' }] : []),
      ...(['Available', 'In Repair', 'Lost', 'Retired'].includes(row.status) && text(row.assigned_to) ? [{ tone: 'warn' as const, text: `Still shows holder ${text(row.assigned_to)}` }] : []),
    ];
  },
  check: (f) => [
    ...(!text(f.tool_number) ? ['No tool number — the crib cannot search, scan or tell duplicates apart.'] : []),
    ...(f.status === 'Checked Out' && !text(f.assigned_to) ? ['Checked out with nobody named. Put a name on it.'] : []),
    ...(f.status === 'Checked Out' && !isDate(f.due_back) ? ['No due-back date — nothing will flag it late.'] : []),
    ...(f.status === 'Out for Calibration' && !text(f.assigned_to) ? ['Out for calibration with no lab named.'] : []),
    ...(f.status === 'Out for Calibration' && !isDate(f.due_back) ? ['No expected-back date — nothing will flag the lab late.'] : []),
  ],
  actions: [
    step('checkout', 'Check out', ['Available'], 'Checked Out', (a) => `Out to ${a.who}, due ${a.when}`, [askWho('Who is taking it'), askWhen('Due back', (_r, t) => addDays(t, 7))], (a) => ({ assigned_to: a.who, due_back: a.when })),
    {
      id: 'checkin',
      label: 'Check in',
      from: ['Checked Out', 'Out for Calibration'],
      ask: [{ key: 'condition', label: 'Condition', type: 'select', options: ['Good', 'Worn', 'Damaged'], required: true, initial: () => 'Good' }, askWhat('Notes', false)],
      apply: (row, a, today) => ({ status: a.condition === 'Damaged' ? 'In Repair' : 'Available', assigned_to: null, due_back: null, ...logged(row, today, said(`In from ${text(row.assigned_to) || 'unknown'}, condition: ${a.condition}${a.condition === 'Damaged' ? ' — sent to repair, not issued' : ''}`, a.what)) }),
      done: 'Checked in.',
    },
    step('calibrate', 'Send for calibration', ['Available'], 'Out for Calibration', (a) => `Sent to ${a.who} for calibration, due ${a.when}`, [askWho('Calibration lab'), askWhen('Expected back', (_r, t) => addDays(t, 14))], (a) => ({ assigned_to: a.who, due_back: a.when })),
    step('lost', 'Mark lost', ['Available', 'Checked Out', 'Out for Calibration'], 'Lost', (a) => `Lost: ${a.what}`, [askWhat('Last seen')]),
    step('found', 'Found', ['Lost'], 'Available', 'Found and back in the crib', [], () => ({ assigned_to: null, due_back: null })),
    step('repaired', 'Back from repair', ['In Repair'], 'Available', (a) => said('Repaired and back in the crib', a.what), [askWhat('What was repaired', false)]),
    step('retire', 'Retire', ['Available', 'In Repair', 'Lost'], 'Retired', (a) => `Retired: ${a.what}`, [askWhat('Why retired')], () => ({ assigned_to: null, due_back: null })),
  ],
  calculator: {
    title: 'Next calibration date',
    help: 'For meters, insulation testers and torque tools.',
    inputs: [
      { key: 'last', label: 'Last calibrated', type: 'date' },
      { key: 'months', label: 'Interval (months)', initial: '12' },
    ],
    run: (v, today) => {
      if (!isDate(v.last)) return 'Pick the last calibration date.';
      const months = num(v.months);
      if (!months || months < 1 || months > 120) return 'Enter an interval from 1 to 120 months.';
      const due = addMonthsTo(v.last, Math.round(months));
      const left = daysTo(due, today)!;
      return { lines: [['Due', due], [left < 0 ? 'Overdue by' : 'Time left', plural(Math.abs(left), 'day')]], fill: { notes: `Calibrated ${v.last}. Next due ${due}.` } };
    },
  },
};

const tasks: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'To Do', 'In Progress');
    const late = past(live, 'due_date', today).length;
    return [
      { label: 'To do', value: plain(on(rows, 'To Do').length), statuses: ['To Do'] },
      { label: 'In progress', value: plain(on(rows, 'In Progress').length), statuses: ['In Progress'] },
      { label: 'Overdue', value: plain(late), tone: late ? 'bad' : 'good' },
      { label: 'Due in 7 days', value: plain(within(live, 'due_date', today, 7).length) },
    ];
  },
  findings: (rows, today) => {
    const live = on(rows, 'To Do', 'In Progress');
    const loose = live.filter((r) => !text(r.assigned_to)).length;
    const late = past(live, 'due_date', today);
    const undated = live.filter((r) => !isDate(r.due_date)).length;
    return [
      ...(late.length ? [{ tone: 'bad' as const, text: `${plural(late.length, 'open task is', 'open tasks are')} overdue — oldest due ${String(late.map((r) => r.due_date).sort()[0])}.` }] : []),
      ...(loose ? [{ tone: 'warn' as const, text: `${plural(loose, 'open task has', 'open tasks have')} nobody assigned.` }] : []),
      ...(undated ? [{ tone: 'warn' as const, text: `${plural(undated, 'open task has', 'open tasks have')} no due date, so nothing will flag them late.` }] : []),
      ...(() => {
        const load = new Map<string, number>();
        for (const r of live) if (text(r.assigned_to)) load.set(text(r.assigned_to), (load.get(text(r.assigned_to)) ?? 0) + 1);
        return [...load].filter(([, n]) => n >= 5).slice(0, 3).map(([who, n]): Finding => ({ tone: 'warn', text: `${who} has ${plural(n, 'open task')} — check nothing important is buried.` }));
      })(),
    ];
  },
  facts: (row, today) => {
    if (row.status === 'Done') return [];
    const d = daysTo(row.due_date, today);
    return [
      ...(d !== null && d < 0 ? [{ tone: 'bad' as const, text: `Overdue by ${plural(-d, 'day')}` }] : []),
      ...(d === 0 ? [{ tone: 'warn' as const, text: 'Due today' }] : []),
      ...(!text(row.assigned_to) ? [{ tone: 'warn' as const, text: 'Nobody assigned' }] : []),
      ...(!isDate(row.due_date) ? [{ tone: 'warn' as const, text: 'No due date' }] : []),
      ...(d !== null && d > 0 && d <= 2 ? [{ tone: 'warn' as const, text: d === 1 ? 'Due tomorrow' : `Due in ${plural(d, 'day')}` }] : []),
      ...(!row.project_id ? [{ tone: 'warn' as const, text: 'No project linked' }] : []),
    ];
  },
  check: (f) => [
    ...(!text(f.assigned_to) ? ['Nobody assigned — this task will sit until someone owns it.'] : []),
    ...(!isDate(f.due_date) ? ['No due date — nothing will flag this task late.'] : []),
    ...(!text(f.project_id) ? ['No project linked — this task will not show on the job record.'] : []),
  ],
  calculator: {
    title: 'Task effort and finish date',
    help: 'Turns estimated hours into a due date at the hours a day that can really go to it.',
    inputs: [
      { key: 'hours', label: 'Estimated hours' },
      { key: 'perDay', label: 'Hours a day on it', initial: '4' },
      { key: 'start', label: 'Start date', type: 'date' },
    ],
    run: (v) => {
      const n = needNumbers(v, { hours: 'the estimated hours', perDay: 'the hours a day' });
      if (typeof n === 'string') return n;
      if (!n.hours || !n.perDay) return 'Hours and hours a day both have to be more than zero.';
      if (!isDate(v.start)) return 'Pick a start date.';
      const days = Math.ceil(n.hours / n.perDay - 1e-9);
      if (days > 365) return 'That is more than a year of working days. Split the task up.';
      const first = addWorkDays(addDays(v.start, -1), 1);
      const due = addWorkDays(first, days - 1);
      return { lines: [['Working days', plain(days)], ['First day', first], ['Due', due]], fill: { due_date: due } };
    },
  },
  actions: [
    step('start', 'Start', ['To Do'], 'In Progress', 'Started'),
    step('finish', 'Done', ['To Do', 'In Progress'], 'Done', 'Done'),
    step('back', 'Back to to-do', ['In Progress'], 'To Do', (a) => said('Back to to-do', a.what), [askWhat('Why', false)]),
    { id: 'assign', label: 'Assign', from: ['To Do', 'In Progress'], ask: [askWho('Assign to')], apply: (row, a, today) => ({ assigned_to: a.who, ...logged(row, today, `Assigned to ${a.who}`) }), done: 'Assigned.' },
    { id: 'move', label: 'Change date', from: ['To Do', 'In Progress'], ask: [askWhen('New due date', (r, t) => text(r.due_date) || t)], apply: (row, a, today) => ({ due_date: a.when, ...logged(row, today, `Due date moved to ${a.when}`) }), done: 'Date changed.' },
    step('reopen', 'Reopen', ['Done'], 'To Do', 'Reopened'),
    {
      id: 'snooze',
      label: 'Push due date',
      from: ['To Do', 'In Progress'],
      ask: [{ key: 'days', label: 'Push by', type: 'select', options: ['1 day', '3 days', '1 week'], required: true, initial: () => '1 day' }, askWhat('Why', false)],
      apply: (row, a, today) => {
        const base = isDate(row.due_date) && String(row.due_date) > today ? String(row.due_date) : today;
        const due = addDays(base, a.days === '1 week' ? 7 : a.days === '3 days' ? 3 : 1);
        return { due_date: due, ...logged(row, today, said(`Due date pushed to ${due}`, a.what)) };
      },
      done: 'Due date pushed.',
    },
    {
      id: 'blocked',
      label: 'Log blocker',
      from: ['To Do', 'In Progress'],
      ask: [askWhat('What is it waiting on')],
      apply: (row, a, today) => logged(row, today, `Blocked: ${a.what}`),
      done: 'Blocker logged.',
    },
  ],
};

export const FIELD_TOOLS: Record<string, ModuleTools> = {
  'daily-logs': dailyLogs,
  'tailgate-logs': tailgateLogs,
  'safety-inspections': safetyInspections,
  'loto-permits': lotoPermits,
  'field-logs': fieldLogs,
  'crew-schedule': crewSchedule,
  'safety-logs': safetyLogs,
  inspections,
  'punch-list': punchList,
  'tool-crib': toolCrib,
  tasks,
};

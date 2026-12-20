// Field modules: notes, crew bookings, incidents, inspections, punch items, tools and tasks.
import { addDays, isDate } from '../calendar';
import { addMonthsTo, addWorkDays, askWhat, askWhen, askWho, daysTo, dollars, logged, needNumbers, num, on, past, percent, plain, plural, repeatFindings, said, same, step, text, within } from './types';
import type { Finding, ModuleTools, ToolRow } from './types';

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
  facts: (row, today) => (row.status === 'Logged' && age(row, today) > 7 ? [{ tone: 'bad', text: `Open ${plural(age(row, today), 'day')}` }] : []),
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
  ],
  facts: (row, today) => {
    if (!['Scheduled', 'On Site'].includes(row.status)) return [];
    return [
      ...(!isDate(row.start_date) ? [{ tone: 'warn' as const, text: 'No start date' }] : []),
      ...(isDate(row.start_date) && isDate(row.end_date) && String(row.end_date) < String(row.start_date) ? [{ tone: 'bad' as const, text: 'End is before start' }] : []),
      ...(row.status === 'Scheduled' && isDate(row.start_date) && String(row.start_date) < today ? [{ tone: 'warn' as const, text: 'Start passed, not marked on site' }] : []),
      ...(!text(row.location) && !row.project_id ? [{ tone: 'warn' as const, text: 'No site or project' }] : []),
    ];
  },
  check: (f) => [
    ...(isDate(f.start_date) && isDate(f.end_date) && f.end_date < f.start_date ? ['The end date is before the start date.'] : []),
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
  facts: (row) => (row.status !== 'Resolved' && RECORDABLE.includes(String(row.incident_type)) ? [{ tone: 'bad', text: 'Check your WCB or WSIB reporting deadline' }] : []),
  actions: [
    step('investigate', 'Investigate', ['Open'], 'Under Investigation', (a) => `Investigation led by ${a.who}`, [askWho('Who is leading it')]),
    step('resolve', 'Resolve', ['Open', 'Under Investigation'], 'Resolved', (a) => said(`Cause: ${a.cause}`, `Corrective action: ${a.what}`), [{ key: 'cause', label: 'Root cause', type: 'text', required: true }, askWhat('Corrective action taken')]),
    step('reopen', 'Reopen', ['Resolved'], 'Open', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
  ],
  check: (f) => (RECORDABLE.includes(String(f.incident_type)) && !text(f.incident_date) ? ['Add the date of the injury, and note when you were told about it. Your WCB or WSIB sets the reporting deadline.'] : []),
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
  findings: (rows) => {
    const bare = on(rows, 'Scheduled').filter((r) => !text(r.permit_number)).length;
    return bare ? [{ tone: 'warn', text: `${plural(bare, 'booked inspection has', 'booked inspections have')} no permit number.` }] : [];
  },
  facts: (row) => (row.status === 'Scheduled' && !text(row.permit_number) ? [{ tone: 'warn', text: 'No permit #' }] : []),
  actions: [
    step('pass', 'Passed', ['Scheduled', 'Re-inspect'], 'Passed', (a) => said('Passed', a.what), [askWhat('Inspector’s notes', false)]),
    step('fail', 'Failed', ['Scheduled', 'Re-inspect'], 'Failed', (a) => `Failed: ${a.what}`, [askWhat('Defects to correct')]),
    step('rebook', 'Book re-inspection', ['Failed', 'Re-inspect'], 'Scheduled', (a) => said(`Corrected: ${a.what}`, `Re-inspection booked for ${a.when}`), [askWhat('What was corrected'), askWhen('New date')], (a) => ({ inspection_date: a.when })),
  ],
  check: (f) => (!text(f.permit_number) ? ['No permit number yet. The inspector will ask for it.'] : []),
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
  findings: (rows) => {
    const trades = new Map<string, number>();
    for (const r of on(rows, ...LIVE_PUNCH)) {
      const trade = text(r.assigned_trade) || 'nobody assigned';
      trades.set(trade, (trades.get(trade) ?? 0) + 1);
    }
    const list = [...trades].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return list.length > 1 || trades.has('nobody assigned') ? [{ tone: 'warn', text: `Open by trade: ${list.map(([t, c]) => `${t} ${c}`).join(', ')}.` }] : [];
  },
  actions: [
    step('start', 'Start', ['Open'], 'In Progress', 'Started'),
    step('ready', 'Ready for review', ['Open', 'In Progress'], 'Ready for Review', (a) => said('Ready for review', a.what), [askWhat('What was done', false)]),
    step('accept', 'Accept and close', ['Ready for Review'], 'Closed', (a) => `Accepted by ${a.who}`, [askWho('Checked by')]),
    step('reject', 'Send back', ['Ready for Review', 'Closed'], 'In Progress', (a) => `Sent back: ${a.what}`, [askWhat('What still needs doing')]),
  ],
  check: (f) => (isBlocker(f) && !text(f.due_date) ? ['An inspection blocker needs a due date, or nobody is reminded about it.'] : []),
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
      { label: 'Out for calibration', value: plain(on(rows, 'Out for Calibration').length), statuses: ['Out for Calibration'] },
      { label: 'Lost', value: plain(lost), tone: lost ? 'bad' : 'good', statuses: ['Lost'] },
    ];
  },
  findings: (rows) => {
    const open = on(rows, 'Checked Out').filter((r) => !r.due_back).length;
    return [...repeatFindings(rows, 'tool_number', 'Tool number'), ...(open ? [{ tone: 'warn' as const, text: `${plural(open, 'tool is', 'tools are')} out with no return date.` }] : [])];
  },
  actions: [
    step('checkout', 'Check out', ['Available'], 'Checked Out', (a) => `Out to ${a.who}, due ${a.when}`, [askWho('Who is taking it'), askWhen('Due back', (_r, t) => addDays(t, 7))], (a) => ({ assigned_to: a.who, due_back: a.when })),
    {
      id: 'checkin',
      label: 'Check in',
      from: ['Checked Out', 'Out for Calibration'],
      ask: [{ key: 'condition', label: 'Condition', type: 'select', options: ['Good', 'Worn', 'Damaged'], required: true, initial: () => 'Good' }, askWhat('Notes', false)],
      apply: (row, a, today) => ({ status: 'Available', assigned_to: null, due_back: null, ...logged(row, today, said(`In from ${text(row.assigned_to) || 'unknown'}, condition: ${a.condition}`, a.what)) }),
      done: 'Back in the crib.',
    },
    step('calibrate', 'Send for calibration', ['Available'], 'Out for Calibration', (a) => `Sent to ${a.who} for calibration, due ${a.when}`, [askWho('Calibration lab'), askWhen('Expected back', (_r, t) => addDays(t, 14))], (a) => ({ assigned_to: a.who, due_back: a.when })),
    step('lost', 'Mark lost', ['Available', 'Checked Out', 'Out for Calibration'], 'Lost', (a) => `Lost: ${a.what}`, [askWhat('Last seen')]),
    step('found', 'Found', ['Lost'], 'Available', 'Found and back in the crib', [], () => ({ assigned_to: null, due_back: null })),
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
    ];
  },
  check: (f) => [
    ...(!text(f.assigned_to) ? ['Nobody assigned — this task will sit until someone owns it.'] : []),
    ...(!isDate(f.due_date) ? ['No due date — nothing will flag this task late.'] : []),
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
    { id: 'assign', label: 'Assign', from: ['To Do', 'In Progress'], ask: [askWho('Assign to')], apply: (row, a, today) => ({ assigned_to: a.who, ...logged(row, today, `Assigned to ${a.who}`) }), done: 'Assigned.' },
    { id: 'move', label: 'Change date', from: ['To Do', 'In Progress'], ask: [askWhen('New due date', (r, t) => text(r.due_date) || t)], apply: (row, a, today) => ({ due_date: a.when, ...logged(row, today, `Due date moved to ${a.when}`) }), done: 'Date changed.' },
    step('reopen', 'Reopen', ['Done'], 'To Do', 'Reopened'),
  ],
};

export const FIELD_TOOLS: Record<string, ModuleTools> = {
  'field-logs': fieldLogs,
  'crew-schedule': crewSchedule,
  'safety-logs': safetyLogs,
  inspections,
  'punch-list': punchList,
  'tool-crib': toolCrib,
  tasks,
};

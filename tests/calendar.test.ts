import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CalendarView, { type CalendarViewProps } from '@/app/(app)/calendar/calendar-view';
import { companyToday } from '@/lib/alerts';
import {
  CALENDAR_SOURCES,
  addDays,
  addMonths,
  calendarHref,
  calendarSummary,
  dateOnly,
  daysApart,
  filterItems,
  daysBetween,
  isDate,
  itemTiming,
  itemsOnDay,
  monthWeeks,
  newRecordFill,
  parseCalendarParams,
  parseOnly,
  parseProject,
  parseQuery,
  parseShow,
  projectOptions,
  quickAdds,
  rangeLabel,
  startOfWeek,
  stepDate,
  toItems,
  toggleOnly,
  viewRange,
  visibleSources,
  weekDays,
  weekday,
} from '@/lib/calendar';
import { getModule } from '@/lib/modules';

const source = (key: string) => CALENDAR_SOURCES.find((s) => s.key === key)!;

describe('calendar date math', () => {
  it('accepts only real days', () => {
    expect(isDate('2026-11-11')).toBe(true);
    expect(isDate('2026-02-30')).toBe(false);
    expect(isDate('2026-2-3')).toBe(false);
    expect(isDate(undefined)).toBe(false);
    expect(dateOnly('2026-11-11T23:30:00-08:00')).toBe('2026-11-11');
    expect(dateOnly('soon')).toBeNull();
  });

  it('moves by days across month ends, leap days and clock changes without drifting', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02'); // clocks go back
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // clocks go forward
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(weekday('2026-11-11')).toBe(3);
    expect(startOfWeek('2026-11-11')).toBe('2026-11-08');
    expect(startOfWeek('2026-11-08')).toBe('2026-11-08');
    expect(weekDays('2026-11-11')).toEqual(['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14']);
  });

  it('moves by months and clamps to the last day', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
    expect(stepDate('week', '2026-11-11', -1)).toBe('2026-11-04');
    expect(stepDate('month', '2026-11-11', 1)).toBe('2026-12-11');
    expect(stepDate('day', '2026-11-30', 1)).toBe('2026-12-01');
  });

  it('lays a month out in whole weeks and bounds each view', () => {
    const weeks = monthWeeks('2026-11-11');
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe('2026-11-01');
    expect(weeks[4][6]).toBe('2026-12-05');
    expect(monthWeeks('2026-08-15')).toHaveLength(6);
    expect(monthWeeks('2026-02-10')).toHaveLength(4);
    expect(weeks.every((week) => week.length === 7 && weekday(week[0]) === 0)).toBe(true);
    expect(viewRange('month', '2026-11-11')).toEqual({ from: '2026-11-01', to: '2026-12-05' });
    expect(viewRange('week', '2026-11-11')).toEqual({ from: '2026-11-08', to: '2026-11-14' });
    expect(viewRange('agenda', '2026-11-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(viewRange('agenda', '2026-12-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(viewRange('day', '2026-11-11')).toEqual({ from: '2026-11-11', to: '2026-11-11' });
    expect(rangeLabel('day', '2026-11-11')).toBe('Wed, Nov 11, 2026');
    expect(stepDate('agenda', '2026-01-31', 1)).toBe('2026-02-28');
    expect(daysBetween('2026-10-31', '2026-11-02')).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
    expect(rangeLabel('agenda', '2026-11-11')).toBe('November 2026');
    expect(rangeLabel('month', '2026-11-11')).toBe('November 2026');
    expect(rangeLabel('week', '2026-11-11')).toBe('Nov 8 to Nov 14, 2026');
    expect(rangeLabel('week', '2026-12-30')).toBe('Dec 27, 2026 to Jan 2, 2027');
  });

  it('reads the view and day from the URL and falls back safely', () => {
    expect(parseCalendarParams({}, '2026-11-11')).toEqual({ view: 'month', date: '2026-11-11' });
    expect(parseCalendarParams({ view: 'week', date: '2026-12-01' }, '2026-11-11')).toEqual({ view: 'week', date: '2026-12-01' });
    expect(parseCalendarParams({ view: 'year', date: '2026-13-01' }, '2026-11-11')).toEqual({ view: 'month', date: '2026-11-11' });
    expect(parseCalendarParams({ view: ['week', 'month'], date: ['2026-12-01'] }, '2026-11-11')).toEqual({ view: 'week', date: '2026-12-01' });
    expect(parseCalendarParams({ view: 'agenda' }, '2026-11-11').view).toBe('agenda');
    expect(calendarHref('week', '2026-12-01')).toBe('/calendar?view=week&date=2026-12-01');
    expect(calendarHref('week', '2026-12-01', ['tasks', 'rfis'])).toBe('/calendar?view=week&date=2026-12-01&only=tasks,rfis');
  });

  it('filters to modules this person can see, and to nothing made up', () => {
    const owner = visibleSources('owner');
    expect(parseOnly(undefined, owner)).toEqual([]);
    expect(parseOnly('rfis,tasks,nope,__proto__', owner).sort()).toEqual(['rfis', 'tasks']);
    expect(parseOnly('invoices,tasks', visibleSources('electrician'))).toEqual(['tasks']);
    expect(toggleOnly([], 'tasks')).toEqual(['tasks']);
    expect(toggleOnly(['tasks', 'rfis'], 'tasks')).toEqual(['rfis']);
  });

  it('opens a new record on the picked day, only for people who can save one', () => {
    expect(quickAdds('owner', true, '2026-12-14').map((a) => a.href)).toEqual(['/crew-schedule?new=1&date=2026-12-14', '/tasks?new=1&date=2026-12-14', '/inspections?new=1&date=2026-12-14', '/daily-logs?new=1&date=2026-12-14', '/tailgate-logs?new=1&date=2026-12-14', '/punch-list?new=1&date=2026-12-14']);
    expect(newRecordFill('daily-logs', '2026-12-14')).toEqual({ log_date: '2026-12-14' });
    expect(newRecordFill('punch-list', '2026-12-14')).toEqual({ due_date: '2026-12-14' });
    expect(quickAdds('electrician', true, '2026-12-14').map((a) => a.label)).toEqual(['Add task', 'Daily log', 'Tailgate', 'Punch item']);
    expect(quickAdds('owner', false, '2026-12-14')).toEqual([]);
    expect(newRecordFill('crew-schedule', '2026-12-14')).toEqual({ start_date: '2026-12-14', end_date: '2026-12-14' });
    expect(newRecordFill('tasks', '2026-12-14')).toEqual({ due_date: '2026-12-14' });
    expect(newRecordFill('tasks', 'soon')).toEqual({});
    expect(newRecordFill('tasks', ['2026-12-14'])).toEqual({});
    expect(newRecordFill('invoices', '2026-12-14')).toEqual({});
  });
});

describe('calendar items', () => {
  it('every source names a real module and real date columns', () => {
    for (const s of CALENDAR_SOURCES) {
      const mod = getModule(s.module);
      expect(mod, s.module).toBeDefined();
      const keys = mod!.fields.map((f) => f.key);
      expect(keys, `${s.module}.${s.start}`).toContain(s.start);
      if (s.end) expect(keys).toContain(s.end);
      for (const status of [...(s.skipStatuses ?? []), ...(s.doneStatuses ?? []), ...(s.overdueStatuses ?? [])]) expect(mod!.statuses, s.key).toContain(status);
      if (s.personField) expect(keys, `${s.module}.${s.personField}`).toContain(s.personField);
    }
    expect(new Set(CALENDAR_SOURCES.map((s) => s.key)).size).toBe(CALENDAR_SOURCES.length);
  });

  it('shows a role only what its modules let it read', () => {
    expect(visibleSources('owner').map((s) => s.key)).toEqual(CALENDAR_SOURCES.map((s) => s.key));
    const crew = visibleSources('electrician');
    expect(crew.map((s) => s.key)).toContain('crew');
    for (const s of crew) expect(getModule(s.module)!.read).toBeLessThanOrEqual(1);
    expect(crew.map((s) => s.key)).not.toContain('invoice');
  });

  it('turns rows into linked items and spreads a booking over its days', () => {
    const crew = toItems(source('crew'), [
      { id: 'a', title: ' Crew A ', status: 'Scheduled', start_date: '2026-11-10', end_date: '2026-11-12' },
      { id: 'b', title: 'Crew B', status: 'Cancelled', start_date: '2026-11-10', end_date: '2026-11-12' },
      { id: 'c', title: '', status: 'On Site', start_date: '2026-11-11', end_date: '2026-11-01' },
      { id: 'd', title: 'No date', status: 'Scheduled', start_date: null, end_date: '2026-11-12' },
    ]);
    expect(crew.map((i) => i.key)).toEqual(['crew:a', 'crew:c']);
    // By id, not title: the list resolves a UUID q to that one record, so a same-named crew stays out.
    expect(crew[0]).toMatchObject({ title: 'Crew A', start: '2026-11-10', end: '2026-11-12', done: false, href: '/crew-schedule?q=a' });
    expect(crew[1]).toMatchObject({ title: 'Untitled', start: '2026-11-11', end: '2026-11-11' });

    const project = { id: 'p', title: 'Mill', status: 'Active', start_date: '2026-11-11', revised_end_date: '2026-12-20' };
    const items = [...crew, ...toItems(source('project-end'), [project]), ...toItems(source('project-start'), [project]), ...toItems(source('invoice'), [{ id: 'i', title: 'INV-1', status: 'Sent', due_date: '2026-11-11' }])];
    expect(items.find((i) => i.key === 'project-start:p')!.href).toBe('/projects/p');
    expect(items.find((i) => i.key === 'invoice:i')!.href).toBe('/invoices/i');
    expect(itemsOnDay(items, '2026-11-11').map((i) => i.key)).toEqual(['crew:a', 'crew:c', 'project-start:p', 'invoice:i']);
    expect(itemsOnDay(items, '2026-11-12').map((i) => i.key)).toEqual(['crew:a']);
    expect(itemsOnDay(items, '2026-11-13')).toEqual([]);
    expect(itemsOnDay(items, '2026-12-20').map((i) => i.key)).toEqual(['project-end:p']);
    const invoices = toItems(source('invoice'), [{ id: 'paid', title: 'INV-2', status: 'Paid', due_date: '2026-11-11' }, { id: 'void', title: 'INV-3', status: 'Void', due_date: '2026-11-11' }]);
    expect(invoices.map((i) => [i.key, i.done])).toEqual([['invoice:paid', true]]);
  });
});

describe('calendar page', () => {
  const sources = visibleSources('owner');
  const items = [
    ...toItems(source('crew'), [{ id: 'a', title: 'Crew A', status: 'Scheduled', start_date: '2026-11-10', end_date: '2026-11-12' }]),
    ...toItems(source('bid'), Array.from({ length: 5 }, (_, n) => ({ id: `e${n}`, title: `Bid ${n}`, status: 'Draft', bid_due: '2026-11-20' }))),
  ];
  const html = (over: Partial<CalendarViewProps> = {}) =>
    renderToStaticMarkup(createElement(CalendarView, { view: 'month', date: '2026-11-11', today: '2026-11-11', sources, only: [], items, incomplete: false, role: 'owner', canWrite: true, ...over }));
  const tags = (page: string, tag: string) => [...page.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))].map((m) => m[0]);

  it('links each item to its record, and gives every day a button that says how much is on it', () => {
    const page = html();
    expect(page).toContain('Crew:</span> <span>Crew A');
    expect(page).toContain('href="/estimates/e0"');
    expect(page).toContain('+ 2 more');
    expect(page).toContain('aria-label="Fri, Nov 20, 5 items"');
    expect(page).toContain('aria-label="Wed, Nov 11, today, 1 item"');
    expect(page).toContain('href="/calendar?view=month&amp;date=2026-12-11"');
    expect(page).not.toContain('Nothing dated yet');
  });

  it('offers month, week, day and agenda, with the open one marked', () => {
    for (const view of ['month', 'week', 'day', 'agenda'] as const) {
      const page = html({ view });
      for (const other of ['month', 'week', 'day', 'agenda']) expect(page).toContain(`href="/calendar?view=${other}&amp;date=2026-11-11"`);
      expect(page.match(/aria-current="page"/g)).toHaveLength(1);
    }
  });

  it('keeps 48px targets on phones', () => {
    for (const view of ['month', 'week', 'day', 'agenda'] as const) {
      const phone = html({ view }).replace(/<a [^>]*title=[^>]*>/g, ''); // chips inside day cells only show on a desk
      const targets = [...tags(phone, 'a'), ...tags(phone, 'button').filter((b) => !b.includes('text-amber-400'))];
      expect(targets.length).toBeGreaterThan(5);
      for (const t of targets) expect(t).toMatch(/min-h-\[(48|56)px\]/);
    }
  });

  it('lists the week day by day on phones, and only days with something on the agenda', () => {
    const week = html({ view: 'week' });
    expect(week).toContain('Wed, Nov 11 · Today');
    expect(week).toContain('Nothing scheduled.');
    expect(week).toContain('Nov 10 to Nov 12');
    expect(html({ view: 'week', date: '2026-11-20' })).not.toContain('more</button>');
    const agenda = html({ view: 'agenda' });
    expect(tags(agenda, 'section')).toHaveLength(4); // Nov 10, 11, 12 and 20
    expect(agenda).toContain('Bid 4');
    const day = html({ view: 'day' });
    expect(day).toContain('Wed, Nov 11, 2026');
    expect(day).toContain('Crew A');
    expect(day).toContain('href="/daily-logs?new=1&amp;date=2026-11-11"');
    expect(html({ view: 'week', onPickDay: () => {} })).toContain('aria-label="Add to Wed, Nov 11"');
    expect(html({ view: 'agenda', onPickDay: () => {} })).toContain('aria-label="Add to Wed, Nov 11"');
  });

  it('says so when nothing is dated, with a way to add something', () => {
    for (const view of ['month', 'week', 'day', 'agenda'] as const) expect(html({ view, items: [] })).toContain('Nothing dated yet');
    expect(html({ items: [] })).toContain('href="/tasks?new=1&amp;date=2026-11-11"');
    expect(html({ items: [], canWrite: false })).not.toContain('new=1');
    const filtered = html({ items: [], only: ['tasks'] });
    expect(filtered).toContain('Nothing from Tasks for November 2026');
    expect(filtered).toContain('Clear all filters');
  });

  it('never calls a view empty when a module failed to load', () => {
    expect(html({ items: [], incomplete: true })).not.toContain('Nothing dated yet');
  });

  it('keeps the filter while moving around, and shows what is on', () => {
    const page = html({ only: ['estimates'], items: items.filter((i) => i.source === 'bid') });
    expect(page).toContain('Filter: Estimates');
    expect(page).toContain('href="/calendar?view=month&amp;date=2026-12-11&amp;only=estimates"');
    expect(page).toContain('href="/calendar?view=month&amp;date=2026-11-11&amp;only=estimates,tasks"');
    expect(page).toContain('<input type="hidden" name="only" value="estimates"/>');
    expect(page).toContain('✓ Estimates (5)');
  });
});

describe('calendar timing, filters and summary', () => {
  const today = '2026-11-11';
  const task = (id: string, status: string, due: string, extra: Record<string, unknown> = {}) =>
    toItems(source('task'), [{ id, title: `Task ${id}`, status, due_date: due, ...extra }])[0];

  it('flags overdue only on statuses the alert rules count', () => {
    const invoice = (status: string) => toItems(source('invoice'), [{ id: status, title: 'INV', status, due_date: '2026-11-08' }])[0];
    expect(itemTiming(invoice('Sent'), source('invoice'), today)).toEqual({ kind: 'overdue', label: 'Overdue by 3 days' });
    expect(itemTiming(invoice('Overdue'), source('invoice'), today).kind).toBe('overdue');
    expect(itemTiming(invoice('Draft'), source('invoice'), today)).toEqual({ kind: 'past', label: null });
    expect(itemTiming(invoice('Paid'), source('invoice'), today).kind).toBe('done');
    const proposal = toItems(source('proposal'), [{ id: 'p', title: 'P', status: 'Sent', valid_until: '2026-11-10' }])[0];
    expect(itemTiming(proposal, source('proposal'), today).label).toBe('Lapsed · 1 day ago');
    const log = toItems(source('daily-log'), [{ id: 'l', title: 'Log', status: 'Draft', log_date: '2026-11-01' }])[0];
    expect(itemTiming(log, source('daily-log'), today)).toEqual({ kind: 'past', label: null });
  });

  it('labels today, tomorrow and the next week, and sorts overdue first on a day', () => {
    expect(itemTiming(task('a', 'To Do', today), source('task'), today).label).toBe('Due today');
    expect(itemTiming(task('b', 'To Do', '2026-11-12'), source('task'), today).label).toBe('Tomorrow');
    expect(itemTiming(task('c', 'To Do', '2026-11-18'), source('task'), today).label).toBe('In 7 days');
    expect(itemTiming(task('d', 'To Do', '2026-11-19'), source('task'), today).label).toBeNull();
    const crew = toItems(source('crew'), [{ id: 'k', title: 'Crew A', status: 'On Site', start_date: '2026-11-09', end_date: '2026-11-13' }])[0];
    expect(itemTiming(crew, source('crew'), today).label).toBe('Booked today');
    const pastCrew = toItems(source('crew'), [{ id: 'k2', title: 'Crew B', status: 'Scheduled', start_date: '2026-11-02', end_date: '2026-11-04' }])[0];
    expect(itemTiming(pastCrew, source('crew'), today).label).toBe('Not marked complete · 7 days ago');
    expect(daysApart('2026-11-11', '2026-11-08')).toBe(-3);
    const day = [task('open', 'To Do', today), task('late', 'To Do', '2026-11-01'), task('done', 'Done', today)];
    // The overdue task is not on today; on its own day it still sorts ahead of a done item
    expect(itemsOnDay(day, today, today).map((i) => i.key)).toEqual(['task:open', 'task:done']);
  });

  it('keeps a tool in repair and an out-of-service truck off the calendar', () => {
    expect(toItems(source('tool'), [{ id: 't', title: 'Drill', status: 'In Repair', due_back: today }])).toEqual([]);
    expect(toItems(source('tool'), [{ id: 't', title: 'Drill', status: 'Retired', due_back: today }])).toEqual([]);
    expect(toItems(source('fleet'), [{ id: 'f', title: 'Truck', status: 'Out of Service', next_service_date: today }])).toEqual([]);
    const tailgate = toItems(source('tailgate'), [{ id: 'g', title: 'FLHA', status: 'Completed', meeting_date: today }])[0];
    expect(tailgate.done).toBe(true);
  });

  it('carries project and person, and filters by project, show and search', () => {
    const projectId = '11111111-1111-4111-8111-111111111111';
    const items = [
      { ...task('a', 'To Do', '2026-11-01', { project_id: projectId, assigned_to: 'Mike' }), projectTitle: 'Mill job' },
      task('b', 'Done', today, { assigned_to: 'Raj' }),
      task('c', 'To Do', today),
    ];
    expect(items[0]).toMatchObject({ projectId, person: 'Mike' });
    const sources = visibleSources('owner');
    expect(filterItems(items, sources, { project: projectId }, today).map((i) => i.key)).toEqual(['task:a']);
    expect(filterItems(items, sources, { show: 'overdue' }, today).map((i) => i.key)).toEqual(['task:a']);
    expect(filterItems(items, sources, { show: 'today' }, today).map((i) => i.key)).toEqual(['task:c']);
    expect(filterItems(items, sources, { show: 'open' }, today).map((i) => i.key)).toEqual(['task:a', 'task:c']);
    expect(filterItems(items, sources, { q: 'mike mill' }, today).map((i) => i.key)).toEqual(['task:a']);
    expect(filterItems(items, sources, { q: 'raj' }, today).map((i) => i.key)).toEqual(['task:b']);
    expect(projectOptions(items)).toEqual([{ id: projectId, title: 'Mill job', count: 1 }]);
    expect(calendarSummary(items, sources, today)).toEqual({ total: 3, overdue: 1, today: 1, next7: 0, open: 2 });
  });

  it('parses the new URL filters safely and keeps them in links', () => {
    expect(parseShow('overdue')).toBe('overdue');
    expect(parseShow('everything')).toBe('all');
    expect(parseProject('11111111-1111-4111-8111-111111111111')).toBe('11111111-1111-4111-8111-111111111111');
    expect(parseProject('mill')).toBe('');
    expect(parseQuery('  Mike  ')).toBe('Mike');
    expect(calendarHref('agenda', today, ['tasks'], { show: 'overdue', q: 'Mike' })).toBe('/calendar?view=agenda&date=2026-11-11&only=tasks&show=overdue&q=Mike');
  });

  it('today is the Saskatchewan day, not the UTC day', () => {
    // 2026-11-12T01:30Z is still the evening of Nov 11 in Regina (UTC-6, no clock change)
    expect(companyToday('SK', new Date('2026-11-12T01:30:00Z'))).toBe('2026-11-11');
    expect(companyToday('SK', new Date('2026-11-12T07:30:00Z'))).toBe('2026-11-12');
  });
});

describe('calendar page filters and summary', () => {
  const sources = visibleSources('owner');
  const projectId = '11111111-1111-4111-8111-111111111111';
  const items = [
    { ...toItems(source('task'), [{ id: 'a', title: 'Order breakers', status: 'To Do', due_date: '2026-11-09', project_id: projectId, assigned_to: 'Mike' }])[0], projectTitle: 'Mill job' },
    ...toItems(source('task'), [{ id: 'b', title: 'Label panel', status: 'To Do', due_date: '2026-11-11' }]),
  ];
  const html = (over: Partial<CalendarViewProps> = {}) =>
    renderToStaticMarkup(
      createElement(CalendarView, {
        view: 'agenda',
        date: '2026-11-11',
        today: '2026-11-11',
        sources,
        only: [],
        items,
        totalInRange: items.length,
        summary: calendarSummary(items, sources, '2026-11-11'),
        projects: projectOptions(items),
        role: 'owner',
        canWrite: true,
        ...over,
      }),
    );

  it('shows overdue and due-today counts that filter when tapped', () => {
    const page = html();
    expect(page).toContain('1 overdue in this range');
    expect(page).toContain('1 due today');
    expect(page).toContain('show=overdue');
    expect(page).toContain('Overdue by 2 days');
    expect(page).toContain('Mill job · Mike · To Do');
    expect(page).toContain(`project=${projectId}`);
    expect(page).toContain('Mill job (1)');
  });

  it('says nothing matches when the show filter hides everything in range', () => {
    const page = html({ items: [], totalInRange: 2, show: 'overdue' });
    expect(page).toContain('Nothing matches these filters for November 2026');
    expect(page).toContain('2 items are in this range');
    expect(page).not.toContain('Nothing dated yet');
  });

  it('keeps project, show and search while moving between views', () => {
    const page = html({ project: projectId, show: 'open', q: 'Mike' });
    expect(page).toContain('show=open');
    expect(page).toContain('q=Mike');
    expect(page).toContain('<input type="hidden" name="project"');
    expect(page).toContain('Filter: everything · Mill job · Still open · “Mike”');
  });
});

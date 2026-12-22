// Clients and projects: the two lists every other module links back to. Their detail
// pages carry the linked records and money; these tools give the lists themselves
// totals, warnings, one-tap workflow steps and a calculator, like every other module.
// Contract value is rank-gated and never reaches list rows, so nothing here sums it.
import { addDays, isDate } from '../calendar';
import { companyKey, isSampleTitle, phoneKey } from '../client-import';
import { addWorkDays, askWhat, askWhen, daysTo, dollars, logged, loggedOn, needNumbers, on, past, plain, plural, repeatFindings, said, step, text, within } from './types';
import type { Finding, ModuleTools, ToolRow } from './types';

const age = (row: ToolRow, today: string) => Math.max(0, -(daysTo(row.created_at, today) ?? 0));
const reachable = (r: ToolRow) => !!text(r.email) || !!text(r.phone);
const badEmail = (r: ToolRow) => !!text(r.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text(r.email));
const badPhone = (r: ToolRow) => !!text(r.phone) && !phoneKey(r.phone);
/** Duplicates the exact-match check misses: +1 / punctuation on phones, Ltd./Inc. on names. Flagged, never merged here. */
function nearDuplicates(rows: ToolRow[], key: (r: ToolRow) => string, what: string): Finding[] {
  const seen = new Map<string, ToolRow[]>();
  for (const r of rows) { const k = key(r); if (k) seen.set(k, [...(seen.get(k) ?? []), r]); }
  return [...seen.values()].filter((g) => g.length > 1).slice(0, 3)
    .map((g) => ({ tone: 'warn' as const, text: `${what} ${g.map((r) => text(r.title) || 'Untitled').join(' and ')} look like the same client. Check both before quoting either — merging moves quotes and invoices, so it is never done for you.` }));
}
/** Days since the last logged follow-up, or since the record was made. */
const quietDays = (row: ToolRow, today: string) => {
  const last = loggedOn(row, 'Follow-up');
  return last ? Math.max(0, -(daysTo(last, today) ?? 0)) : age(row, today);
};

const clients: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'Lead', 'Active Client');
    const unreachable = live.filter((r) => !reachable(r)).length;
    const stale = on(rows, 'Lead').filter((r) => quietDays(r, today) > 30).length;
    return [
      { label: 'Active clients', value: plain(on(rows, 'Active Client').length), statuses: ['Active Client'] },
      { label: 'Leads', value: plain(on(rows, 'Lead').length), caption: stale ? `${plural(stale, 'lead')} quiet over 30 days` : undefined, tone: stale ? 'warn' : 'plain', statuses: ['Lead'] },
      { label: 'Inactive', value: plain(on(rows, 'Inactive').length), statuses: ['Inactive'] },
      { label: 'No way to reach them', value: plain(unreachable), caption: unreachable ? 'No phone and no email on file' : undefined, tone: unreachable ? 'bad' : 'good' },
    ];
  },
  findings: (rows, today) => {
    const live = on(rows, 'Lead', 'Active Client');
    const unreachable = live.filter((r) => !reachable(r)).length;
    const noContact = live.filter((r) => !text(r.contact_person)).length;
    const stale = on(rows, 'Lead').filter((r) => quietDays(r, today) > 30);
    return [
      ...repeatFindings(live, 'email', 'Same email twice:'),
      ...nearDuplicates(live, (r) => phoneKey(r.phone), 'Same phone, written differently:'),
      ...nearDuplicates(rows.filter((r) => r.status !== 'Inactive'), (r) => companyKey(r.title), 'Same client name, suffix aside:'),
      ...(live.some((r) => isSampleTitle(r.title)) ? [{ tone: 'warn' as const, text: 'A sample client is still on the list. It is labelled Sample so it is never quoted by mistake — delete it once your real clients are in.' }] : []),
      ...(live.filter(badEmail).length ? [{ tone: 'bad' as const, text: `${plural(live.filter(badEmail).length, 'client has', 'clients have')} an email address that will bounce. Fix it before a proposal goes out.` }] : []),
      ...(live.filter(badPhone).length ? [{ tone: 'warn' as const, text: `${plural(live.filter(badPhone).length, 'client has', 'clients have')} a phone number too short to dial.` }] : []),
      ...(unreachable ? [{ tone: 'bad' as const, text: `${plural(unreachable, 'client has', 'clients have')} no phone and no email, so a quote or invoice cannot reach them.` }] : []),
      ...(noContact ? [{ tone: 'warn' as const, text: `${plural(noContact, 'client has', 'clients have')} no contact person named. Quotes go to a person, not a company.` }] : []),
      ...(stale.length ? [{ tone: 'warn' as const, text: `${plural(stale.length, 'lead has', 'leads have')} had no follow-up in over 30 days — oldest ${plural(Math.max(...stale.map((r) => quietDays(r, today))), 'day')} quiet.` }] : []),
    ];
  },
  facts: (row, today) => {
    if (row.status === 'Inactive') return [];
    const quiet = quietDays(row, today);
    return [
      ...(isSampleTitle(row.title) ? [{ tone: 'warn' as const, text: 'Sample client — delete when your real clients are in' }] : []),
      ...(badEmail(row) ? [{ tone: 'bad' as const, text: 'Email will bounce' }] : []),
      ...(badPhone(row) ? [{ tone: 'warn' as const, text: 'Phone too short to dial' }] : []),
      ...(!reachable(row) ? [{ tone: 'bad' as const, text: 'No phone or email' }] : []),
      ...(!text(row.contact_person) ? [{ tone: 'warn' as const, text: 'No contact person' }] : []),
      ...(!text(row.project_site) ? [{ tone: 'warn' as const, text: 'No site / facility' }] : []),
      ...(row.status === 'Lead' && quiet > 30 ? [{ tone: 'warn' as const, text: `Lead quiet ${plural(quiet, 'day')} — follow up or mark inactive` }] : []),
    ];
  },
  check: (f) => [
    ...(isSampleTitle(f.title) ? ['This is named like the sample client. Give it the real client name, or it will be flagged as sample everywhere.'] : []),
    ...(badEmail(f as ToolRow) ? ['That email address will bounce — check it before a proposal goes to it.'] : []),
    ...(badPhone(f as ToolRow) ? ['That phone number is too short to dial.'] : []),
    ...(!text(f.email) && !text(f.phone) ? ['No phone and no email — quotes, proposals and invoices will have nowhere to go.'] : []),
    ...(!text(f.contact_person) ? ['No contact person — name who signs and who pays.'] : []),
    ...(!text(f.project_site) ? ['No site / facility — the crew will not know where the work is.'] : []),
  ],
  actions: [
    {
      id: 'follow-up',
      label: 'Log follow-up',
      from: ['Lead', 'Active Client'],
      ask: [askWhat('What was said / agreed')],
      apply: (row, a, today) => logged(row, today, `Follow-up: ${a.what}`),
      done: 'Follow-up logged.',
    },
    step('activate', 'Mark active client', ['Lead', 'Inactive'], 'Active Client', (a) => said('Became an active client', a.what), [askWhat('First job / how they came in', false)]),
    step('deactivate', 'Mark inactive', ['Lead', 'Active Client'], 'Inactive', (a) => `Marked inactive: ${a.what}`, [askWhat('Why')]),
  ],
  calculator: {
    title: 'What a client is worth',
    help: 'Average job times jobs a year, over the years they stay. Shows why one follow-up call beats chasing a new lead.',
    inputs: [
      { key: 'job', label: 'Average job ($)' },
      { key: 'jobs', label: 'Jobs a year' },
      { key: 'years', label: 'Years they stay', initial: '5' },
      { key: 'margin', label: 'Margin (%)', initial: '20' },
    ],
    run: (v) => {
      const n = needNumbers(v, { job: 'the average job', jobs: 'the jobs a year', years: 'the years', margin: 'the margin' });
      if (typeof n === 'string') return n;
      if (n.margin > 100) return 'Margin cannot be over 100%.';
      if (!n.job || !n.jobs || !n.years) return 'Average job, jobs a year and years all have to be more than zero.';
      const year = n.job * n.jobs;
      return {
        lines: [['Revenue a year', dollars(year)], [`Revenue over ${plain(n.years)} years`, dollars(year * n.years)], ['Margin over that time', dollars((year * n.years * n.margin) / 100)]],
        fill: { notes: `Worth about ${dollars(year)}/yr (${plain(n.jobs)} jobs × ${dollars(n.job)}), ${dollars(year * n.years)} over ${plain(n.years)} years.` },
      };
    },
  },
};

const projects: ModuleTools = {
  summary: (rows, today) => {
    const active = on(rows, 'Active');
    const overdue = past(active, 'end_date', today).length;
    const ending = within(active, 'end_date', today, 30).length;
    return [
      { label: 'Active jobs', value: plain(active.length), statuses: ['Active'] },
      { label: 'Planning', value: plain(on(rows, 'Planning').length), statuses: ['Planning'] },
      { label: 'On hold', value: plain(on(rows, 'On Hold').length), tone: on(rows, 'On Hold').length ? 'warn' : 'plain', statuses: ['On Hold'] },
      { label: 'Ending in 30 days', value: plain(ending), caption: overdue ? `${plural(overdue, 'active job')} past its end date` : undefined, tone: overdue ? 'bad' : ending ? 'warn' : 'good' },
    ];
  },
  findings: (rows, today) => {
    const active = on(rows, 'Active');
    const overdue = past(active, 'end_date', today);
    const undated = active.filter((r) => !isDate(r.end_date)).length;
    const unlinked = on(rows, 'Planning', 'Active', 'On Hold').filter((r) => !r.client_id).length;
    const lateStart = on(rows, 'Planning').filter((r) => isDate(r.start_date) && String(r.start_date) < today);
    const held = on(rows, 'On Hold').filter((r) => quietDays(r, today) > 30).length;
    const backwards = rows.filter((r) => isDate(r.start_date) && isDate(r.end_date) && String(r.end_date) < String(r.start_date)).length;
    const undatedStart = on(rows, 'Planning').filter((r) => !isDate(r.start_date)).length;
    return [
      ...(overdue.length ? [{ tone: 'bad' as const, text: `${plural(overdue.length, 'active job is', 'active jobs are')} past the end date — oldest due ${String(overdue.map((r) => r.end_date).sort()[0])}. Move the date, or close the job out.` }] : []),
      ...(undated ? [{ tone: 'warn' as const, text: `${plural(undated, 'active job has', 'active jobs have')} no end date, so nothing flags them running long.` }] : []),
      ...(unlinked ? [{ tone: 'warn' as const, text: `${plural(unlinked, 'job is', 'jobs are')} not linked to a client record, so the client page will not show the work or the money.` }] : []),
      ...(lateStart.length ? [{ tone: 'warn' as const, text: `${plural(lateStart.length, 'job was', 'jobs were')} due to start and still show Planning — oldest start ${String(lateStart.map((r) => r.start_date).sort()[0])}.` }] : []),
      ...(held ? [{ tone: 'warn' as const, text: `${plural(held, 'job has', 'jobs have')} sat On Hold over 30 days with nothing logged.` }] : []),
      ...(backwards ? [{ tone: 'bad' as const, text: `${plural(backwards, 'job ends', 'jobs end')} before it starts. Fix the dates — schedule, crew bookings and progress billing all read them.` }] : []),
      ...(undatedStart ? [{ tone: 'warn' as const, text: `${plural(undatedStart, 'planning job has', 'planning jobs have')} no start date, so crew scheduling has nothing to plan around.` }] : []),
      ...(rows.some((r) => isSampleTitle(r.title) && r.status !== 'Complete') ? [{ tone: 'warn' as const, text: 'A sample project is still open. It is labelled Sample — complete or delete it so it never reaches a schedule or a bill.' }] : []),
    ];
  },
  facts: (row, today) => {
    if (row.status === 'Complete') return [];
    const end = isDate(row.revised_end_date) ? row.revised_end_date : row.end_date;
    const d = daysTo(end, today);
    const out: Finding[] = [];
    if (row.status === 'Active' && d !== null && d < 0) out.push({ tone: 'bad', text: `Past end date by ${plural(-d, 'day')}` });
    else if (row.status === 'Active' && d === 0) out.push({ tone: 'warn', text: 'Ends today' });
    else if (row.status === 'Active' && d !== null && d <= 14) out.push({ tone: 'warn', text: `Ends in ${plural(d, 'day')}` });
    if (row.status === 'Planning' && isDate(row.start_date) && String(row.start_date) < today) out.push({ tone: 'warn', text: `Start date ${String(row.start_date)} passed, still Planning` });
    if (row.status === 'Active' && isDate(row.start_date) && String(row.start_date) > today) out.push({ tone: 'warn', text: `Marked Active but starts ${String(row.start_date)}` });
    if (isSampleTitle(row.title)) out.push({ tone: 'warn', text: 'Sample project — complete or delete it' });
    if (isDate(row.start_date) && isDate(row.end_date) && String(row.end_date) < String(row.start_date)) out.push({ tone: 'bad', text: 'Ends before it starts' });
    if (row.status === 'Planning' && !isDate(row.start_date)) out.push({ tone: 'warn', text: 'No start date' });
    if (!row.client_id) out.push({ tone: 'warn', text: text(row.client_name) ? 'Client typed, not linked' : 'No client linked' });
    if (!text(row.site)) out.push({ tone: 'warn', text: 'No site' });
    if (row.status === 'Active' && !isDate(row.end_date)) out.push({ tone: 'warn', text: 'No end date' });
    return out;
  },
  check: (f) => [
    ...(isDate(f.start_date) && isDate(f.end_date) && String(f.end_date) < String(f.start_date) ? ['The end date is before the start date.'] : []),
    ...(!f.client_id ? ['No client linked — pick the client so their page shows this job, its quotes and its invoices.'] : []),
    ...(!text(f.site) ? ['No site — the crew will not know where to go.'] : []),
    ...(f.status === 'Active' && !isDate(f.end_date) ? ['Active with no end date — nothing will flag this job running long.'] : []),
  ],
  actions: [
    step('start', 'Start job', ['Planning'], 'Active', (a) => `Started ${a.when}`, [askWhen('Start date', (_r, t) => t)], (a) => ({ start_date: a.when })),
    step('hold', 'Put on hold', ['Planning', 'Active'], 'On Hold', (a) => `On hold: ${a.what}`, [askWhat('Why / what is it waiting on')]),
    step('resume', 'Resume', ['On Hold'], 'Active', 'Back on — resumed'),
    {
      id: 'move-end',
      label: 'Move end date',
      from: ['Planning', 'Active', 'On Hold'],
      ask: [askWhen('New end date', (r, t) => text(r.end_date) || addDays(t, 30)), askWhat('Why it moved', false)],
      apply: (row, a, today) =>
        isDate(row.start_date) && a.when < String(row.start_date)
          ? { error: 'The end date is before the start date.' }
          : { end_date: a.when, ...logged(row, today, said(`End date moved to ${a.when}`, a.what)) },
      done: 'End date moved.',
    },
    step('complete', 'Complete job', ['Active', 'On Hold'], 'Complete', (a) => said(`Completed ${a.when}`, a.what), [askWhen('Completion date', (_r, t) => t), askWhat('Close-out notes (deficiencies, holdback, warranty)', false)], (a) => ({ end_date: a.when })),
    step('reopen', 'Reopen', ['Complete'], 'Active', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
  ],
  calculator: {
    title: 'Working days left on a job',
    help: 'From today to the end date, weekends skipped, turned into crew-hours still available. Add your province’s holidays yourself.',
    inputs: [
      { key: 'end', label: 'End date', type: 'date' },
      { key: 'crew', label: 'People on the crew', initial: '2' },
      { key: 'shift', label: 'Productive hours a day each', initial: '7.5' },
    ],
    run: (v, today) => {
      if (!isDate(v.end)) return 'Pick an end date.';
      const n = needNumbers(v, { crew: 'the crew size', shift: 'the hours a day' });
      if (typeof n === 'string') return n;
      if (!n.crew || !n.shift) return 'Crew size and hours a day both have to be more than zero.';
      if (v.end < today) return 'That end date has already passed.';
      let days = 0;
      for (let d = today; d <= v.end; d = addWorkDays(d, 1)) days++;
      return {
        lines: [['Working days left (incl. today)', plain(days)], ['Crew-hours left', plain(days * n.crew * n.shift)], ['Ends', v.end]],
        fill: { end_date: v.end, notes: `${plain(days)} working days left with a crew of ${plain(n.crew)} at ${plain(n.shift)} productive hours a day = ${plain(days * n.crew * n.shift)} crew-hours.` },
      };
    },
  },
};

export const PEOPLE_TOOLS: Record<string, ModuleTools> = { crm: clients, projects };

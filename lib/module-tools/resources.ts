// Resources: suppliers, subtrades, people, equipment, vehicles and stock.
import { addDays } from '../calendar';
import { askWhat, askWhen, askWho, cents, daysTo, dollars, logged, loggedOn, needNumbers, num, on, past, percent, plain, plural, repeatFindings, said, same, step, text, total, within } from './types';

/** Latest dated note line matching `re`: the day it was logged and the match (for dates written in the line). */
function latestLog(row: ToolRow, re: RegExp): { logged: string; match: RegExpExecArray } | null {
  let found: { logged: string; match: RegExpExecArray } | null = null;
  for (const line of text(row.notes).split('\n')) {
    if (!/^\d{4}-\d{2}-\d{2}: /.test(line)) continue;
    const match = re.exec(line.slice(12));
    if (match) found = { logged: line.slice(0, 10), match };
  }
  return found;
}
import type { AskField, Finding, ModuleTools, ToolRow } from './types';

const askNumber = (key: string, label: string, required = true, initial?: AskField['initial']): AskField => ({ key, label, type: 'number', required, min: 0, initial });

/** "WCB clearance ended 12 days ago" for each paper that has run out or is about to. */
function paperFacts(row: ToolRow, today: string, papers: [column: string, name: string, warn: number][]): Finding[] {
  return papers.flatMap(([column, name, warn]): Finding[] => {
    const d = daysTo(row[column], today);
    if (d === null) return [{ tone: 'warn', text: `${name} date missing` }];
    if (d < 0) return [{ tone: 'bad', text: `${name} ended ${plural(-d, 'day')} ago` }];
    return d <= warn ? [{ tone: 'warn', text: `${name} ends in ${plural(d, 'day')}` }] : [];
  });
}

const VENDOR_PAPERS: [string, string, number][] = [['insurance_expiry', 'Insurance', 30], ['wcb_clearance_expiry', 'WCB clearance', 14]];

const vendors: ModuleTools = {
  summary: (rows, today) => {
    const inUse = on(rows, 'Preferred', 'Approved');
    const lapsed = inUse.filter((r) => VENDOR_PAPERS.some(([c]) => (daysTo(r[c], today) ?? 0) < 0)).length;
    return [
      { label: 'Preferred', value: plain(on(rows, 'Preferred').length), statuses: ['Preferred'] },
      { label: 'Approved', value: plain(on(rows, 'Approved').length), statuses: ['Approved'] },
      { label: 'On hold', value: plain(on(rows, 'On Hold').length), statuses: ['On Hold'] },
      { label: 'Paperwork lapsed', value: plain(lapsed), tone: lapsed ? 'bad' : 'good' },
    ];
  },
  findings: (rows, today) => {
    const out = repeatFindings(rows, 'title', 'Listed twice:');
    const inUse = on(rows, 'Preferred', 'Approved');
    const lapsed = inUse.filter((r) => VENDOR_PAPERS.some(([c]) => (daysTo(r[c], today) ?? 0) < 0));
    if (lapsed.length) out.push({ tone: 'bad', text: `${plural(lapsed.length, 'supplier in use has', 'suppliers in use have')} lapsed paperwork: ${lapsed.slice(0, 3).map((r) => r.title).join(', ')}.` });
    const unreachable = inUse.filter((r) => !text(r.phone) && !text(r.email)).length;
    if (unreachable) out.push({ tone: 'warn', text: `${plural(unreachable, 'supplier in use has', 'suppliers in use have')} no phone or email on file.` });
    const expiring = inUse.filter((r) => VENDOR_PAPERS.some(([c, , warn]) => { const d = daysTo(r[c], today); return d !== null && d >= 0 && d <= warn; }));
    if (expiring.length) out.push({ tone: 'warn', text: `Paperwork ending soon: ${expiring.slice(0, 3).map((r) => r.title).join(', ')}.` });
    return out;
  },
  // Material suppliers often have neither paper on file, so only one that was entered is watched
  facts: (row, today) => [
    ...paperFacts(row, today, VENDOR_PAPERS.filter(([c]) => row[c])),
    ...(row.status !== 'On Hold' && !text(row.phone) && !text(row.email) ? [{ tone: 'warn' as const, text: 'No phone or email' }] : []),
    ...(!text(row.trade_category) ? [{ tone: 'warn' as const, text: 'No category' }] : []),
  ],
  check: (f, today) => [
    ...(!text(f.phone) && !text(f.email) ? ['No phone or email — orders will have no way to reach them.'] : []),
    ...(!text(f.trade_category) ? ['No category — this supplier will be hard to find by trade.'] : []),
    ...(f.status === 'Preferred' && VENDOR_PAPERS.some(([c]) => text(f[c]) && text(f[c]) < today) ? ['Paperwork on file has lapsed — a preferred supplier needs it current.'] : []),
  ],
  actions: [
    { id: 'prefer', label: 'Make preferred', from: ['Approved'], apply: (row, _a, today) => (VENDOR_PAPERS.some(([c]) => (daysTo(row[c], today) ?? 0) < 0) ? { error: 'Their paperwork on file has lapsed. Update it before making them preferred.' } : { status: 'Preferred', ...logged(row, today, 'Made a preferred supplier') }), done: 'Made a preferred supplier.' },
    step('approve', 'Approve', ['On Hold', 'Preferred'], 'Approved', 'Set to approved'),
    step('hold', 'Put on hold', ['Preferred', 'Approved'], 'On Hold', (a) => `On hold: ${a.what}`, [askWhat('Why')]),
    {
      id: 'papers',
      label: 'Update paperwork',
      from: ['Preferred', 'Approved', 'On Hold'],
      ask: [{ ...askWhen('Insurance ends', (r) => text(r.insurance_expiry), false), key: 'insurance' }, { ...askWhen('WCB clearance ends', (r) => text(r.wcb_clearance_expiry), false), key: 'wcb' }],
      apply: (row, a, today) => ((a.insurance && a.insurance <= today) || (a.wcb && a.wcb <= today) ? { error: 'Pick a date after today — that paperwork would already be lapsed.' } : a.insurance || a.wcb ? { ...(a.insurance && { insurance_expiry: a.insurance }), ...(a.wcb && { wcb_clearance_expiry: a.wcb }), ...logged(row, today, said(a.insurance && `Insurance to ${a.insurance}`, a.wcb && `WCB clearance to ${a.wcb}`)) } : { error: 'Enter at least one date.' }),
      done: 'Paperwork updated.',
    },
  ],
  calculator: {
    title: 'Early-payment discount',
    help: 'Whether terms like 2/10 net 30 are worth paying early for.',
    inputs: [
      { key: 'bill', label: 'Bill ($)' },
      { key: 'discount', label: 'Discount (%)', initial: '2' },
      { key: 'early', label: 'If paid within (days)', initial: '10' },
      { key: 'net', label: 'Otherwise due in (days)', initial: '30' },
    ],
    run: (v) => {
      const n = needNumbers(v, { bill: 'the bill', discount: 'the discount', early: 'the early days', net: 'the full term' });
      if (typeof n === 'string') return n;
      if (n.discount >= 100 || n.net <= n.early) return 'The full term has to be longer than the early one, and the discount under 100%.';
      const yearly = (n.discount / (100 - n.discount)) * (365 / (n.net - n.early)) * 100;
      return { lines: [['You save', dollars((n.bill * n.discount) / 100)], ['Same as a yearly return of', `${plain(yearly, 1)}%`]], note: 'Pay early if that beats the rate on your line of credit.' };
    },
  },
};

const SUB_PAPERS: [string, string, number][] = [['liability_expiry', 'Liability insurance', 30], ['wcb_clearance_expiry', 'WCB clearance', 14]];

/** The same rule the nightly check uses, so a status never changes overnight for no reason. */
export function complianceStatus(row: Record<string, unknown>, today: string): 'Compliant' | 'Expiring' | 'Non-Compliant' {
  const liability = daysTo(row.liability_expiry, today);
  const wcb = daysTo(row.wcb_clearance_expiry, today);
  if (liability === null || wcb === null || liability < 0 || wcb < 0) return 'Non-Compliant';
  return liability <= 30 || wcb <= 14 ? 'Expiring' : 'Compliant';
}

const SUB_ALL = ['Compliant', 'Expiring', 'Non-Compliant'];

const subCompliance: ModuleTools = {
  summary: (rows, today) => {
    const count = (s: string) => rows.filter((r) => complianceStatus(r, today) === s).length;
    const bare = rows.filter((r) => !r.safety_cert_verified).length;
    return [
      { label: 'Cleared to work', value: plain(count('Compliant') + count('Expiring')), caption: `of ${plural(rows.length, 'subtrade')}`, tone: 'good' },
      { label: 'Expiring soon', value: plain(count('Expiring')), tone: count('Expiring') ? 'warn' : 'good' },
      { label: 'Keep off site', value: plain(count('Non-Compliant')), tone: count('Non-Compliant') ? 'bad' : 'good' },
      { label: 'COR not verified', value: plain(bare), tone: bare ? 'warn' : 'good' },
    ];
  },
  findings: (rows, today) => {
    const out: Finding[] = [];
    const off = rows.filter((r) => complianceStatus(r, today) === 'Non-Compliant');
    if (off.length) out.push({ tone: 'bad', text: `Keep off site until paperwork is current: ${off.slice(0, 4).map((r) => r.title).join(', ')}.` });
    const bare = rows.filter((r) => !r.safety_cert_verified).length;
    if (bare) out.push({ tone: 'warn', text: `${plural(bare, 'subtrade has', 'subtrades have')} no COR or safety certificate verified.` });
    const expiring = rows.filter((r) => complianceStatus(r, today) === 'Expiring');
    if (expiring.length) out.push({ tone: 'warn', text: `Paperwork ending soon, renew before it lapses: ${expiring.slice(0, 3).map((r) => r.title).join(', ')}.` });
    const unreachable = rows.filter((r) => !text(r.contact_person)).length;
    if (unreachable) out.push({ tone: 'warn', text: `${plural(unreachable, 'subtrade has', 'subtrades have')} no contact named for renewal paperwork.` });
    return out;
  },
  facts: (row, today) => [
    ...paperFacts(row, today, SUB_PAPERS),
    ...(!row.safety_cert_verified ? [{ tone: 'warn' as const, text: 'COR not verified' }] : []),
    ...(!text(row.contact_person) ? [{ tone: 'warn' as const, text: 'No contact named' }] : []),
    ...(!text(row.wcb_account_number) ? [{ tone: 'warn' as const, text: 'No WCB account #' }] : []),
  ],
  actions: [
    {
      id: 'papers',
      label: 'Update paperwork',
      from: SUB_ALL,
      ask: [{ ...askWhen('Liability insurance ends', (r) => text(r.liability_expiry)), key: 'liability' }, { ...askWhen('WCB clearance ends', (r) => text(r.wcb_clearance_expiry)), key: 'wcb' }],
      apply: (row, a, today) => {
        if (a.liability <= today || a.wcb <= today) return { error: 'Pick dates after today — that paperwork would already be lapsed.' };
        const dates = { liability_expiry: a.liability, wcb_clearance_expiry: a.wcb };
        return { ...dates, status: complianceStatus(dates, today), ...logged(row, today, `Liability insurance to ${a.liability}. WCB clearance to ${a.wcb}`) };
      },
      done: 'Paperwork updated.',
    },
    { id: 'verify', label: 'Verify safety cert', from: SUB_ALL, when: (r) => !r.safety_cert_verified, ask: [askWho('Verified by')], apply: (row, a, today) => ({ safety_cert_verified: true, ...logged(row, today, `COR or safety certificate verified by ${a.who}`) }), done: 'Certificate verified.' },
  ],
  check: (f) => (!text(f.liability_expiry) || !text(f.wcb_clearance_expiry) ? ['Without both expiry dates this subtrade counts as not cleared.'] : []),
  calculator: {
    title: 'Holdback on a subtrade’s bill',
    help: 'What to pay now and what to keep. The percentage depends on your province’s lien act and the contract.',
    inputs: [
      { key: 'bill', label: 'Work billed before tax ($)' },
      { key: 'holdback', label: 'Holdback (%)', initial: '10' },
      { key: 'tax', label: 'GST or HST (%)', initial: '5' },
    ],
    run: (v) => {
      const n = needNumbers(v, { bill: 'the amount billed', holdback: 'the holdback', tax: 'the tax rate' });
      if (typeof n === 'string') return n;
      if (n.holdback > 100) return 'The holdback can’t be over 100%.';
      const kept = cents((n.bill * n.holdback) / 100);
      const now = n.bill - kept;
      const tax = cents((now * n.tax) / 100);
      return { lines: [['Holdback to keep', dollars(kept)], ['Tax on this payment', dollars(tax)], ['Pay now', dollars(now + tax)]], note: 'Here tax on the holdback is paid when the holdback is released. Check with your accountant.' };
    },
  },
};

const employees: ModuleTools = {
  summary: (rows, today) => {
    const active = on(rows, 'Active');
    const apprentices = active.filter((r) => r.trade === 'Apprentice').length;
    const journey = active.filter((r) => ['Journeyperson Electrician', 'Plumber', 'HVAC Technician', 'Carpenter', 'Foreman'].includes(String(r.trade))).length;
    const soon = within(active, 'ticket_expiry', today, 60).length;
    const expired = past(active, 'ticket_expiry', today).length;
    const costed = active.filter((r) => num(r.hourly_cost) !== null);
    return [
      { label: 'Active', value: plain(active.length), statuses: ['Active'] },
      { label: 'Apprentices to journeypersons', value: `${apprentices} : ${journey}`, caption: 'Foremen count as journeypersons here', tone: apprentices && !journey ? 'bad' : 'plain' },
      { label: 'Tickets ending in 60 days', value: plain(soon), tone: expired ? 'bad' : soon ? 'warn' : 'good', caption: expired ? `${plural(expired, 'ticket')} already expired` : undefined },
      { label: 'Average hourly cost', value: costed.length ? dollars(total(costed, 'hourly_cost') / costed.length) : '—' },
    ];
  },
  findings: (rows) => {
    const active = on(rows, 'Active');
    const bare = active.filter((r) => num(r.hourly_cost) === null).length;
    const unreachable = active.filter((r) => !text(r.phone) && !text(r.email)).length;
    const noTicket = active.filter((r) => !r.ticket_expiry).length;
    return [
      ...repeatFindings(active, 'email', 'Same email twice:'),
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'active employee has', 'active employees have')} no hourly cost, so their hours don’t show a labour cost on jobs.` }] : []),
      ...(unreachable ? [{ tone: 'warn' as const, text: `${plural(unreachable, 'active employee has', 'active employees have')} no phone or email on file.` }] : []),
      ...(noTicket ? [{ tone: 'warn' as const, text: `${plural(noTicket, 'active employee has', 'active employees have')} no ticket expiry date, so renewals will not be flagged.` }] : []),
    ];
  },
  facts: (row, today) =>
    row.status !== 'Active'
      ? []
      : [
          ...(row.ticket_expiry ? paperFacts(row, today, [['ticket_expiry', 'Ticket', 60]]) : [{ tone: 'warn' as const, text: 'No ticket expiry date' }]),
          ...(num(row.hourly_cost) === null ? [{ tone: 'warn' as const, text: 'No hourly cost' }] : []),
          ...(!text(row.phone) && !text(row.email) ? [{ tone: 'warn' as const, text: 'No phone or email' }] : []),
        ],
  check: (f, today) => [
    ...(f.status === 'Active' && !text(f.hourly_cost) ? ['No hourly cost — this employee’s timecard hours will not cost out on jobs.'] : []),
    ...(f.status === 'Active' && text(f.hourly_cost) && !(Number(f.hourly_cost) > 0) ? ['Hourly cost is $0 — their hours will cost out at nothing on every job.'] : []),
    ...(f.status === 'Active' && f.ticket_expiry && String(f.ticket_expiry) < today ? ['Ticket expiry is already past — renew it or this employee should not be on ticketed work.'] : []),
    ...(f.status === 'Active' && !text(f.trade) ? ['No trade picked — apprentice-to-journeyperson counts will miss them.'] : []),
    ...(f.status === 'Active' && !text(f.phone) && !text(f.email) ? ['No phone or email — the crew list will have no way to reach them.'] : []),
    ...(f.status === 'Active' && !text(f.ticket_expiry) ? ['No ticket expiry date — renewals will not be flagged.'] : []),
  ],
  actions: [
    {
      id: 'ticket',
      label: 'Renew ticket',
      from: ['Active', 'On Leave'],
      ask: [askWhen('New expiry date')],
      apply: (row, a, today) => (a.when <= today ? { error: 'Pick a date after today.' } : { ticket_expiry: a.when, ...logged(row, today, `Ticket renewed to ${a.when}`) }),
      done: 'Ticket renewed.',
    },
    step('leave', 'On leave', ['Active'], 'On Leave', (a) => said(`On leave from ${a.when}`), [askWhen('First day away', (_r, t) => t)]),
    step('back', 'Back to work', ['On Leave', 'Terminated'], 'Active', 'Back to work'),
    step('end', 'End employment', ['Active', 'On Leave'], 'Terminated', (a) => `Last day ${a.when}`, [askWhen('Last day', (_r, t) => t)]),
    {
      id: 'contact',
      label: 'Update contact',
      from: ['Active', 'On Leave'],
      ask: [
        { key: 'phone', label: 'Phone', type: 'text', placeholder: '306-555-0100' },
        { key: 'email', label: 'Email', type: 'text', placeholder: 'name@example.com' },
      ],
      apply: (row, a, today) => {
        if (!a.phone && !a.email) return { error: 'Enter a phone number, an email, or both.' };
        if (a.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) return { error: 'That email does not look right.' };
        return { ...(a.phone ? { phone: a.phone } : {}), ...(a.email ? { email: a.email } : {}), ...logged(row, today, 'Contact updated') };
      },
      done: 'Contact updated.',
    },
    {
      id: 'cost',
      label: 'Update hourly cost',
      from: ['Active', 'On Leave'],
      ask: [{ key: 'cost', label: 'Hourly cost ($/hr)', type: 'money', required: true, min: 0 }],
      apply: (row, a, today) => (Number(a.cost) > 0 ? { hourly_cost: Number(a.cost), ...logged(row, today, `Hourly cost set to ${dollars(Number(a.cost))}/h`) } : { error: 'Hourly cost has to be more than $0, or their hours cost out at nothing.' }),
      done: 'Hourly cost updated.',
    },
  ],
  calculator: {
    title: 'What an hour really costs you',
    help: 'Wage plus everything you pay on top. Use your own payroll rates; they change every year.',
    inputs: [
      { key: 'wage', label: 'Wage ($/hr)' },
      { key: 'vacation', label: 'Vacation and stat pay (%)' },
      { key: 'payroll', label: 'Employer CPP and EI (%)' },
      { key: 'wcb', label: 'WCB or WSIB ($ per $100)' },
      { key: 'benefits', label: 'Benefits and tools ($/hr)', initial: '0' },
      { key: 'billable', label: 'Hours that are billable (%)', initial: '85' },
    ],
    run: (v) => {
      const n = needNumbers(v, { wage: 'the wage', vacation: 'the vacation and stat pay', payroll: 'the employer CPP and EI', wcb: 'the WCB rate', benefits: 'the benefits', billable: 'the billable share' });
      if (typeof n === 'string') return n;
      if (!n.billable || n.billable > 100) return 'Billable hours have to be from 1 to 100%.';
      const gross = n.wage * (1 + n.vacation / 100);
      const cost = cents(gross * (1 + (n.payroll + n.wcb) / 100) + n.benefits);
      return { lines: [['Cost per paid hour', dollars(cost)], ['Cost per billable hour', dollars((cost / n.billable) * 100)]], note: 'Job costing uses the cost per paid hour. Quote from the billable one, then add overhead and profit.', fill: { hourly_cost: String(cost) } };
    },
  },
};

const hiring: ModuleTools = {
  summary: (rows) => {
    const hired = on(rows, 'Hired').length;
    return [
      { label: 'Applied', value: plain(on(rows, 'Applied').length), statuses: ['Applied'] },
      { label: 'Interviewing', value: plain(on(rows, 'Interview').length), statuses: ['Interview'] },
      { label: 'Offers out', value: plain(on(rows, 'Offer').length), statuses: ['Offer'] },
      { label: 'Hired', value: plain(hired), caption: `${percent(hired, hired + on(rows, 'Declined').length)} of those decided`, statuses: ['Hired'] },
    ];
  },
  findings: (rows, today) => {
    const live = on(rows, 'Applied', 'Interview', 'Offer');
    const stale = live.filter((r) => hiringStaleDays(r, today) > 7).length;
    const unreachable = live.filter((r) => !text(r.phone) && !text(r.email)).length;
    const noRole = live.filter((r) => !text(r.position)).length;
    const starts = on(rows, 'Offer', 'Hired').map((r) => ({ r, d: daysTo(offerStart(r), today) })).filter((x) => x.d !== null);
    const startPassed = starts.filter((x) => x.r.status === 'Offer' && x.d! < 0);
    const starting = starts.filter((x) => x.d! >= 0 && x.d! <= 7);
    return [
      ...repeatFindings(live, 'email', 'Same email twice:'),
      ...repeatFindings(live, 'phone', 'Same phone twice:'),
      ...(startPassed.length ? [{ tone: 'bad' as const, text: `${plural(startPassed.length, 'offer has', 'offers have')} a start date already past with no hire recorded: ${startPassed.slice(0, 3).map((x) => x.r.title).join(', ')}.` }] : []),
      ...(starting.length ? [{ tone: 'warn' as const, text: `Starting within a week — crew, tools and paperwork ready? ${starting.slice(0, 4).map((x) => `${x.r.title} (${offerStart(x.r)})`).join(', ')}.` }] : []),
      ...(stale ? [{ tone: 'warn' as const, text: `${plural(stale, 'candidate has', 'candidates have')} had no news for over a week. Good tradespeople do not wait.` }] : []),
      ...(unreachable ? [{ tone: 'warn' as const, text: `${plural(unreachable, 'candidate has', 'candidates have')} no phone or email, so there is no way to reach them.` }] : []),
      ...(noRole ? [{ tone: 'warn' as const, text: `${plural(noRole, 'candidate has', 'candidates have')} no position, so the pipeline does not show what job they are for.` }] : []),
    ];
  },
  facts: (row, today) => {
    const out: Finding[] = [];
    const start = daysTo(offerStart(row), today);
    if (['Offer', 'Hired'].includes(row.status) && start !== null) {
      if (start < 0) out.push({ tone: row.status === 'Offer' ? 'bad' : 'good', text: row.status === 'Offer' ? `Start date was ${plural(-start, 'day')} ago — hired or not?` : `Started ${plural(-start, 'day')} ago` });
      else out.push({ tone: start <= 7 ? 'warn' : 'good', text: start === 0 ? 'Starts today' : `Starts in ${plural(start, 'day')}` });
    }
    if (!['Applied', 'Interview', 'Offer'].includes(row.status)) return out;
    if (!text(row.phone) && !text(row.email)) out.push({ tone: 'warn', text: 'No phone or email' });
    const interview = latestLog(row, /^Interview (\d{4}-\d{2}-\d{2})/);
    if (row.status === 'Interview' && interview) {
      const d = daysTo(interview.match[1], today);
      if (d !== null && d < 0) out.push({ tone: 'warn', text: `Interview was ${plural(-d, 'day')} ago — decide or book the next step` });
      else if (d !== null) out.push({ tone: 'good', text: d === 0 ? 'Interview today' : `Interview in ${plural(d, 'day')}` });
    }
    const waited = hiringStaleDays(row, today);
    if (waited > 7) out.push({ tone: 'warn', text: row.status === 'Offer' ? `Offer out ${plural(waited, 'day')} with no answer` : `No news for ${plural(waited, 'day')}` });
    return out;
  },
  check: (f) => [
    ...(!text(f.phone) && !text(f.email) ? ['No phone or email — there will be no way to reach this candidate.'] : []),
    ...(!text(f.position) ? ['No position — the pipeline will not show what job this is for.'] : []),
  ],
  actions: [
    {
      id: 'interview', label: 'Book interview', from: ['Applied', 'Interview'],
      ask: [askWhen('Interview date', (_r, t) => addDays(t, 2)), askWho('Interviewer')],
      apply: (row, a, today) =>
        a.when < today ? { error: 'That interview date has passed. Pick today or later.' }
        : !text(row.phone) && !text(row.email) ? { error: 'No phone or email on this candidate. Add one with Edit first, or there is no way to tell them.' }
        : { status: 'Interview', ...logged(row, today, `Interview ${a.when} with ${a.who}`) },
      done: 'Interview booked.',
    },
    {
      id: 'offer', label: 'Make offer', from: ['Interview'],
      ask: [{ key: 'wage', label: 'Wage offered ($/hr)', type: 'money', required: true, min: 0 }, askWhen('Start date')],
      apply: (row, a, today) =>
        !(Number(a.wage) > 0) ? { error: 'Enter the wage offered, above $0 an hour.' }
        : a.when < today ? { error: 'The start date has passed. Pick today or later.' }
        : !text(row.position) ? { error: 'No position on this candidate. Add it with Edit first, so the offer says what job it is for.' }
        : !text(row.phone) && !text(row.email) ? { error: 'No phone or email on this candidate. Add one with Edit first, or the offer cannot reach them.' }
        : { status: 'Offer', ...logged(row, today, `Offered ${dollars(Number(a.wage))}/h, start ${a.when}`) },
      done: 'Offer recorded.',
    },
    {
      id: 'hire', label: 'Hired', from: ['Offer'],
      apply: (row, _a, today) =>
        !text(row.phone) && !text(row.email) ? { error: 'No phone or email on this candidate. Add one with Edit first — payroll and the crew list will need it.' }
        : { status: 'Hired', ...logged(row, today, 'Offer accepted') },
      done: 'Hired. Add them in Employees so timecards and job costing pick them up.',
    },
    {
      id: 'contact', label: 'Update contact', from: ['Applied', 'Interview', 'Offer'],
      ask: [
        { key: 'phone', label: 'Phone', type: 'text', placeholder: '306-555-0100' },
        { key: 'email', label: 'Email', type: 'text', placeholder: 'name@example.com' },
      ],
      apply: (row, a, today) => {
        if (!a.phone && !a.email) return { error: 'Enter a phone number, an email, or both.' };
        if (a.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) return { error: 'That email does not look right.' };
        return { ...(a.phone ? { phone: a.phone } : {}), ...(a.email ? { email: a.email } : {}), ...logged(row, today, 'Contact updated') };
      },
      done: 'Contact updated.',
    },
    step('decline', 'Declined', ['Applied', 'Interview', 'Offer'], 'Declined', (a) => `Declined: ${a.what}`, [askWhat('Reason')]),
    step('reopen', 'Reopen', ['Declined'], 'Applied', 'Back in the pipeline'),
  ],
  calculator: {
    title: 'What this hire costs',
    help: 'The wage plus payroll burden, over a week, a month and the first year. Use your own burden rate.',
    inputs: [
      { key: 'wage', label: 'Wage ($/hr)' },
      { key: 'hours', label: 'Hours a week', initial: '40' },
      { key: 'burden', label: 'Vacation, CPP, EI, WCB and benefits (%)', initial: '25' },
      { key: 'weeks', label: 'Weeks worked a year', initial: '50' },
    ],
    run: (v) => {
      const n = needNumbers(v, { wage: 'the wage', hours: 'the hours a week', burden: 'the burden', weeks: 'the weeks worked' });
      if (typeof n === 'string') return n;
      if (!n.wage) return 'Enter the wage, above $0 an hour.';
      if (!n.hours || n.hours > 80 || !n.weeks || n.weeks > 52 || n.burden > 150) return 'Hours a week run 1 to 80, weeks a year 1 to 52, and burden up to 150%.';
      const weekly = cents(n.wage * n.hours * (1 + n.burden / 100));
      return { lines: [['Cost a week', dollars(weekly)], ['Cost a month', dollars((weekly * n.weeks) / 12)], ['First year', dollars(weekly * n.weeks)]], note: 'Before truck, tools, training and the hours a new hand is not yet billable.' };
    },
  },
};

/** Days since the last pipeline step was logged, so editing a typo never resets the clock. */
function hiringStaleDays(row: ToolRow, today: string): number {
  const stepped = latestLog(row, /^(Interview|Offered|Declined|Back in the pipeline)/)?.logged;
  return -(daysTo(stepped ?? row.created_at, today) ?? 0);
}

/** The start date written on the offer, or null if no offer was logged. */
function offerStart(row: ToolRow): string | null {
  return latestLog(row, /^Offered .*start (\d{4}-\d{2}-\d{2})/)?.match[1] ?? null;
}

/** Days until the due-back date written when it was sent out; negative once late, null if none was set. */
function equipmentDueBack(row: ToolRow, today: string): number | null {
  const due = latestLog(row, /due back (\d{4}-\d{2}-\d{2})/)?.match[1];
  return due ? daysTo(due, today) : null;
}

const equipment: ModuleTools = {
  summary: (rows) => {
    const down = on(rows, 'In Repair').length;
    const working = on(rows, 'In Yard', 'On Site').length;
    return [
      { label: 'On site', value: plain(on(rows, 'On Site').length), statuses: ['On Site'] },
      { label: 'In the yard', value: plain(on(rows, 'In Yard').length), statuses: ['In Yard'] },
      { label: 'In repair', value: plain(down), tone: down ? 'warn' : 'good', statuses: ['In Repair'] },
      { label: 'In use', value: percent(on(rows, 'On Site').length, working), caption: 'Share of working equipment on a job' },
    ];
  },
  findings: (rows, today) => {
    const bare = on(rows, 'On Site').filter((r) => !text(r.location)).length;
    const untagged = on(rows, 'In Yard', 'On Site', 'In Repair').filter((r) => !text(r.asset_tag)).length;
    const late = on(rows, 'On Site').filter((r) => equipmentDueBack(r, today) !== null && equipmentDueBack(r, today)! < 0).length;
    const repairOld = on(rows, 'In Repair').filter((r) => repairDays(r, today) > 14).length;
    const longOut = on(rows, 'On Site').filter((r) => equipmentDueBack(r, today) === null && outDays(r, today) > 30).length;
    return [
      ...repeatFindings(rows, 'asset_tag', 'Asset tag'),
      ...repeatFindings(rows, 'serial_number', 'Serial number'),
      ...(late ? [{ tone: 'bad' as const, text: `${plural(late, 'item is', 'items are')} past the day it was due back.` }] : []),
      ...(repairOld ? [{ tone: 'warn' as const, text: `${plural(repairOld, 'item has', 'items have')} been in repair over two weeks. Chase the shop or price a replacement.` }] : []),
      ...(longOut ? [{ tone: 'warn' as const, text: `${plural(longOut, 'item has', 'items have')} been out over 30 days with no due-back date.` }] : []),
      ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'item is', 'items are')} on site with no location.` }] : []),
      ...(untagged ? [{ tone: 'warn' as const, text: `${plural(untagged, 'item has', 'items have')} no asset tag, so two of the same thing cannot be told apart.` }] : []),
    ];
  },
  facts: (row, today) => {
    const out: Finding[] = [];
    if (row.status === 'On Site') {
      const due = equipmentDueBack(row, today);
      if (due !== null && due < 0) out.push({ tone: 'bad', text: `Due back ${plural(-due, 'day')} ago` });
      else if (due !== null && due <= 3) out.push({ tone: 'warn', text: due === 0 ? 'Due back today' : `Due back in ${plural(due, 'day')}` });
      const away = outDays(row, today);
      if (due === null && away > 30) out.push({ tone: 'warn', text: `Out ${plural(away, 'day')} with no due-back date` });
      if (!text(row.location)) out.push({ tone: 'warn', text: 'No location recorded' });
    }
    if (row.status === 'In Repair') {
      const days = repairDays(row, today);
      if (days > 7) out.push({ tone: 'warn', text: `In repair ${plural(days, 'day')} — chase the shop` });
      const back = daysTo(latestLog(row, /expected back (\d{4}-\d{2}-\d{2})/)?.match[1], today);
      if (back !== null && back < 0) out.push({ tone: 'bad', text: `Shop said back ${plural(-back, 'day')} ago` });
      else if (back !== null && back <= 2) out.push({ tone: 'warn', text: back === 0 ? 'Expected back today' : `Expected back in ${plural(back, 'day')}` });
    }
    if (row.status !== 'Retired' && !text(row.asset_tag)) out.push({ tone: 'warn', text: 'No asset tag' });
    if (['On Site', 'In Repair'].includes(row.status) && !text(row.serial_number)) out.push({ tone: 'warn', text: 'No serial # — insurance and warranty claims will ask for it' });
    return out;
  },
  check: (f) => [
    ...(f.status !== 'Retired' && !text(f.asset_tag) ? ['No asset tag — this item cannot be told apart from another of the same thing.'] : []),
    ...(f.status === 'On Site' && !text(f.location) ? ['On site with no location — nobody will know where to find it.'] : []),
    ...(f.status !== 'Retired' && !text(f.serial_number) ? ['No serial # — insurance and warranty claims will ask for it.'] : []),
  ],
  actions: [
    {
      id: 'send', label: 'Send to site', from: ['In Yard', 'On Site'],
      ask: [{ key: 'where', label: 'Which site', type: 'text', required: true }, askWho('Who has it'), askWhen('Due back (optional)', undefined, false)],
      apply: (row, a, today) =>
        a.when && a.when < today ? { error: 'The due-back date has passed. Pick today or later, or leave it blank.' }
        : { status: 'On Site', location: a.where, ...logged(row, today, said(`To ${a.where} with ${a.who}`, a.when && `due back ${a.when}`)) },
      done: 'Sent to site.',
    },
    step('return', 'Back in yard', ['On Site', 'In Repair'], 'In Yard', 'Back in the yard', [], () => ({ location: 'Yard' })),
    {
      id: 'repair', label: 'Send for repair', from: ['In Yard', 'On Site'],
      ask: [askWho('Repair shop'), askWhat('What is wrong'), askWhen('Expected back (optional)', undefined, false)],
      apply: (row, a, today) =>
        a.when && a.when < today ? { error: 'The expected-back date has passed. Pick today or later, or leave it blank.' }
        : { status: 'In Repair', location: a.who, ...logged(row, today, said(`To ${a.who} for repair: ${a.what}`, a.when && `expected back ${a.when}`)) },
      done: 'Sent for repair.',
    },
    step('retire', 'Retire', ['In Yard', 'On Site', 'In Repair'], 'Retired', (a) => `Retired: ${a.what}`, [askWhat('Sold, scrapped or stolen')]),
    step('restore', 'Restore', ['Retired'], 'In Yard', 'Restored to the yard', [], () => ({ location: 'Yard' })),
  ],
  calculator: {
    title: 'Buy it or rent it',
    help: 'What a day’s use costs if you own it, against the rental rate.',
    inputs: [
      { key: 'price', label: 'Purchase price ($)' },
      { key: 'resale', label: 'Resale value later ($)', initial: '0' },
      { key: 'years', label: 'Years you would keep it', initial: '5' },
      { key: 'upkeep', label: 'Yearly upkeep ($)', initial: '0' },
      { key: 'days', label: 'Days used a year' },
      { key: 'rent', label: 'Rental per day ($)' },
    ],
    run: (v) => {
      const n = needNumbers(v, { price: 'the purchase price', resale: 'the resale value', years: 'the years', upkeep: 'the upkeep', days: 'the days used', rent: 'the rental rate' });
      if (typeof n === 'string') return n;
      if (!n.price || !n.years || n.years > 50 || !n.days || n.days > 366 || !n.rent) return 'Enter a price, 1 to 50 years, 1 to 366 days used a year, and the rental rate.';
      if (n.resale > n.price) return 'Resale value is above the purchase price — check those two figures.';
      const yearly = Math.max(0, n.price - n.resale) / n.years + n.upkeep;
      const even = Math.ceil(yearly / n.rent - 1e-9);
      return { lines: [['Owning, per day used', dollars(yearly / n.days)], ['Buying pays from', `${plural(even, 'day')} a year`], ['Cheaper for you', n.days >= even ? 'Buy' : 'Rent']], note: 'Leaves out financing and tax.' };
    },
  },
};

/** Days since it was last sent to a site. */
function outDays(row: ToolRow, today: string): number {
  const sent = latestLog(row, /^To .+ with /)?.logged;
  return sent ? -(daysTo(sent, today) ?? 0) : 0;
}

/** Days since it went in for repair. */
function repairDays(row: ToolRow, today: string): number {
  const since = latestLog(row, / for repair:/)?.logged;
  return since ? -(daysTo(since, today) ?? 0) : 0;
}

/** Days a rental has run since it started (the start date logged on it, else the day it was entered), at the daily rate. */
export function rentalSoFar(row: ToolRow, today: string): { days: number; cost: number } | null {
  const rate = num(row.daily_rate);
  const loggedStart = latestLog(row, /^On rent from (\d{4}-\d{2}-\d{2})/)?.match[1];
  const started = daysTo(loggedStart ?? row.created_at, today);
  if (rate === null || started === null) return null;
  const stopped = row.status !== 'On Rent' ? daysTo(row.off_rent_date, today) : 0;
  const days = Math.max(1, Math.min(0, stopped ?? 0) - started + 1);
  return { days, cost: cents(days * rate) };
}

/** The cheapest mix of 28-day, weekly and daily rates that covers the days. */
export function cheapestRental(days: number, rates: { day: number; week: number; month: number }): { months: number; weeks: number; days: number; cost: number } {
  let best = { months: 0, weeks: 0, days, cost: days * rates.day };
  for (let m = 0; m <= Math.ceil(days / 28); m++) {
    if (m && !rates.month) break;
    const afterMonths = Math.max(0, days - m * 28);
    for (let w = 0; w <= Math.ceil(afterMonths / 7); w++) {
      if (w && !rates.week) break;
      const rest = Math.max(0, afterMonths - w * 7);
      const cost = m * rates.month + w * rates.week + rest * rates.day;
      if (cost < best.cost) best = { months: m, weeks: w, days: rest, cost };
    }
  }
  return best;
}

const rentals: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'On Rent');
    const late = past(live, 'off_rent_date', today);
    const soFar = live.reduce((s, r) => s + (rentalSoFar(r, today)?.cost ?? 0), 0);
    return [
      { label: 'On rent', value: plain(live.length), statuses: ['On Rent'] },
      { label: 'Costing you each day', value: dollars(total(live, 'daily_rate')) },
      { label: 'Run up so far', value: dollars(soFar), caption: 'From each start date, at the daily rate' },
      { label: 'Past off-rent date', value: plain(late.length), tone: late.length ? 'bad' : 'good' },
    ];
  },
  findings: (rows, today) => {
    const waitingRows = on(rows, 'Called Off');
    const waiting = waitingRows.length;
    const stalePickup = waitingRows.filter((r) => { const c = loggedOn(r, 'Called off'); return c !== null && -(daysTo(c, today) ?? 0) > 3; }).length;
    const live = on(rows, 'On Rent');
    const noJob = live.filter((r) => !text(r.project_id)).length;
    const noRate = live.filter((r) => !(num(r.daily_rate) ?? 0)).length;
    const late = past(live, 'off_rent_date', today);
    const burn = total(late, 'daily_rate');
    return [
      ...(late.length ? [{ tone: 'bad' as const, text: `${plural(late.length, 'rental is', 'rentals are')} past the off-rent date and still costing ${dollars(burn)} a day.` }] : []),
      ...(stalePickup ? [{ tone: 'bad' as const, text: `${plural(stalePickup, 'called-off rental has', 'called-off rentals have')} waited over 3 days for pickup. Call the supplier again and keep the confirmation number.` }] : []),
      ...(waiting ? [{ tone: 'warn' as const, text: `${plural(waiting, 'rental is', 'rentals are')} called off and waiting for pickup. Keep the call-off number until the last bill is right.` }] : []),
      ...(noJob ? [{ tone: 'warn' as const, text: `${plural(noJob, 'rental on rent has', 'rentals on rent have')} no project, so the cost will not land on a job.` }] : []),
      ...(noRate ? [{ tone: 'warn' as const, text: `${plural(noRate, 'rental on rent has', 'rentals on rent have')} no daily rate, so what they cost is invisible.` }] : []),
    ];
  },
  facts: (row, today) => {
    const out: Finding[] = [];
    if (row.status === 'On Rent') {
      const ran = rentalSoFar(row, today);
      if (ran) out.push({ tone: 'warn', text: `${plural(ran.days, 'day')}, about ${dollars(ran.cost)}` });
      const off = daysTo(row.off_rent_date, today);
      if (off !== null && off < 0) out.push({ tone: 'bad', text: `Past off-rent by ${plural(-off, 'day')}` });
      else if (off !== null && off <= 2) out.push({ tone: 'warn', text: off === 0 ? 'Off-rent today' : `Off-rent in ${plural(off, 'day')}` });
      if (!text(row.supplier)) out.push({ tone: 'warn', text: 'No supplier recorded' });
      if (!(num(row.daily_rate) ?? 0)) out.push({ tone: 'warn', text: 'No daily rate — the running cost is invisible' });
    }
    if (row.status === 'Called Off') {
      const called = loggedOn(row, 'Called off');
      const waited = called ? -(daysTo(called, today) ?? 0) : 0;
      out.push({ tone: waited > 3 ? 'bad' : 'warn', text: waited > 0 ? `Waiting for pickup ${plural(waited, 'day')}` : 'Waiting for pickup' });
    }
    return out;
  },
  actions: [
    {
      id: 'calloff', label: 'Call off', from: ['On Rent'],
      ask: [askWhen('Off rent from', (_r, t) => t), { key: 'ref', label: 'Confirmation number', type: 'text', required: true }],
      apply: (row, a, today) =>
        a.when > today ? { error: 'Off-rent cannot start in the future — it is still on rent until then. Use Keep longer to move the date, or call off on the day.' }
        : { status: 'Called Off', off_rent_date: a.when, ...logged(row, today, `Called off ${a.when}, confirmation ${a.ref}`) },
      done: 'Called off. Keep the confirmation number until the last bill is right.',
    },
    {
      id: 'returned', label: 'Returned', from: ['Called Off', 'On Rent'],
      ask: [askWhen('Picked up or dropped off', (_r, t) => t), askWhat('Condition and fuel', false)],
      apply: (row, a, today) => {
        if (a.when > today) return { error: 'That return date is in the future.' };
        const start = latestLog(row, /^On rent from (\d{4}-\d{2}-\d{2})/)?.match[1];
        if (start && a.when < start) return { error: `It went on rent ${start}, so it cannot have come back ${a.when}.` };
        return { status: 'Returned', ...(row.status === 'On Rent' ? { off_rent_date: a.when } : {}), ...logged(row, today, said(`Returned ${a.when}`, a.what)) };
      },
      done: 'Returned.',
    },
    { id: 'extend', label: 'Keep longer', from: ['On Rent'], ask: [askWhen('New off-rent date', (r, t) => text(r.off_rent_date) || t)], apply: (row, a, today) => (a.when < today ? { error: 'That date has passed.' } : text(row.off_rent_date) && a.when <= text(row.off_rent_date) ? { error: `It is already off-rent ${text(row.off_rent_date)}. Pick a later date to keep it longer.` } : { off_rent_date: a.when, ...logged(row, today, `Kept until ${a.when}`) }), done: 'Off-rent date changed.' },
    { id: 'startdate', label: 'Set start date', from: ['On Rent', 'Called Off'], ask: [askWhen('On rent from')], apply: (row, a, today) => (a.when > today ? { error: 'The start date cannot be in the future.' } : { ...logged(row, today, `On rent from ${a.when}`) }), done: 'Start date set. The running cost counts from it.' },
  ],
  check: (f, today) => [
    ...(!text(f.off_rent_date) ? ['Add an off-rent date, so you are reminded before it runs on.'] : []),
    ...(f.status === 'On Rent' && text(f.off_rent_date) && text(f.off_rent_date) < today ? ['The off-rent date has passed but this is still On Rent — call it off, return it, or keep it longer.'] : []),
    ...(!text(f.supplier) ? ['No supplier — the call-off call will start with finding the number.'] : []),
    ...(!(num(f.daily_rate) ?? 0) ? ['No daily rate — what this rental is costing will not show anywhere.'] : []),
    ...(!text(f.project_id) ? ['No project — this rental cost will not land on a job.'] : []),
  ],
  calculator: {
    title: 'Cheapest way to rent it',
    help: 'Finds the best mix of daily, weekly and 4-week rates for the days you need.',
    inputs: [
      { key: 'days', label: 'Days needed' },
      { key: 'day', label: 'Daily rate ($)' },
      { key: 'week', label: 'Weekly rate ($)', initial: '0' },
      { key: 'month', label: '4-week rate ($)', initial: '0' },
      { key: 'delivery', label: 'Delivery and pickup ($)', initial: '0' },
      { key: 'waiver', label: 'Damage waiver (%)', initial: '0' },
    ],
    run: (v) => {
      const n = needNumbers(v, { days: 'the days needed', day: 'the daily rate', week: 'the weekly rate', month: 'the 4-week rate', delivery: 'delivery and pickup', waiver: 'the damage waiver' });
      if (typeof n === 'string') return n;
      const days = Math.ceil(n.days);
      if (!days || days > 1500 || !n.day) return 'Enter the daily rate, and from 1 to 1,500 days.';
      if (n.waiver > 100) return 'The damage waiver cannot be over 100%.';
      const best = cheapestRental(days, n);
      const totalCost = cents(best.cost * (1 + n.waiver / 100) + n.delivery);
      const mix = [best.months && plural(best.months, '4-week period'), best.weeks && plural(best.weeks, 'week'), best.days && plural(best.days, 'day')].filter(Boolean).join(' + ');
      return { lines: [['Book it as', mix], ['Rent', dollars(best.cost)], ['All-in cost', dollars(totalCost)], ['Saved against the daily rate', dollars(days * n.day - best.cost)]], note: 'All-in adds delivery, pickup and the damage waiver. Before fuel and tax. The daily rate saved is the all-in cost spread over the days.', fill: { daily_rate: String(cents(totalCost / days)) } };
    },
  },
};

/** Service is due by kilometres (within 500) or by date (reached), whichever comes first. */
function fleetServiceDue(row: ToolRow, today: string): boolean {
  const at = num(row.next_service_km);
  const now = num(row.mileage);
  const byKm = at !== null && now !== null && at - now <= 500;
  const byDate = (daysTo(row.next_service_date, today) ?? 1) <= 0;
  return byKm || byDate;
}

const fleet: ModuleTools = {
  summary: (rows, today) => {
    const due = on(rows, 'Service Due').length;
    const out = on(rows, 'Out of Service').length;
    const rolling = on(rows, 'Operational', 'Service Due');
    const soon = within(rolling, 'next_service_date', today, 30).length;
    const overdue = past(rolling, 'next_service_date', today).length;
    return [
      { label: 'On the road', value: plain(on(rows, 'Operational').length), statuses: ['Operational'] },
      { label: 'Service due', value: plain(due), tone: due ? 'warn' : 'good', statuses: ['Service Due'] },
      { label: 'Out of service', value: plain(out), tone: out ? 'bad' : 'good', statuses: ['Out of Service'] },
      { label: 'Service in 30 days', value: plain(soon), tone: overdue ? 'bad' : soon ? 'warn' : 'good', caption: overdue ? `${plural(overdue, 'vehicle is', 'vehicles are')} already past the service date` : undefined },
    ];
  },
  findings: (rows, today) => {
    const overdue = on(rows, 'Operational', 'Service Due').filter((r) => fleetServiceDue(r, today) && r.status === 'Operational').length;
    const rolling = on(rows, 'Operational', 'Service Due');
    const noTrigger = rolling.filter((r) => !text(r.next_service_date) && num(r.next_service_km) === null).length;
    const noId = rows.filter((r) => !text(r.unit_number) && !text(r.plate)).length;
    const downLong = on(rows, 'Out of Service').filter((r) => { const since = loggedOn(r, 'Out of service'); return since !== null && -(daysTo(since, today) ?? 0) > 14; }).length;
    return [
      ...repeatFindings(rows, 'unit_number', 'Unit number'),
      ...repeatFindings(rows, 'plate', 'Plate'),
      ...(overdue ? [{ tone: 'warn' as const, text: `${plural(overdue, 'vehicle is', 'vehicles are')} due for service by date or kilometres but still marked Operational.` }] : []),
      ...(downLong ? [{ tone: 'warn' as const, text: `${plural(downLong, 'vehicle has', 'vehicles have')} been out of service over two weeks.` }] : []),
      ...(noTrigger ? [{ tone: 'warn' as const, text: `${plural(noTrigger, 'vehicle has', 'vehicles have')} no next service date or kilometres, so nothing will flag service coming due.` }] : []),
      ...(noId ? [{ tone: 'warn' as const, text: `${plural(noId, 'vehicle has', 'vehicles have')} no unit number or plate.` }] : []),
    ];
  },
  facts: (row, today) => {
    const out: Finding[] = [];
    if (!text(row.unit_number) && !text(row.plate)) out.push({ tone: 'warn', text: 'No unit # or plate' });
    if (row.status === 'Out of Service') {
      const since = loggedOn(row, 'Out of service');
      const days = since ? -(daysTo(since, today) ?? 0) : 0;
      if (days > 0) out.push({ tone: days > 14 ? 'bad' : 'warn', text: `Off the road ${plural(days, 'day')}` });
      return out;
    }
    if (!text(row.next_service_date) && num(row.next_service_km) === null) out.push({ tone: 'warn', text: 'No service date or km set' });
    const at = num(row.next_service_km);
    const now = num(row.mileage);
    if (at !== null && now !== null) {
      const left = at - now;
      if (left < 0) out.push({ tone: 'bad', text: `${plain(-left, 0)} km past service` });
      else if (left <= 500) out.push({ tone: 'warn', text: `${plain(left, 0)} km to service` });
    }
    const d = daysTo(row.next_service_date, today);
    if (d !== null && d < 0) out.push({ tone: 'bad', text: `Service date passed ${plural(-d, 'day')} ago` });
    else if (d !== null && d <= 30) out.push({ tone: 'warn', text: d === 0 ? 'Service due today' : `Service in ${plural(d, 'day')}` });
    return out;
  },
  check: (f) => [
    ...(!text(f.unit_number) && !text(f.plate) ? ['No unit number or plate — this vehicle cannot be told apart from the rest of the fleet.'] : []),
    ...(num(f.next_service_km) !== null && num(f.mileage) !== null && num(f.next_service_km)! <= num(f.mileage)! ? ['The next service is at or behind the odometer. It will read as past due until it is serviced or corrected.'] : []),
    ...(!text(f.next_service_date) && num(f.next_service_km) === null ? ['No next service date or kilometres — nothing will flag this vehicle when service comes due.'] : []),
  ],
  actions: [
    {
      id: 'odometer',
      label: 'Update km',
      from: ['Operational', 'Service Due', 'Out of Service'],
      ask: [askNumber('km', 'Odometer (km)')],
      apply: (row, a, today) => {
        const km = Number(a.km);
        const now = num(row.mileage);
        if (!Number.isInteger(km) || km > 2_000_000) return { error: 'Enter the odometer in whole kilometres.' };
        if (now !== null && km < now) return { error: `The last reading was ${plain(now, 0)} km. Edit the vehicle if that was wrong.` };
        return { mileage: km, ...(row.status === 'Operational' && fleetServiceDue({ ...row, mileage: km }, today) ? { status: 'Service Due' } : {}) };
      },
      done: 'Odometer updated.',
    },
    {
      id: 'serviced',
      label: 'Serviced',
      from: ['Operational', 'Service Due', 'Out of Service'],
      ask: [askNumber('km', 'Odometer at service (km)', true, (r) => String(num(r.mileage) ?? '')), askNumber('next', 'Next service at (km)'), askWhen('Next service date', undefined, false), askWhat('Work done', false)],
      apply: (row, a, today) =>
        Number(a.next) <= Number(a.km) ? { error: 'The next service has to be after this one.' }
        : a.when && a.when <= today ? { error: 'The next service date has to be after today.' }
        : { status: 'Operational', mileage: Math.max(num(row.mileage) ?? 0, Number(a.km)), next_service_km: Number(a.next), ...(a.when ? { next_service_date: a.when } : {}), ...logged(row, today, said(`Serviced at ${plain(Number(a.km), 0)} km, next at ${plain(Number(a.next), 0)} km`, a.what)) },
      done: 'Service recorded.',
    },
    step('down', 'Take off road', ['Operational', 'Service Due'], 'Out of Service', (a) => `Out of service: ${a.what}`, [askWhat('Why')]),
    {
      id: 'up',
      label: 'Back on road',
      from: ['Out of Service'],
      apply: (row, _a, today) => {
        const due = fleetServiceDue(row, today);
        return { status: due ? 'Service Due' : 'Operational', ...logged(row, today, due ? 'Back in service, service due' : 'Back in service') };
      },
      done: 'Back on the road.',
    },
  ],
  calculator: {
    title: 'Cost of a trip',
    help: 'Fuel and running cost for mobilisation or a service call, so it makes it onto the quote.',
    inputs: [
      { key: 'km', label: 'Round trip (km)' },
      { key: 'trips', label: 'Trips', initial: '1' },
      { key: 'litres', label: 'Fuel use (L/100 km)' },
      { key: 'fuel', label: 'Fuel price ($/L)' },
      { key: 'wear', label: 'Other running cost ($/km)', initial: '0' },
    ],
    run: (v) => {
      const n = needNumbers(v, { km: 'the distance', trips: 'the trips', litres: 'the fuel use', fuel: 'the fuel price', wear: 'the running cost' });
      if (typeof n === 'string') return n;
      if (!n.km || !n.trips || n.trips > 1000 || !n.litres || n.litres > 100 || !n.fuel) return 'Enter the distance, trips, fuel use (up to 100 L/100 km) and fuel price.';
      const km = n.km * n.trips;
      const fuel = (km * n.litres * n.fuel) / 100;
      return { lines: [['Distance', `${plain(km)} km`], ['Fuel', dollars(fuel)], ['Total', dollars(fuel + km * n.wear)]] };
    },
  },
};

const maintenance: ModuleTools = {
  summary: (rows, today) => {
    const booked = on(rows, 'Scheduled');
    const late = past(on(rows, 'Scheduled', 'In Progress'), 'due_date', today).length;
    const year = on(rows, 'Complete').filter((r) => String(loggedOn(r, 'Complete') ?? r.due_date ?? r.created_at ?? '').startsWith(today.slice(0, 4)));
    return [
      { label: 'Due in 14 days', value: plain(within(booked, 'due_date', today, 14).length) },
      { label: 'Overdue', value: plain(late), tone: late ? 'bad' : 'good' },
      { label: 'In progress', value: plain(on(rows, 'In Progress').length), statuses: ['In Progress'] },
      { label: 'Spent this year', value: dollars(total(year, 'cost')), statuses: ['Complete'] },
    ];
  },
  findings: (rows, today) => {
    const assets = new Map<string, { name: string; n: number; sum: number }>();
    for (const r of on(rows, 'Complete')) {
      if (!text(r.asset)) continue;
      const key = same(r.asset);
      const a = assets.get(key) ?? { name: text(r.asset), n: 0, sum: 0 };
      assets.set(key, { name: a.name, n: a.n + 1, sum: a.sum + (num(r.cost) ?? 0) });
    }
    const worst = [...assets.values()].sort((a, b) => b.sum - a.sum)[0];
    const open = on(rows, 'Scheduled', 'In Progress');
    const late = past(open, 'due_date', today).length;
    const noAsset = open.filter((r) => !text(r.asset)).length;
    const noDue = open.filter((r) => !text(r.due_date)).length;
    const seenWork = new Map<string, ToolRow[]>();
    for (const r of open) {
      if (!text(r.asset)) continue;
      const k = `${same(r.title)}|${same(r.asset)}`;
      seenWork.set(k, [...(seenWork.get(k) ?? []), r]);
    }
    const dupes = [...seenWork.values()].filter((g) => g.length > 1).map((g) => ({ value: text(g[0].title), rows: g }));
    return [
      ...(late ? [{ tone: 'bad' as const, text: `${plural(late, 'work order is', 'work orders are')} past due, including any already started.` }] : []),
      ...(dupes.length ? [{ tone: 'warn' as const, text: `Same work open twice on one asset: ${dupes.slice(0, 3).map((g) => `${g.value} (${text(g.rows[0].asset) || 'no asset'})`).join(', ')}.` }] : []),
      ...(worst && worst.n > 1 && worst.sum > 0 ? [{ tone: 'warn' as const, text: `${worst.name} has cost the most: ${dollars(worst.sum)} over ${plural(worst.n, 'job')}.` }] : []),
      ...(noAsset ? [{ tone: 'warn' as const, text: `${plural(noAsset, 'open work order has', 'open work orders have')} no asset named, so the cost will not add up against anything.` }] : []),
      ...(noDue ? [{ tone: 'warn' as const, text: `${plural(noDue, 'open work order has', 'open work orders have')} no due date, so it will never flag overdue.` }] : []),
    ];
  },
  facts: (row, today) => {
    if (row.status === 'Complete') {
      const done = loggedOn(row, 'Complete');
      const cost = num(row.cost);
      return [{ tone: 'good' as const, text: said(done ? `Completed ${done}` : undefined, cost !== null ? dollars(cost) : 'No cost recorded') }];
    }
    const d = daysTo(row.due_date, today);
    const out: Finding[] = [];
    if (d !== null && d < 0) out.push({ tone: 'bad', text: `Overdue by ${plural(-d, 'day')}` });
    else if (d !== null && d <= 7) out.push({ tone: 'warn', text: d === 0 ? 'Due today' : `Due in ${plural(d, 'day')}` });
    else if (d === null) out.push({ tone: 'warn', text: 'No due date' });
    if (!text(row.asset)) out.push({ tone: 'warn', text: 'No asset named' });
    return out;
  },
  check: (f) => [
    ...(!text(f.asset) ? ['No asset named — the cost will not add up against the truck or tool it belongs to.'] : []),
    ...(f.status !== 'Complete' && !text(f.due_date) ? ['No due date — this work will never flag as overdue.'] : []),
  ],
  actions: [
    step('start', 'Start', ['Scheduled'], 'In Progress', 'Started'),
    step('complete', 'Complete', ['Scheduled', 'In Progress'], 'Complete', (a) => said(`Complete, ${dollars(Number(a.amount))}`, a.what), [{ key: 'amount', label: 'Cost ($)', type: 'money', required: true, min: 0, initial: (r) => String(num(r.cost) ?? '') }, askWhat('Work done', false)], (a) => ({ cost: Number(a.amount) })),
    { id: 'move', label: 'Change date', from: ['Scheduled', 'In Progress'], ask: [askWhen('New date', (r, t) => text(r.due_date) || t)], apply: (row, a, today) => (a.when < today ? { error: 'That date has passed — it would be overdue the moment it saves. Pick today or later.' } : { due_date: a.when, ...logged(row, today, `Moved to ${a.when}`) }), done: 'Date changed.' },
    {
      id: 'reopen',
      label: 'Reopen',
      from: ['Complete'],
      ask: [askWhen('Due date', (r, t) => (text(r.due_date) && text(r.due_date) >= t ? text(r.due_date) : t))],
      apply: (row, a, today) =>
        a.when < today
          ? { error: 'That date has passed — pick today or later.' }
          : { status: 'Scheduled', due_date: a.when, ...logged(row, today, `Reopened for ${a.when} — marked complete by mistake`) },
      done: 'Reopened.',
    },
    {
      id: 'again',
      label: 'Schedule again',
      from: ['Complete'],
      ask: [askWhen('Next due', (_r, t) => addDays(t, 90))],
      apply: (row, a, today) => (a.when < today ? { error: 'Pick a date from today on.' } : { status: 'Scheduled', due_date: a.when, cost: null, ...logged(row, today, `Scheduled again for ${a.when}`) }),
      done: 'Scheduled again. The last completion stays in the notes.',
    },
  ],
  calculator: {
    title: 'Repair it or replace it',
    help: 'A quick check before putting more money into old equipment.',
    inputs: [
      { key: 'repair', label: 'This repair ($)' },
      { key: 'spent', label: 'Spent on it in the last year ($)', initial: '0' },
      { key: 'worth', label: 'Worth once repaired ($)' },
      { key: 'replace', label: 'Cost to replace ($)' },
    ],
    run: (v) => {
      const n = needNumbers(v, { repair: 'the repair cost', spent: 'what was spent', worth: 'what it is worth', replace: 'the cost to replace' });
      if (typeof n === 'string') return n;
      if (!n.repair || !n.replace) return 'Enter this repair and the cost to replace it, both above $0.';
      const share = ((n.repair + n.spent) / n.replace) * 100;
      return { lines: [['Repairs against replacing', `${plain(share, 0)}%`], ['Value left after the repair', dollars(n.worth - n.repair)]], note: n.repair > n.worth ? 'The repair costs more than it will be worth.' : share > 50 ? 'Over half the price of a new one in a year. Price a replacement.' : 'Repairing looks reasonable on these figures.' };
    },
  },
};

const STOCKED = ['In Stock', 'Low', 'Out of Stock'];

/** Read from the count itself, the way the database does on a save. Null without a count. */
export function stockLevel(row: ToolRow): 'In Stock' | 'Low' | 'Out of Stock' | null {
  const have = num(row.quantity);
  const point = num(row.reorder_point);
  if (have === null) return null;
  return have <= 0 ? 'Out of Stock' : point !== null && have <= point ? 'Low' : 'In Stock';
}

const warehouse: ModuleTools = {
  rollingLog: true,
  summary: (rows) => {
    const low = rows.filter((r) => stockLevel(r) === 'Low').length;
    const out = rows.filter((r) => stockLevel(r) === 'Out of Stock').length;
    return [
      { label: 'Items', value: plain(rows.length) },
      { label: 'Low', value: plain(low), tone: low ? 'warn' : 'good', statuses: ['Low'] },
      { label: 'Out of stock', value: plain(out), tone: out ? 'bad' : 'good', statuses: ['Out of Stock'] },
      { label: 'No reorder point', value: plain(rows.filter((r) => num(r.reorder_point) === null).length), caption: 'No warning until these run out' },
    ];
  },
  findings: (rows) => {
    const short = rows.filter((r) => num(r.reorder_point) !== null && ['Low', 'Out of Stock'].includes(stockLevel(r) ?? ''));
    const list = short.slice(0, 5).map((r) => `${r.title} (order at least ${plain(num(r.reorder_point)! - num(r.quantity)! + 1)})`);
    const never = rows.filter((r) => num(r.quantity) === null).length;
    const noBin = rows.filter((r) => !text(r.bin)).length;
    const noSku = rows.filter((r) => !text(r.sku)).length;
    return [
      ...repeatFindings(rows, 'sku', 'SKU'),
      ...(short.length ? [{ tone: 'warn' as const, text: `Order to get back above the reorder point: ${list.join(', ')}${short.length > 5 ? ` and ${short.length - 5} others` : ''}.` }] : []),
      ...(never ? [{ tone: 'warn' as const, text: `${plural(never, 'item has', 'items have')} never been counted, so low-stock warnings cannot see them.` }] : []),
      ...(noBin ? [{ tone: 'warn' as const, text: `${plural(noBin, 'item has', 'items have')} no bin, so the crew will hunt for them.` }] : []),
      ...(noSku ? [{ tone: 'warn' as const, text: `${plural(noSku, 'item has', 'items have')} no SKU, so reordering means describing it from memory.` }] : []),
    ];
  },
  facts: (row) => {
    const out: Finding[] = [];
    const have = num(row.quantity);
    const point = num(row.reorder_point);
    if (have === null) out.push({ tone: 'warn', text: 'Never counted' });
    else if (stockLevel(row) === 'Out of Stock') out.push({ tone: 'bad', text: point !== null ? `Out of stock — order at least ${plain(point + 1)}` : 'Out of stock' });
    else if (stockLevel(row) === 'Low' && point !== null) out.push({ tone: 'warn', text: `Low — order at least ${plain(point - have + 1)} to get above the reorder point` });
    else if (point === null) out.push({ tone: 'warn', text: 'No reorder point — no warning before it runs out' });
    if (!text(row.bin)) out.push({ tone: 'warn', text: 'No bin' });
    if (!text(row.sku)) out.push({ tone: 'warn', text: 'No SKU' });
    return out;
  },
  check: (f) => [
    ...(!text(f.sku) ? ['No SKU — this item will be hard to reorder or match to a supplier bill.'] : []),
    ...(!text(f.bin) ? ['No bin — the crew will hunt for it.'] : []),
    ...(num(f.reorder_point) === null ? ['No reorder point — nothing warns before this runs out.'] : []),
    ...(num(f.quantity) === null ? ['Never counted — enter the quantity on hand, or low-stock warnings cannot see this item.'] : []),
  ],
  // The database sets Low and Out of Stock itself when the quantity is saved
  actions: [
    { id: 'receive', label: 'Receive', from: STOCKED, ask: [askNumber('count', 'How many came in'), { key: 'ref', label: 'PO or packing slip', type: 'text' }, { key: 'unitcost', label: 'Unit cost ($, optional)', type: 'money', min: 0 }], apply: (row, a, today) => (Number(a.count) > 0 ? { quantity: cents((num(row.quantity) ?? 0) + Number(a.count)), ...logged(row, today, said(`Received ${plain(Number(a.count))}`, a.ref, a.unitcost && `at ${dollars(Number(a.unitcost))} each`)) } : { error: 'Enter more than zero.' }), done: 'Stock added.' },
    {
      id: 'issue',
      label: 'Use on a job',
      from: STOCKED,
      ask: [askNumber('count', 'How many'), { key: 'job', label: 'Job', type: 'text', required: true }],
      apply: (row, a, today) => {
        const have = num(row.quantity) ?? 0;
        const take = Number(a.count);
        if (!(take > 0)) return { error: 'Enter more than zero.' };
        if (take > have) return { error: `Only ${plain(have)} on hand. Do a count if that is wrong.` };
        return { quantity: cents(have - take), ...logged(row, today, `Used ${plain(take)} on ${a.job}`) };
      },
      done: 'Stock taken out.',
    },
    { id: 'count', label: 'Count', from: STOCKED, ask: [askNumber('count', 'Counted on the shelf')], apply: (row, a, today) => ({ quantity: Number(a.count), ...logged(row, today, `Counted ${plain(Number(a.count))}, was ${plain(num(row.quantity) ?? 0)}`) }), done: 'Count saved.' },
    {
      id: 'writeoff', label: 'Write off', from: STOCKED,
      ask: [askNumber('count', 'How many'), askWhat('Damaged, lost or expired')],
      apply: (row, a, today) => {
        const have = num(row.quantity) ?? 0;
        const take = Number(a.count);
        if (!(take > 0)) return { error: 'Enter more than zero.' };
        if (take > have) return { error: `Only ${plain(have)} on hand. Do a count if that is wrong.` };
        return { quantity: cents(have - take), ...logged(row, today, `Wrote off ${plain(take)}: ${a.what}`) };
      },
      done: 'Written off.',
    },
    {
      id: 'reorder', label: 'Set reorder point', from: STOCKED,
      ask: [askNumber('point', 'Reorder at', true, (r) => String(num(r.reorder_point) ?? ''))],
      apply: (row, a, today) => ({ reorder_point: Number(a.point), ...logged(row, today, `Reorder point set to ${plain(Number(a.point))}`) }),
      done: 'Reorder point set.',
    },
  ],
  calculator: {
    title: 'Reorder point',
    help: 'The level to reorder at, so you don’t run out before the delivery arrives.',
    inputs: [
      { key: 'use', label: 'Used in a week' },
      { key: 'lead', label: 'Delivery takes (days)' },
      { key: 'spare', label: 'Extra to keep (weeks)', initial: '1' },
      { key: 'cover', label: 'Weeks of cover to order up to', initial: '4' },
    ],
    run: (v) => {
      const n = needNumbers(v, { use: 'the weekly use', lead: 'the delivery time', spare: 'the extra to keep', cover: 'the weeks of cover' });
      if (typeof n === 'string') return n;
      if (!n.use || n.lead > 365 || n.spare > 52 || n.cover > 104) return 'Enter weekly use above zero, delivery up to 365 days, spare up to 52 weeks and cover up to 104 weeks.';
      const point = Math.ceil((n.use * n.lead) / 7 + n.use * n.spare - 1e-9);
      const upTo = Math.max(point + 1, Math.ceil(n.use * n.cover - 1e-9));
      return { lines: [['Reorder at', plain(point)], ['Order up to', plain(upTo)]], note: 'When stock hits the reorder point, order enough to get back up to the cover level.', fill: { reorder_point: String(point) } };
    },
  },
};

export const RESOURCE_TOOLS: Record<string, ModuleTools> = {
  vendors,
  'sub-compliance': subCompliance,
  employees,
  hiring,
  equipment,
  'equipment-rentals': rentals,
  fleet,
  maintenance,
  'warehouse-inventory': warehouse,
};

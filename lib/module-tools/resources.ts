// Resources: suppliers, subtrades, people, equipment, vehicles and stock.
import { addDays } from '../calendar';
import { askWhat, askWhen, askWho, cents, daysTo, dollars, logged, loggedOn, needNumbers, num, on, past, percent, plain, plural, repeatFindings, said, step, text, total, within } from './types';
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
  findings: (rows) => repeatFindings(rows, 'title', 'Listed twice:'),
  // Material suppliers often have neither paper on file, so only one that was entered is watched
  facts: (row, today) => paperFacts(row, today, VENDOR_PAPERS.filter(([c]) => row[c])),
  actions: [
    step('prefer', 'Make preferred', ['Approved'], 'Preferred', 'Made a preferred supplier'),
    step('approve', 'Approve', ['On Hold', 'Preferred'], 'Approved', 'Set to approved'),
    step('hold', 'Put on hold', ['Preferred', 'Approved'], 'On Hold', (a) => `On hold: ${a.what}`, [askWhat('Why')]),
    {
      id: 'papers',
      label: 'Update paperwork',
      from: ['Preferred', 'Approved', 'On Hold'],
      ask: [{ ...askWhen('Insurance ends', (r) => text(r.insurance_expiry), false), key: 'insurance' }, { ...askWhen('WCB clearance ends', (r) => text(r.wcb_clearance_expiry), false), key: 'wcb' }],
      apply: (row, a, today) => (a.insurance || a.wcb ? { ...(a.insurance && { insurance_expiry: a.insurance }), ...(a.wcb && { wcb_clearance_expiry: a.wcb }), ...logged(row, today, said(a.insurance && `Insurance to ${a.insurance}`, a.wcb && `WCB clearance to ${a.wcb}`)) } : { error: 'Enter at least one date.' }),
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
  facts: (row, today) => paperFacts(row, today, SUB_PAPERS),
  actions: [
    {
      id: 'papers',
      label: 'Update paperwork',
      from: SUB_ALL,
      ask: [{ ...askWhen('Liability insurance ends', (r) => text(r.liability_expiry)), key: 'liability' }, { ...askWhen('WCB clearance ends', (r) => text(r.wcb_clearance_expiry)), key: 'wcb' }],
      apply: (row, a, today) => {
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
  check: (f) => [
    ...(f.status === 'Active' && !text(f.hourly_cost) ? ['No hourly cost — this employee’s timecard hours will not cost out on jobs.'] : []),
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
  facts: (row, today) => {
    const waited = -(daysTo(row.updated_at ?? row.created_at, today) ?? 0);
    return ['Applied', 'Interview', 'Offer'].includes(row.status) && waited > 7 ? [{ tone: 'warn', text: `No news for ${plural(waited, 'day')}` }] : [];
  },
  actions: [
    step('interview', 'Book interview', ['Applied', 'Interview'], 'Interview', (a) => `Interview ${a.when} with ${a.who}`, [askWhen('Interview date', (_r, t) => addDays(t, 2)), askWho('Interviewer')]),
    step('offer', 'Make offer', ['Interview'], 'Offer', (a) => `Offered ${dollars(Number(a.wage))}/h, start ${a.when}`, [{ key: 'wage', label: 'Wage offered ($/hr)', type: 'money', required: true, min: 0 }, askWhen('Start date')]),
    step('hire', 'Hired', ['Offer'], 'Hired', 'Offer accepted'),
    step('decline', 'Declined', ['Applied', 'Interview', 'Offer'], 'Declined', (a) => `Declined: ${a.what}`, [askWhat('Reason')]),
  ],
};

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
  findings: (rows) => {
    const bare = on(rows, 'On Site').filter((r) => !text(r.location)).length;
    return [...repeatFindings(rows, 'asset_tag', 'Asset tag'), ...repeatFindings(rows, 'serial_number', 'Serial number'), ...(bare ? [{ tone: 'warn' as const, text: `${plural(bare, 'item is', 'items are')} on site with no location.` }] : [])];
  },
  actions: [
    step('send', 'Send to site', ['In Yard', 'On Site'], 'On Site', (a) => `To ${a.where} with ${a.who}`, [{ key: 'where', label: 'Which site', type: 'text', required: true }, askWho('Who has it')], (a) => ({ location: a.where })),
    step('return', 'Back in yard', ['On Site', 'In Repair'], 'In Yard', 'Back in the yard', [], () => ({ location: 'Yard' })),
    step('repair', 'Send for repair', ['In Yard', 'On Site'], 'In Repair', (a) => `To ${a.who} for repair: ${a.what}`, [askWho('Repair shop'), askWhat('What is wrong')], (a) => ({ location: a.who })),
    step('retire', 'Retire', ['In Yard', 'On Site', 'In Repair'], 'Retired', (a) => `Retired: ${a.what}`, [askWhat('Sold, scrapped or stolen')]),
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
      if (!n.years || !n.days || !n.rent) return 'Years, days used and the rental rate have to be more than zero.';
      const yearly = Math.max(0, n.price - n.resale) / n.years + n.upkeep;
      const even = Math.ceil(yearly / n.rent - 1e-9);
      return { lines: [['Owning, per day used', dollars(yearly / n.days)], ['Buying pays from', `${plural(even, 'day')} a year`], ['Cheaper for you', n.days >= even ? 'Buy' : 'Rent']], note: 'Leaves out financing and tax.' };
    },
  },
};

/** Days a rental has run since it was entered, and what that comes to at the daily rate. */
export function rentalSoFar(row: ToolRow, today: string): { days: number; cost: number } | null {
  const rate = num(row.daily_rate);
  const started = daysTo(row.created_at, today);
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
      { label: 'Run up so far', value: dollars(soFar), caption: 'Since each was entered, at the daily rate' },
      { label: 'Past off-rent date', value: plain(late.length), tone: late.length ? 'bad' : 'good' },
    ];
  },
  findings: (rows) => {
    const waiting = on(rows, 'Called Off').length;
    return waiting ? [{ tone: 'warn', text: `${plural(waiting, 'rental is', 'rentals are')} called off and waiting for pickup. Keep the call-off number until the last bill is right.` }] : [];
  },
  facts: (row, today) => {
    const ran = row.status === 'On Rent' ? rentalSoFar(row, today) : null;
    return ran ? [{ tone: 'warn', text: `${plural(ran.days, 'day')}, about ${dollars(ran.cost)}` }] : [];
  },
  actions: [
    step('calloff', 'Call off', ['On Rent'], 'Called Off', (a) => `Called off ${a.when}, confirmation ${a.ref}`, [askWhen('Off rent from', (_r, t) => t), { key: 'ref', label: 'Confirmation number', type: 'text', required: true }], (a) => ({ off_rent_date: a.when })),
    step('returned', 'Returned', ['Called Off', 'On Rent'], 'Returned', (a) => said(`Returned ${a.when}`, a.what), [askWhen('Picked up or dropped off', (_r, t) => t), askWhat('Condition and fuel', false)], (a, row) => (row.status === 'On Rent' ? { off_rent_date: a.when } : {})),
    { id: 'extend', label: 'Keep longer', from: ['On Rent'], ask: [askWhen('New off-rent date', (r, t) => text(r.off_rent_date) || t)], apply: (row, a, today) => (a.when < today ? { error: 'That date has passed.' } : { off_rent_date: a.when, ...logged(row, today, `Kept until ${a.when}`) }), done: 'Off-rent date changed.' },
  ],
  check: (f) => (!text(f.off_rent_date) ? ['Add an off-rent date, so you are reminded before it runs on.'] : []),
  calculator: {
    title: 'Cheapest way to rent it',
    help: 'Finds the best mix of daily, weekly and 4-week rates for the days you need.',
    inputs: [
      { key: 'days', label: 'Days needed' },
      { key: 'day', label: 'Daily rate ($)' },
      { key: 'week', label: 'Weekly rate ($)', initial: '0' },
      { key: 'month', label: '4-week rate ($)', initial: '0' },
    ],
    run: (v) => {
      const n = needNumbers(v, { days: 'the days needed', day: 'the daily rate', week: 'the weekly rate', month: 'the 4-week rate' });
      if (typeof n === 'string') return n;
      const days = Math.ceil(n.days);
      if (!days || days > 1500 || !n.day) return 'Enter the daily rate, and from 1 to 1,500 days.';
      const best = cheapestRental(days, n);
      const mix = [best.months && plural(best.months, '4-week period'), best.weeks && plural(best.weeks, 'week'), best.days && plural(best.days, 'day')].filter(Boolean).join(' + ');
      return { lines: [['Book it as', mix], ['Cost', dollars(best.cost)], ['Saved against the daily rate', dollars(days * n.day - best.cost)]], note: 'Before delivery, damage waiver, fuel and tax.', fill: { daily_rate: String(cents(best.cost / days)) } };
    },
  },
};

const fleet: ModuleTools = {
  summary: (rows, today) => {
    const due = on(rows, 'Service Due').length;
    const out = on(rows, 'Out of Service').length;
    return [
      { label: 'On the road', value: plain(on(rows, 'Operational').length), statuses: ['Operational'] },
      { label: 'Service due', value: plain(due), tone: due ? 'warn' : 'good', statuses: ['Service Due'] },
      { label: 'Out of service', value: plain(out), tone: out ? 'bad' : 'good', statuses: ['Out of Service'] },
      { label: 'Service in 30 days', value: plain(within(rows, 'next_service_date', today, 30).length) },
    ];
  },
  findings: (rows) => [...repeatFindings(rows, 'unit_number', 'Unit number'), ...repeatFindings(rows, 'plate', 'Plate')],
  facts: (row) => {
    const at = num(row.next_service_km);
    const now = num(row.mileage);
    if (at === null || now === null) return [];
    const left = at - now;
    return left < 0 ? [{ tone: 'bad', text: `${plain(-left, 0)} km past service` }] : left <= 1000 ? [{ tone: 'warn', text: `${plain(left, 0)} km to service` }] : [];
  },
  actions: [
    {
      id: 'odometer',
      label: 'Update km',
      from: ['Operational', 'Service Due', 'Out of Service'],
      ask: [askNumber('km', 'Odometer (km)')],
      apply: (row, a) => {
        const km = Number(a.km);
        const now = num(row.mileage);
        if (now !== null && km < now) return { error: `The last reading was ${plain(now, 0)} km. Edit the vehicle if that was wrong.` };
        const at = num(row.next_service_km);
        return { mileage: km, ...(row.status === 'Operational' && at !== null && at - km <= 500 ? { status: 'Service Due' } : {}) };
      },
      done: 'Odometer updated.',
    },
    {
      id: 'serviced',
      label: 'Serviced',
      from: ['Operational', 'Service Due', 'Out of Service'],
      ask: [askNumber('km', 'Odometer at service (km)', true, (r) => String(num(r.mileage) ?? '')), askNumber('next', 'Next service at (km)'), askWhen('Next service date', undefined, false), askWhat('Work done', false)],
      apply: (row, a, today) =>
        Number(a.next) <= Number(a.km)
          ? { error: 'The next service has to be after this one.' }
          : { status: 'Operational', mileage: Math.max(num(row.mileage) ?? 0, Number(a.km)), next_service_km: Number(a.next), next_service_date: a.when || null, ...logged(row, today, said(`Serviced at ${plain(Number(a.km), 0)} km, next at ${plain(Number(a.next), 0)} km`, a.what)) },
      done: 'Service recorded.',
    },
    step('down', 'Take off road', ['Operational', 'Service Due'], 'Out of Service', (a) => `Out of service: ${a.what}`, [askWhat('Why')]),
    step('up', 'Back on road', ['Out of Service'], 'Operational', 'Back in service'),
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
      const km = n.km * n.trips;
      const fuel = (km * n.litres * n.fuel) / 100;
      return { lines: [['Distance', `${plain(km)} km`], ['Fuel', dollars(fuel)], ['Total', dollars(fuel + km * n.wear)]] };
    },
  },
};

const maintenance: ModuleTools = {
  summary: (rows, today) => {
    const booked = on(rows, 'Scheduled');
    const late = past(booked, 'due_date', today).length;
    const year = on(rows, 'Complete').filter((r) => String(loggedOn(r, 'Complete') ?? r.due_date ?? r.created_at ?? '').startsWith(today.slice(0, 4)));
    return [
      { label: 'Due in 14 days', value: plain(within(booked, 'due_date', today, 14).length) },
      { label: 'Overdue', value: plain(late), tone: late ? 'bad' : 'good' },
      { label: 'In progress', value: plain(on(rows, 'In Progress').length), statuses: ['In Progress'] },
      { label: 'Spent this year', value: dollars(total(year, 'cost')), statuses: ['Complete'] },
    ];
  },
  findings: (rows) => {
    const assets = new Map<string, { n: number; sum: number }>();
    for (const r of on(rows, 'Complete')) {
      if (!text(r.asset)) continue;
      const a = assets.get(text(r.asset)) ?? { n: 0, sum: 0 };
      assets.set(text(r.asset), { n: a.n + 1, sum: a.sum + (num(r.cost) ?? 0) });
    }
    const worst = [...assets].sort((a, b) => b[1].sum - a[1].sum)[0];
    return worst && worst[1].n > 1 && worst[1].sum > 0 ? [{ tone: 'warn', text: `${worst[0]} has cost the most: ${dollars(worst[1].sum)} over ${plural(worst[1].n, 'job')}.` }] : [];
  },
  actions: [
    step('start', 'Start', ['Scheduled'], 'In Progress', 'Started'),
    step('complete', 'Complete', ['Scheduled', 'In Progress'], 'Complete', (a) => said(`Complete, ${dollars(Number(a.amount))}`, a.what), [{ key: 'amount', label: 'Cost ($)', type: 'money', required: true, min: 0, initial: (r) => String(num(r.cost) ?? '') }, askWhat('Work done', false)], (a) => ({ cost: Number(a.amount) })),
    { id: 'move', label: 'Change date', from: ['Scheduled', 'In Progress'], ask: [askWhen('New date', (r, t) => text(r.due_date) || t)], apply: (row, a, today) => ({ due_date: a.when, ...logged(row, today, `Moved to ${a.when}`) }), done: 'Date changed.' },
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
      if (!n.replace) return 'Enter the cost to replace it.';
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
    const list = short.slice(0, 5).map((r) => `${r.title} (more than ${plain(num(r.reorder_point)! - num(r.quantity)!)})`);
    return [...repeatFindings(rows, 'sku', 'SKU'), ...(short.length ? [{ tone: 'warn' as const, text: `Order to get back above the reorder point: ${list.join(', ')}${short.length > 5 ? ` and ${short.length - 5} others` : ''}.` }] : [])];
  },
  facts: (row) => (num(row.quantity) === null ? [{ tone: 'warn', text: 'Never counted' }] : []),
  // The database sets Low and Out of Stock itself when the quantity is saved
  actions: [
    { id: 'receive', label: 'Receive', from: STOCKED, ask: [askNumber('count', 'How many came in'), { key: 'ref', label: 'PO or packing slip', type: 'text' }], apply: (row, a, today) => (Number(a.count) > 0 ? { quantity: cents((num(row.quantity) ?? 0) + Number(a.count)), ...logged(row, today, said(`Received ${plain(Number(a.count))}`, a.ref)) } : { error: 'Enter more than zero.' }), done: 'Stock added.' },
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
  ],
  calculator: {
    title: 'Reorder point',
    help: 'The level to reorder at, so you don’t run out before the delivery arrives.',
    inputs: [
      { key: 'use', label: 'Used in a week' },
      { key: 'lead', label: 'Delivery takes (days)' },
      { key: 'spare', label: 'Extra to keep (weeks)', initial: '1' },
    ],
    run: (v) => {
      const n = needNumbers(v, { use: 'the weekly use', lead: 'the delivery time', spare: 'the extra to keep' });
      if (typeof n === 'string') return n;
      const point = Math.ceil((n.use * n.lead) / 7 + n.use * n.spare - 1e-9);
      return { lines: [['Reorder at', plain(point)]], fill: { reorder_point: String(point) } };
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

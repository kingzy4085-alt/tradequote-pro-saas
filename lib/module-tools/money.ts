// Sales and money modules: supplier quotes, tenders, receivables, bills and purchase orders.
import { addDays } from '../calendar';
import { askWhat, askWhen, askWho, cents, daysTo, dollars, logged, needNumbers, num, on, past, percent, plain, plural, repeats, said, same, step, text, total, within } from './types';
import type { AskField, Finding, ModuleTools, ToolRow } from './types';

const askMoney = (label: string, key = 'amount'): AskField => ({ key, label, type: 'money', required: true, min: 0 });

/** Quotes for the same request, cheapest first. */
export function quoteComparisons(rows: ToolRow[]): { title: string; quotes: ToolRow[] }[] {
  const priced = on(rows, 'Quoted', 'Awarded').filter((r) => num(r.quoted_amount) !== null);
  return repeats(priced, 'title').map((g) => ({ title: g.value, quotes: [...g.rows].sort((a, b) => num(a.quoted_amount)! - num(b.quoted_amount)!) }));
}

const rfq: ModuleTools = {
  summary: (rows, today) => {
    const late = past(on(rows, 'Sent'), 'deadline', today).length;
    // Suppliers quoting the same request are alternatives, so only the lowest counts, and none once one has the order
    const decided = new Set(on(rows, 'Awarded').map((r) => `${r.project_id ?? ''}|${same(r.title)}`));
    const lowest = new Map<string, ToolRow>();
    for (const r of on(rows, 'Quoted')) {
      const request = `${r.project_id ?? ''}|${same(r.title)}`;
      const best = lowest.get(request);
      if (!decided.has(request) && (!best || (num(r.quoted_amount) ?? Infinity) < (num(best.quoted_amount) ?? Infinity))) lowest.set(request, r);
    }
    const toDecide = [...lowest.values()];
    return [
      { label: 'Out for quote', value: plain(on(rows, 'Sent').length), statuses: ['Sent'] },
      { label: 'Quote late', value: plain(late), tone: late ? 'bad' : 'good' },
      { label: 'Quoted, to decide', value: dollars(total(toDecide, 'quoted_amount')), caption: `${plural(toDecide.length, 'request')}, lowest price of each`, statuses: ['Quoted'] },
      { label: 'Awarded', value: dollars(total(on(rows, 'Awarded'), 'quoted_amount')), statuses: ['Awarded'] },
    ];
  },
  findings: (rows) =>
    quoteComparisons(rows).slice(0, 4).map(({ title, quotes }): Finding => {
      const [low, next] = quotes;
      const gap = num(next.quoted_amount)! - num(low.quoted_amount)!;
      return { tone: 'good', text: `${title}: ${plural(quotes.length, 'quote')}. ${text(low.vendor) || 'The lowest'} is lowest at ${dollars(num(low.quoted_amount)!)}${gap > 0 ? `, ${dollars(gap)} under ${text(next.vendor) || 'the next one'}` : ''}.` };
    }),
  facts: (row) => (row.status === 'Quoted' && num(row.quoted_amount) === null ? [{ tone: 'warn', text: 'No price entered' }] : []),
  actions: [
    step('send', 'Mark sent', ['Draft'], 'Sent', (a) => `Sent, quote due ${a.when}`, [askWhen('Quote due', (r, t) => text(r.deadline) || addDays(t, 7))], (a) => ({ deadline: a.when })),
    step('quote', 'Enter quote', ['Sent', 'Quoted'], 'Quoted', (a) => said(`Quoted ${dollars(Number(a.amount))}`, a.what), [askMoney('Price before tax'), askWhat('Lead time, exclusions, validity', false)], (a) => ({ quoted_amount: Number(a.amount) })),
    step('award', 'Award', ['Quoted'], 'Awarded', 'Awarded'),
    step('close', 'Close', ['Draft', 'Sent', 'Quoted'], 'Closed', (a) => `Closed: ${a.what}`, [askWhat('Why')]),
  ],
  check: (f) => (!text(f.vendor) ? ['Name the supplier. Use the same request name for each supplier and their prices are compared for you.'] : []),
  calculator: {
    title: 'Landed cost of a quote',
    help: 'Puts a US or freight-extra quote on the same footing as a Canadian delivered price. Before GST, HST or PST.',
    inputs: [
      { key: 'price', label: 'Quoted price' },
      { key: 'rate', label: 'Exchange rate (1 for Canadian)', initial: '1' },
      { key: 'duty', label: 'Duty and brokerage (%)', initial: '0' },
      { key: 'freight', label: 'Freight ($ CAD)', initial: '0' },
    ],
    run: (v) => {
      const n = needNumbers(v, { price: 'the quoted price', rate: 'the exchange rate', duty: 'the duty', freight: 'the freight' });
      if (typeof n === 'string') return n;
      if (!n.rate) return 'Enter the exchange rate, or 1 for a Canadian price.';
      const cad = n.price * n.rate;
      const landed = cents(cad * (1 + n.duty / 100) + n.freight);
      return { lines: [['In Canadian dollars', dollars(cad)], ['Duty and brokerage', dollars((cad * n.duty) / 100)], ['Landed cost', dollars(landed)]], fill: { quoted_amount: String(landed) } };
    },
  },
};

const rfp: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'Reviewing', 'Bidding');
    const won = on(rows, 'Won').length;
    const soon = within(live, 'closing_date', today, 14).length;
    return [
      { label: 'Being looked at', value: plain(live.length), caption: dollars(total(live, 'estimated_value')), statuses: ['Reviewing', 'Bidding'] },
      { label: 'Closing in 14 days', value: plain(soon), tone: soon ? 'warn' : 'plain' },
      { label: 'Submitted, waiting', value: dollars(total(on(rows, 'Submitted'), 'estimated_value')), statuses: ['Submitted'] },
      { label: 'Win rate', value: percent(won, won + on(rows, 'Lost').length), caption: `${dollars(total(on(rows, 'Won'), 'estimated_value'))} won` },
    ];
  },
  facts: (row, today) => {
    const d = daysTo(row.closing_date, today);
    return (row.status === 'Reviewing' || row.status === 'Bidding') && d !== null && d >= 0 && d <= 14 ? [{ tone: d <= 3 ? 'bad' : 'warn', text: d === 0 ? 'Closes today' : `Closes in ${plural(d, 'day')}` }] : [];
  },
  actions: [
    step('bid', 'Decide to bid', ['Reviewing'], 'Bidding', 'Decided to bid'),
    step('nobid', 'No bid', ['Reviewing', 'Bidding'], 'No Bid', (a) => `No bid: ${a.what}`, [askWhat('Why')]),
    step('submit', 'Submitted', ['Bidding'], 'Submitted', (a) => `Submitted at ${dollars(Number(a.amount))}`, [{ ...askMoney('Bid price'), initial: (r) => (num(r.estimated_value) === null ? '' : String(r.estimated_value)) }], (a) => ({ estimated_value: Number(a.amount) })),
    step('won', 'Won', ['Submitted'], 'Won', 'Won'),
    step('lost', 'Lost', ['Submitted'], 'Lost', (a) => `Lost: ${a.what}`, [askWhat('Winning price or reason, if known')]),
  ],
  calculator: {
    title: 'Is this one worth bidding?',
    help: 'Weighs the profit you would make, times your chance of winning, against what the bid costs to prepare.',
    inputs: [
      { key: 'value', label: 'Contract value ($)' },
      { key: 'margin', label: 'Profit you expect (%)' },
      { key: 'chance', label: 'Chance of winning (%)' },
      { key: 'cost', label: 'Cost to prepare the bid ($)' },
      { key: 'bond', label: 'Bid security asked for (%)', initial: '10' },
    ],
    run: (v) => {
      const n = needNumbers(v, { value: 'the contract value', margin: 'the profit', chance: 'the chance of winning', cost: 'the cost to bid', bond: 'the bid security' });
      if (typeof n === 'string') return n;
      if (n.chance > 100 || n.margin > 100 || n.bond > 100) return 'Percentages can’t be over 100.';
      const profit = (n.value * n.margin) / 100;
      const worth = (profit * n.chance) / 100 - n.cost;
      return {
        lines: [['Profit if you win', dollars(profit)], ['Worth on average', dollars(worth)], ['Bid security to arrange', dollars((n.value * n.bond) / 100)]],
        note: worth > 0 ? `It pays if you win at least ${profit ? plain(Math.ceil((n.cost / profit) * 1000) / 10, 1) : '0'}% of bids like this.` : 'On these figures the bid costs more than it is likely to return.',
        fill: { estimated_value: String(n.value) },
      };
    },
  },
};

const OWED = ['Current', '30 Days', '60 Days', '90+ Days'];

/** Bills with what is still owing as their amount. The totals add `paid_so_far` from the payments on each invoice. */
const stillOwed = (rows: ToolRow[]) => on(rows, ...OWED).map((r) => ({ ...r, amount: Math.max(0, cents((num(r.amount) ?? 0) - (num(r.paid_so_far) ?? 0))) }) as ToolRow);

const receivables: ModuleTools = {
  summary: (rows, today) => {
    const owed = stillOwed(rows);
    const late = past(owed, 'due_date', today);
    const old = owed.filter((r) => (daysTo(r.due_date, today) ?? 0) <= -90);
    return [
      { label: 'Owed to you', value: dollars(total(owed, 'amount')), caption: plural(owed.length, 'bill') },
      { label: 'Past due', value: dollars(total(late, 'amount')), caption: plural(late.length, 'bill'), tone: late.length ? 'bad' : 'good' },
      { label: '90 days or more', value: dollars(total(old, 'amount')), tone: old.length ? 'bad' : 'good' },
      { label: 'Collected', value: dollars(total(on(rows, 'Collected'), 'amount') + total(on(rows, ...OWED), 'paid_so_far')), caption: 'Part payments included', statuses: ['Collected'] },
    ];
  },
  findings: (rows) => {
    const owed = stillOwed(rows);
    const all = total(owed, 'amount');
    const clients = new Map<string, { name: string; sum: number }>();
    for (const r of owed) {
      const name = text(r.client_name);
      if (!name) continue;
      const c = clients.get(same(name)) ?? { name, sum: 0 };
      c.sum += num(r.amount) ?? 0;
      clients.set(same(name), c);
    }
    const top = [...clients.values()].sort((a, b) => b.sum - a.sum)[0];
    const out: Finding[] = top && clients.size > 1 && all > 0 && top.sum / all >= 0.4 ? [{ tone: 'warn', text: `${top.name} owes ${percent(top.sum, all)} of everything outstanding: ${dollars(top.sum)}.` }] : [];
    const keyed = owed.filter((r) => text(r.client_name) && num(r.amount)).map((r) => ({ ...r, twin: `${same(r.client_name)} ${num(r.amount)} ${text(r.due_date)}` }) as ToolRow);
    for (const g of repeats(keyed, 'twin').slice(0, 2)) out.push({ tone: 'bad', text: `${plural(g.rows.length, 'receivable')} for ${text(g.rows[0].client_name)} at ${dollars(num(g.rows[0].amount)!)} with the same due date. Check it isn’t billed twice.` });
    const unnamed = owed.filter((r) => !text(r.client_name)).length;
    if (unnamed) out.push({ tone: 'warn', text: `${plural(unnamed, 'receivable has', 'receivables have')} no client named, so they group under nobody in aging.` });
    const noDue = owed.filter((r) => !r.due_date).length;
    if (noDue) out.push({ tone: 'warn', text: `${plural(noDue, 'receivable has', 'receivables have')} no due date, so aging and late warnings can’t work.` });
    return out;
  },
  facts: (row, today) => {
    if (row.status === 'Collected') return [];
    const d = daysTo(row.due_date, today);
    return [
      ...(d !== null && d < 0 ? [{ tone: 'bad' as const, text: `${plural(-d, 'day')} late` }] : d !== null && d <= 7 ? [{ tone: 'warn' as const, text: d === 0 ? 'Due today' : `Due in ${plural(d, 'day')}` }] : []),
      ...(!row.due_date ? [{ tone: 'warn' as const, text: 'No due date' }] : []),
      ...(!text(row.client_name) ? [{ tone: 'warn' as const, text: 'No client named' }] : []),
      ...(row.invoice_id ? [{ tone: 'good' as const, text: 'Follows its invoice' }] : []),
    ];
  },
  check: (f, today) => [
    ...(!text(f.client_name) ? ['Name the client, so aging groups what they owe.'] : []),
    ...(!text(f.due_date) ? ['No due date — this will never show as late.'] : []),
    ...(text(f.due_date) && text(f.due_date) < today ? ['The due date has already passed — this will show as late straight away.'] : []),
    ...(num(f.amount) === null || num(f.amount) === 0 ? ['No amount — nothing will show as owed.'] : []),
  ],
  // One made from an invoice follows that invoice, and the database refuses a change here
  actions: [
    { ...step('collect', 'Collected', OWED, 'Collected', (a) => said(`Collected ${a.when}`, a.ref), [askWhen('Date received', (_r, t) => t), { key: 'ref', label: 'Cheque or transfer number', type: 'text' }]), when: (r) => !r.invoice_id },
    {
      ...step('reopen', 'Reopen', ['Collected'], 'Current', (a) => `Reopened: ${a.what}`, [askWhat('Why it is owed again')]),
      when: (r) => !r.invoice_id,
    },
    {
      id: 'promise',
      label: 'Log a call',
      from: OWED,
      when: (r) => !r.invoice_id,
      ask: [askWho('Who you spoke to'), askWhat('What they said'), askWhen('Promised by', undefined, false)],
      apply: (row, a, today) => logged(row, today, said(`Spoke to ${a.who}: ${a.what}`, a.when ? `Promised by ${a.when}` : '')),
      done: 'Call logged.',
    },
  ],
  calculator: {
    title: 'Interest on a late bill',
    help: 'Simple interest for the days it is late. Only charge what your signed contract or terms allow.',
    inputs: [
      { key: 'amount', label: 'Amount owed ($)' },
      { key: 'rate', label: 'Yearly rate in your terms (%)' },
      { key: 'days', label: 'Days late' },
    ],
    run: (v) => {
      const n = needNumbers(v, { amount: 'the amount', rate: 'the yearly rate', days: 'the days late' });
      if (typeof n === 'string') return n;
      const interest = cents((n.amount * n.rate * n.days) / 36_500);
      return { lines: [['Interest', dollars(interest)], ['Now owing', dollars(n.amount + interest)]], note: 'Canadian law expects the rate to be written as a yearly figure. “2% a month” on its own can be cut back.' };
    },
  },
};

const payables: ModuleTools = {
  summary: (rows, today) => {
    const unpaid = on(rows, 'To Approve', 'Approved');
    const late = past(unpaid, 'due_date', today);
    return [
      { label: 'To approve', value: dollars(total(on(rows, 'To Approve'), 'amount')), caption: plural(on(rows, 'To Approve').length, 'bill'), statuses: ['To Approve'] },
      { label: 'Approved to pay', value: dollars(total(on(rows, 'Approved'), 'amount')), statuses: ['Approved'] },
      { label: 'Due in 7 days', value: dollars(total(within(unpaid, 'due_date', today, 7), 'amount')) },
      { label: 'Past due', value: dollars(total(late, 'amount')), tone: late.length ? 'bad' : 'good' },
    ];
  },
  findings: (rows, today) => {
    const keyed = rows.filter((r) => text(r.vendor) && num(r.amount)).map((r) => ({ ...r, twin: `${same(r.vendor)} ${num(r.amount)}` }) as ToolRow);
    const out: Finding[] = repeats(keyed, 'twin')
      .filter((g) => g.rows.some((r) => r.status !== 'Paid'))
      .slice(0, 3)
      .map((g): Finding => ({ tone: 'bad', text: `${g.rows.length} bills from ${text(g.rows[0].vendor)} for ${dollars(num(g.rows[0].amount)!)}: ${g.rows.map((r) => r.title).join(', ')}. Check it isn’t the same bill twice.` }));
    const unpaid = on(rows, 'To Approve', 'Approved');
    const late = past(unpaid, 'due_date', today);
    if (late.length) out.push({ tone: 'bad', text: `${dollars(total(late, 'amount'))} in bills is past due: ${late.slice(0, 3).map((r) => r.title).join(', ')}.` });
    const noPo = on(rows, 'To Approve', 'Approved').filter((r) => !r.purchase_order_id).length;
    if (noPo) out.push({ tone: 'warn', text: `${plural(noPo, 'unpaid bill has', 'unpaid bills have')} no purchase order, so nothing checks the price against what was ordered.` });
    const noJob = unpaid.filter((r) => !r.project_id).length;
    if (noJob) out.push({ tone: 'warn', text: `${plural(noJob, 'unpaid bill isn’t', 'unpaid bills aren’t')} on a job, so the cost lands on no job's margin.` });
    return out;
  },
  facts: (row, today) => {
    if (row.status === 'Paid') return [];
    const d = daysTo(row.due_date, today);
    return [
      ...(d !== null && d < 0 ? [{ tone: 'bad' as const, text: `${plural(-d, 'day')} past due` }] : d !== null && d <= 7 ? [{ tone: 'warn' as const, text: d === 0 ? 'Due today' : `Due in ${plural(d, 'day')}` }] : []),
      ...(row.status === 'To Approve' && !row.purchase_order_id ? [{ tone: 'warn' as const, text: 'No purchase order' }] : []),
      ...(!text(row.vendor) ? [{ tone: 'warn' as const, text: 'No vendor named' }] : []),
      ...(!row.project_id ? [{ tone: 'warn' as const, text: 'Not on a job' }] : []),
      ...(!row.due_date ? [{ tone: 'warn' as const, text: 'No due date' }] : []),
    ];
  },
  check: (f, today) => [
    ...(!text(f.vendor) ? ['Name the vendor, so duplicate bills can be spotted.'] : []),
    ...(num(f.amount) === null || num(f.amount) === 0 ? ['No amount — this bill will not show in what you owe.'] : []),
    ...(!text(f.due_date) ? ['No due date — this will never show as past due.'] : []),
    ...(text(f.due_date) && text(f.due_date) < today ? ['The due date has already passed — this will show as past due straight away.'] : []),
    ...(!f.purchase_order_id ? ['No purchase order — nothing checks this price against what was ordered.'] : []),
    ...(!f.project_id ? ['Not on a job — this cost will land on no job’s margin.'] : []),
  ],
  actions: [
    { id: 'approve', label: 'Approve', from: ['To Approve'], apply: (row, _a, today) => (!text(row.vendor) ? { error: 'Add the vendor first.' } : !(num(row.amount) ?? 0) ? { error: 'Add the amount first, so what you owe is right.' } : { status: 'Approved', ...logged(row, today, 'Approved for payment') }), done: 'Approved for payment.' },
    { id: 'pay', label: 'Mark paid', from: ['Approved'], ask: [askWhen('Date paid', (_r, t) => t), { key: 'ref', label: 'Cheque or transfer number', type: 'text' }], apply: (row, a, today) => (!(num(row.amount) ?? 0) ? { error: 'Add the amount first.' } : { status: 'Paid', ...logged(row, today, said(`Paid ${a.when}`, a.ref)) }), done: 'Marked paid.' },
    step('query', 'Query it', ['Approved'], 'To Approve', (a) => `Approval taken back: ${a.what}`, [askWhat('What is wrong with it')]),
    step('reopen', 'Reopen', ['Paid'], 'To Approve', (a) => `Payment undone: ${a.what}`, [askWhat('Why this was not paid after all')]),
  ],
  calculator: {
    title: 'Take the tax out of a bill',
    help: 'Splits a tax-included total. The job should carry what you can’t claim back, so PST stays in its cost. In Quebec, add the QST rate to the first box if you claim it back.',
    inputs: [
      { key: 'total', label: 'Total on the bill ($)' },
      { key: 'gst', label: 'GST or HST you claim back (%)', initial: '5' },
      { key: 'pst', label: 'PST (%)', initial: '0' },
    ],
    run: (v) => {
      const n = needNumbers(v, { total: 'the total', gst: 'the GST or HST rate', pst: 'the PST rate' });
      if (typeof n === 'string') return n;
      const before = cents(n.total / (1 + (n.gst + n.pst) / 100));
      const gst = cents((before * n.gst) / 100);
      // The rest of the total, so the three parts always add up to the bill
      const pst = n.pst ? cents(n.total - before - gst) : 0;
      return { lines: [['Before tax', dollars(n.pst ? before : n.total - gst)], ['GST or HST', dollars(gst)], ['PST', dollars(pst)], ['Cost to the job', dollars(n.total - gst)]], fill: { amount: String(cents(n.total - gst)) } };
    },
  },
};

const ORDERED = ['Issued', 'Partially Received'];

const purchaseOrders: ModuleTools = {
  numbering: { field: 'title', first: 'PO-1001' },
  summary: (rows, today) => {
    const open = on(rows, ...ORDERED);
    const late = past(open, 'required_date', today).length;
    return [
      { label: 'On order', value: dollars(total(open, 'amount')), caption: plural(open.length, 'order'), statuses: ORDERED },
      { label: 'Not issued yet', value: plain(on(rows, 'Draft').length), statuses: ['Draft'] },
      { label: 'Needed in 7 days', value: plain(within(open, 'required_date', today, 7).length) },
      { label: 'Delivery late', value: plain(late), tone: late ? 'bad' : 'good' },
    ];
  },
  findings: (rows, today) => {
    const out: Finding[] = [];
    const bare = on(rows, ...ORDERED).filter((r) => !r.project_id).length;
    if (bare) out.push({ tone: 'warn', text: `${plural(bare, 'open order isn’t', 'open orders aren’t')} linked to a project, so the cost isn’t on any job.` });
    const late = past(on(rows, ...ORDERED), 'required_date', today);
    if (late.length) out.push({ tone: 'bad', text: `${plural(late.length, 'delivery is', 'deliveries are')} late: ${late.slice(0, 3).map((r) => r.title).join(', ')}.` });
    const noDate = on(rows, ...ORDERED).filter((r) => !r.required_date).length;
    if (noDate) out.push({ tone: 'warn', text: `${plural(noDate, 'open order has', 'open orders have')} no required date, so a late delivery will not be flagged.` });
    const unpriced = on(rows, ...ORDERED).filter((r) => !(num(r.amount) ?? 0)).length;
    if (unpriced) out.push({ tone: 'warn', text: `${plural(unpriced, 'open order has', 'open orders have')} no amount, so committed cost on the job is understated.` });
    const staleDrafts = on(rows, 'Draft').filter((r) => (daysTo(r.created_at, today) ?? 0) <= -14).length;
    if (staleDrafts) out.push({ tone: 'warn', text: `${plural(staleDrafts, 'draft order has', 'draft orders have')} sat unissued for two weeks or more.` });
    const keyed = rows.filter((r) => text(r.vendor) && num(r.amount) && r.status !== 'Closed').map((r) => ({ ...r, twin: `${same(r.vendor)} ${num(r.amount)} ${text(r.project_id)}` }) as ToolRow);
    for (const g of repeats(keyed, 'twin').slice(0, 2)) out.push({ tone: 'bad', text: `${plural(g.rows.length, 'open order')} to ${text(g.rows[0].vendor)} for ${dollars(num(g.rows[0].amount)!)} on the same job. Check it isn’t ordered twice.` });
    return out;
  },
  facts: (row, today) => {
    if (row.status === 'Closed' || row.status === 'Received') return [];
    const d = daysTo(row.required_date, today);
    return [
      ...(num(row.amount) === null ? [{ tone: 'warn' as const, text: 'No amount' }] : []),
      ...(d !== null && d < 0 && ORDERED.includes(row.status) ? [{ tone: 'bad' as const, text: `Delivery ${plural(-d, 'day')} late` }] : d !== null && d <= 7 && ORDERED.includes(row.status) ? [{ tone: 'warn' as const, text: d === 0 ? 'Needed today' : `Needed in ${plural(d, 'day')}` }] : []),
      ...(!text(row.vendor) ? [{ tone: 'warn' as const, text: 'No supplier named' }] : []),
      ...(!row.project_id ? [{ tone: 'warn' as const, text: 'Not on a job' }] : []),
    ];
  },
  check: (f, today) => [
    ...(!text(f.vendor) ? ['Name the supplier.'] : []),
    ...(num(f.amount) === null || num(f.amount) === 0 ? ['No amount — the job will not show this as committed cost.'] : []),
    ...(!text(f.required_date) ? ['No required date — a late delivery will not be flagged.'] : []),
    ...(text(f.required_date) && text(f.required_date) < today ? ['The required date has already passed — this will show as a late delivery straight away.'] : []),
    ...(!f.project_id ? ['Not on a job — the committed cost will land on no job.'] : []),
  ],
  actions: [
    {
      id: 'issue',
      label: 'Issue',
      from: ['Draft'],
      apply: (row, _a, today) => (!text(row.vendor) ? { error: 'Add the supplier first.' } : num(row.amount) === null ? { error: 'Add the amount first, so the job shows what is committed.' } : { status: 'Issued', ...logged(row, today, `Issued to ${text(row.vendor)} for ${dollars(num(row.amount)!)}`) }),
      done: 'Issued.',
    },
    step('partial', 'Part received', ['Issued', 'Partially Received'], 'Partially Received', (a) => `Part received. Still to come: ${a.what}`, [askWhat('What is still to come')]),
    step('receive', 'All received', ['Issued', 'Partially Received'], 'Received', (a) => said(`Received by ${a.who}`, a.slip ? `Packing slip ${a.slip}` : ''), [askWho('Received by'), { key: 'slip', label: 'Packing slip number', type: 'text' }]),
    step('close', 'Close', ['Received'], 'Closed', 'Closed'),
    step('reopen', 'Reopen', ['Closed'], 'Received', (a) => `Reopened: ${a.what}`, [askWhat('Why this order is open again')]),
  ],
  calculator: {
    title: 'Cable or conduit to order',
    help: 'Total length for equal runs, with an allowance for waste and terminations, rounded up to full lengths. Each cable run comes out of one length with no splice. Conduit is joined.',
    inputs: [
      { key: 'kind', label: 'What it is', type: 'select', options: ['Cable', 'Conduit'], initial: 'Cable' },
      { key: 'runs', label: 'Number of runs' },
      { key: 'length', label: 'Length of each (m)' },
      { key: 'waste', label: 'Allowance (%)', initial: '10' },
      { key: 'piece', label: 'Sold in lengths of (m)', initial: '1' },
      { key: 'price', label: 'Price per metre ($)' },
    ],
    run: (v) => {
      const n = needNumbers(v, { runs: 'the number of runs', length: 'the length', waste: 'the allowance', piece: 'the length it is sold in', price: 'the price per metre' });
      if (typeof n === 'string') return n;
      if (!n.runs || !n.length || !n.piece) return 'Runs, length and sold length all have to be more than zero.';
      const run = n.length * (1 + n.waste / 100);
      // Cable cut to order is sold by the metre, so only a real reel length limits how many runs come out of it
      const whole = v.kind !== 'Conduit' && n.piece > 1;
      if (whole && run > n.piece + 1e-9) return `Each run takes ${plain(run)} m with the allowance, longer than one ${plain(n.piece)} m length. Order a longer reel.`;
      const pieces = whole ? Math.ceil(n.runs / Math.floor(n.piece / run + 1e-9) - 1e-9) : Math.ceil((n.runs * run) / n.piece - 1e-9);
      const metres = pieces * n.piece;
      const cost = cents(metres * n.price);
      return { lines: [['Order', `${plain(metres)} m`], ['Lengths', plain(pieces)], ['Cost before tax', dollars(cost)]], fill: { amount: String(cost), notes: `${plain(n.runs)} runs × ${plain(n.length)} m + ${plain(n.waste)}% = ${plain(metres)} m` } };
    },
  },
};

export const MONEY_TOOLS: Record<string, ModuleTools> = { rfq, rfp, receivables, payables, 'purchase-orders': purchaseOrders };

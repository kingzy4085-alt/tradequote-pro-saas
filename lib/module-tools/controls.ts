// Project controls: RFIs, submittals, drawings, documents, testing, quality and warranty.
import { isDate } from '../calendar';
import { addMonthsTo, addWorkDays, askWhat, askWhen, askWho, daysTo, dollars, logged, loggedOn, needNumbers, num, on, past, percent, plain, plural, repeatFindings, said, same, step, text, within } from './types';
import type { AskField, Finding, ModuleTools, ToolRow } from './types';

const age = (row: ToolRow, today: string) => Math.max(0, -(daysTo(row.created_at, today) ?? 0));

/** Days since the latest logged step starting this way, else since the record was made. */
const sinceStep = (row: ToolRow, today: string, start: string) => {
  const onDay = loggedOn(row, start);
  return onDay ? Math.max(0, -(daysTo(onDay, today) ?? 0)) : age(row, today);
};

/** A count finding, or nothing when the count is zero. `text` takes the count. */
const countFinding = (n: number, tone: Finding['tone'], text: (n: number) => string): Finding[] => (n ? [{ tone, text: text(n) }] : []);

const rfis: ModuleTools = {
  numbering: { field: 'rfi_number', first: 'RFI-001' },
  summary: (rows, today) => {
    const open = on(rows, 'Open');
    const late = past(open, 'due_date', today).length;
    return [
      { label: 'Open', value: plain(open.length), statuses: ['Open'] },
      { label: 'Answer overdue', value: plain(late), tone: late ? 'bad' : 'good' },
      { label: 'Average time open', value: open.length ? plural(Math.round(open.reduce((s, r) => s + age(r, today), 0) / open.length), 'day') : '—' },
      { label: 'Answered, not closed', value: plain(on(rows, 'Answered').length), statuses: ['Answered'] },
    ];
  },
  findings: (rows, today) => [
    ...repeatFindings(rows, 'rfi_number', 'RFI number', 'project_id'),
    ...countFinding(on(rows, 'Open').filter((r) => !text(r.assignee)).length, 'warn', (n) => `${plural(n, 'open RFI has', 'open RFIs have')} nobody named to answer it.`),
    ...countFinding(on(rows, 'Answered').filter((r) => sinceStep(r, today, 'Answer from') >= 14).length, 'warn', (n) => `${plural(n, 'answered RFI has', 'answered RFIs have')} sat unclosed for 14 days or more. Close it or reopen it.`),
  ],
  facts: (row, today) => {
    if (row.status === 'Open' && !row.due_date) return [{ tone: 'warn', text: `Open ${plural(age(row, today), 'day')}, no answer date` }];
    if (row.status === 'Open' && !text(row.assignee)) return [{ tone: 'warn', text: 'Nobody named to answer it' }];
    if (row.status === 'Answered') return [{ tone: 'warn', text: `Answered ${plural(sinceStep(row, today, 'Answer from'), 'day')} ago, not closed` }];
    return [];
  },
  actions: [
    step('answer', 'Record answer', ['Open'], 'Answered', (a) => `Answer from ${a.who}: ${a.what}`, [askWho('Answered by'), askWhat('Answer')]),
    step('close', 'Close', ['Answered'], 'Closed', (a) => said('Closed', a.what), [askWhat('How it was dealt with (drawing, spec or change order)', false)]),
    {
      id: 'chase',
      label: 'Chase',
      from: ['Open'],
      ask: [askWhen('New answer date', (_r, t) => addWorkDays(t, 3))],
      apply: (row, a, today) => (a.when < today ? { error: 'Pick a date from today on. A chase date in the past helps nobody.' } : { due_date: a.when, ...logged(row, today, `Chased. Answer now expected ${a.when}`) }),
      done: 'Follow-up recorded.',
    },
    step('reopen', 'Reopen', ['Answered', 'Closed'], 'Open', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
  ],
  check: (f) => [
    ...(f.status === 'Open' && !text(f.assignee) ? ['Name who it is directed to, so the chase goes to a person.'] : []),
    ...(f.status === 'Open' && !text(f.due_date) ? ['Add the date an answer is due, or it never shows as overdue.'] : []),
  ],
  calculator: {
    title: 'Answer due date',
    help: 'Counts the working days your contract allows for an answer. Weekends are skipped but holidays aren’t, so allow for any in your province.',
    inputs: [
      { key: 'sent', label: 'Date sent', type: 'date' },
      { key: 'days', label: 'Working days allowed', initial: '5' },
    ],
    run: (v) => {
      const days = num(v.days);
      if (!isDate(v.sent)) return 'Pick the date it was sent.';
      if (days === null || days < 1 || days > 260) return 'Enter the working days allowed, from 1 to 260.';
      const due = addWorkDays(v.sent, Math.round(days));
      return { lines: [['Answer due', due]], fill: { due_date: due } };
    },
  },
};

const submittals: ModuleTools = {
  numbering: { field: 'submittal_number', first: 'SUB-001' },
  summary: (rows, today) => {
    const waiting = on(rows, 'Pending Review');
    const approved = on(rows, 'Approved', 'Approved as Noted').length;
    const redo = on(rows, 'Revise & Resubmit').length;
    return [
      { label: 'Waiting on review', value: plain(waiting.length), statuses: ['Pending Review'] },
      { label: 'Longest wait', value: waiting.length ? plural(Math.max(...waiting.map((r) => -Math.min(0, daysTo(loggedOn(r, 'Resubmitted') ?? r.created_at, today) ?? 0))), 'day') : '—' },
      { label: 'To resubmit', value: plain(redo), tone: redo ? 'bad' : 'good', statuses: ['Revise & Resubmit'] },
      { label: 'Approved', value: percent(approved, rows.length), statuses: ['Approved', 'Approved as Noted'] },
    ];
  },
  findings: (rows, today) => [
    ...repeatFindings(rows, 'submittal_number', 'Submittal number', 'project_id'),
    ...countFinding(on(rows, 'Pending Review').filter((r) => sinceStep(r, today, 'Resubmitted') >= 14).length, 'warn', (n) => `${plural(n, 'submittal has', 'submittals have')} waited on review for 14 days or more.`),
    ...countFinding(on(rows, 'Revise & Resubmit').filter((r) => sinceStep(r, today, 'Returned') >= 7).length, 'bad', (n) => `${plural(n, 'submittal was', 'submittals were')} returned a week or more ago and not resubmitted.`),
    ...countFinding(rows.filter((r) => !text(r.spec_section)).length, 'warn', (n) => `${plural(n, 'submittal has', 'submittals have')} no spec section, so it cannot be matched to the spec.`),
  ],
  facts: (row, today) => {
    if (row.status === 'Pending Review') return [{ tone: sinceStep(row, today, 'Resubmitted') >= 14 ? 'bad' : 'warn', text: `Waiting on review ${plural(sinceStep(row, today, 'Resubmitted'), 'day')}` }];
    if (row.status === 'Revise & Resubmit') return [{ tone: 'bad', text: `Returned ${plural(sinceStep(row, today, 'Returned'), 'day')} ago, to resubmit` }];
    if (row.status === 'Approved as Noted') return [{ tone: 'warn', text: 'Approved as noted — build to the reviewer’s notes' }];
    return [];
  },
  actions: [
    step('approve', 'Approved', ['Pending Review'], 'Approved', (a) => `Approved by ${a.who}`, [askWho('Reviewed by')]),
    step('noted', 'Approved as noted', ['Pending Review'], 'Approved as Noted', (a) => `Approved as noted: ${a.what}`, [askWhat('Reviewer’s notes')]),
    step('revise', 'Revise & resubmit', ['Pending Review'], 'Revise & Resubmit', (a) => `Returned: ${a.what}`, [askWhat('What has to change')]),
    step('resubmit', 'Resubmit', ['Revise & Resubmit'], 'Pending Review', (a) => `Resubmitted: ${a.what}`, [askWhat('What was changed')]),
    step('chase', 'Chase review', ['Pending Review'], 'Pending Review', (a) => `Review chased with ${a.who}`, [askWho('Chased with')]),
  ],
  check: (f) => (text(f.spec_section) ? [] : ['Add the spec section, so this can be matched to the spec and to other submittals.']),
  calculator: {
    title: 'Latest date to submit',
    help: 'Works back from the day material has to be on site, through delivery and review. Weekends are skipped but holidays aren’t, so allow for any in your province.',
    inputs: [
      { key: 'need', label: 'Needed on site', type: 'date' },
      { key: 'lead', label: 'Supplier lead time (weeks)' },
      { key: 'review', label: 'Review time (working days)', initial: '10' },
      { key: 'rounds', label: 'Review rounds to allow for', initial: '2' },
    ],
    run: (v, today) => {
      const n = needNumbers(v, { lead: 'the lead time', review: 'the review time', rounds: 'the review rounds' });
      if (typeof n === 'string') return n;
      if (!isDate(v.need)) return 'Pick the date it is needed on site.';
      if (n.lead > 260 || n.review * n.rounds > 520) return 'Check the lead time and review time.';
      const order = addWorkDays(v.need, -Math.round(n.lead * 5));
      const submit = addWorkDays(order, -Math.round(n.review * Math.max(1, n.rounds)));
      return { lines: [['Order by', order], ['Submit by', submit]], note: submit < today ? 'That date has passed. Ask for a faster review or a stocked alternative.' : undefined };
    },
  },
};

/** The revision after this one: 0 to 1, A to B, Z to AA, P2 to P3. */
export function nextRevision(current: unknown): string {
  const now = text(current).toUpperCase();
  if (!now) return 'A';
  const digits = /^(.*?)(\d+)$/.exec(now);
  if (digits) return `${digits[1]}${String(Number(digits[2]) + 1).padStart(digits[2].length, '0')}`;
  const letters = /^(.*?)([A-Z]+)$/.exec(now);
  if (!letters) return `${now}1`;
  const chars = letters[2].split('');
  let i = chars.length - 1;
  while (i >= 0 && chars[i] === 'Z') chars[i--] = 'A';
  if (i < 0) chars.unshift('A');
  else chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
  return `${letters[1]}${chars.join('')}`;
}

const askRevision: AskField = { key: 'rev', label: 'New revision', type: 'text', required: true, initial: (r) => nextRevision(r.revision) };

const drawings: ModuleTools = {
  summary: (rows) => [
    { label: 'Issued for construction', value: plain(on(rows, 'Issued for Construction').length), statuses: ['Issued for Construction'] },
    { label: 'For review', value: plain(on(rows, 'For Review').length), tone: on(rows, 'For Review').length ? 'warn' : 'good', statuses: ['For Review'] },
    { label: 'Superseded', value: plain(on(rows, 'Superseded').length), statuses: ['Superseded'] },
    { label: 'No revision marked', value: plain(on(rows, 'Issued for Construction', 'For Review').filter((r) => !text(r.revision)).length) },
  ],
  findings: (rows, today) => [
    ...repeatFindings(on(rows, 'Issued for Construction'), 'drawing_number', 'More than one current sheet: drawing', 'project_id').map((f): Finding => ({ tone: 'bad', text: `${f.text} Supersede the old one so nobody builds from it.` })),
    ...countFinding(on(rows, 'Issued for Construction').filter((r) => !text(r.drawing_number)).length, 'bad', (n) => `${plural(n, 'sheet is', 'sheets are')} issued for construction with no drawing number.`),
    ...countFinding(on(rows, 'For Review').filter((r) => age(r, today) >= 14).length, 'warn', (n) => `${plural(n, 'sheet has', 'sheets have')} sat for review for 14 days or more.`),
  ],
  facts: (row, today) => {
    if (row.status === 'Issued for Construction' && !text(row.revision)) return [{ tone: 'bad', text: 'Issued with no revision marked' }];
    if (row.status === 'For Review') return [{ tone: 'warn', text: `For review ${plural(age(row, today), 'day')} — not for construction` }];
    if (row.status === 'Superseded') return [{ tone: 'bad', text: 'Superseded — do not build from this sheet' }];
    return [];
  },
  actions: [
    {
      id: 'issue',
      label: 'Issue for construction',
      from: ['For Review'],
      ask: [{ key: 'rev', label: 'Revision being issued', type: 'text', required: true, initial: (r) => text(r.revision) }, askWhen('Issue date', (_r, t) => t)],
      apply: (row, a, today) => ({ status: 'Issued for Construction', revision: a.rev, issued_date: a.when, ...logged(row, today, `Issued for construction, revision ${a.rev}, dated ${a.when}`) }),
      done: 'Issued for construction.',
    },
    {
      id: 'revise',
      label: 'New revision',
      from: ['Issued for Construction', 'For Review'],
      ask: [askRevision, askWhen('Dated', (_r, t) => t), askWhat('What changed', false)],
      apply: (row, a, today) =>
        text(a.rev).toUpperCase() === text(row.revision).toUpperCase()
          ? { error: 'That is the revision it is already on.' }
          : { status: 'For Review', revision: a.rev, issued_date: a.when, ...logged(row, today, said(`Revision ${a.rev} replaces ${text(row.revision) || 'the first issue'}`, a.what)) },
      done: 'New revision recorded. Review it, then issue it for construction.',
    },
    step('supersede', 'Supersede', ['Issued for Construction', 'For Review'], 'Superseded', (a) => `Superseded by ${a.what}`, [{ key: 'what', label: 'Replaced by', type: 'text', required: true, placeholder: 'e.g. E-101 Rev C' }]),
  ],
  check: (f, today) => [
    ...(f.status === 'Issued for Construction' && !text(f.revision) ? ['Add the revision, so the crew can check the sheet in their hands.'] : []),
    ...(f.status !== 'Superseded' && !text(f.drawing_number) ? ['Add the drawing number, so this sheet can be told from the next one.'] : []),
    ...(text(f.issued_date) && text(f.issued_date) > today ? ['The issue date is in the future.'] : []),
  ],
  calculator: {
    title: 'Length from a scaled drawing',
    help: 'Measure the printed sheet in millimetres. Only as good as the print: check one known dimension first.',
    inputs: [
      { key: 'mm', label: 'Measured on paper (mm)' },
      { key: 'scale', label: 'Scale 1 to', initial: '50' },
      { key: 'drops', label: 'Drops and rises (m)', initial: '0' },
      { key: 'waste', label: 'Allowance (%)', initial: '10' },
    ],
    run: (v) => {
      const n = needNumbers(v, { mm: 'the measured length', scale: 'the scale', drops: 'the drops', waste: 'the allowance' });
      if (typeof n === 'string') return n;
      if (!n.mm || !n.scale) return 'The measured length and scale have to be more than zero.';
      const run = (n.mm * n.scale) / 1000;
      return { lines: [['On the plan', `${plain(run)} m`], ['With drops and allowance', `${plain((run + n.drops) * (1 + n.waste / 100))} m`]] };
    },
  },
};

const documents: ModuleTools = {
  summary: (rows) => [
    { label: 'Active', value: plain(on(rows, 'Active').length), statuses: ['Active'] },
    { label: 'Drafts', value: plain(on(rows, 'Draft').length), tone: on(rows, 'Draft').length ? 'warn' : 'plain', statuses: ['Draft'] },
    { label: 'Archived', value: plain(on(rows, 'Archived').length), statuses: ['Archived'] },
    { label: 'Categories', value: plain(new Set(rows.map((r) => text(r.category).toLowerCase()).filter(Boolean)).size) },
  ],
  findings: (rows, today) => [
    ...repeatFindings(on(rows, 'Active'), 'title', 'More than one active copy:', 'project_id'),
    ...countFinding(on(rows, 'Draft').filter((r) => age(r, today) >= 30).length, 'warn', (n) => `${plural(n, 'draft has', 'drafts have')} sat unpublished for 30 days or more.`),
    ...countFinding(on(rows, 'Active').filter((r) => !text(r.category)).length, 'warn', (n) => `${plural(n, 'active document has', 'active documents have')} no category, so it is hard to find.`),
  ],
  facts: (row, today) => {
    if (row.status === 'Active' && !text(row.version)) return [{ tone: 'warn', text: 'No version marked' }];
    if (row.status === 'Draft') return [{ tone: 'warn', text: `Draft ${plural(age(row, today), 'day')} — not the copy to work from` }];
    if (row.status === 'Archived') return [{ tone: 'warn', text: 'Archived — kept for the record, not current' }];
    return [];
  },
  actions: [
    {
      id: 'publish',
      label: 'Make active',
      from: ['Draft', 'Archived'],
      ask: [{ key: 'rev', label: 'Version being made active', type: 'text', required: true, initial: (r) => text(r.version) || '1' }],
      apply: (row, a, today) => ({ status: 'Active', version: a.rev, ...logged(row, today, `Made active, version ${a.rev}`) }),
      done: 'Made active.',
    },
    step('review', 'Record review', ['Active'], 'Active', (a) => `Reviewed by ${a.who}: still current`, [askWho('Reviewed by')]),
    {
      id: 'version',
      label: 'New version',
      from: ['Active', 'Draft'],
      ask: [{ key: 'rev', label: 'New version', type: 'text', required: true, initial: (r) => (text(r.version) ? nextRevision(r.version) : '1') }, askWhat('What changed', false)],
      apply: (row, a, today) =>
        text(a.rev).toUpperCase() === text(row.version).toUpperCase() ? { error: 'That is the version it is already on.' } : { version: a.rev, ...logged(row, today, said(`Version ${a.rev} replaces ${text(row.version) || 'the first copy'}`, a.what)) },
      done: 'New version recorded. Add the new file under Files.',
    },
    step('archive', 'Archive', ['Active', 'Draft'], 'Archived', (a) => said('Archived', a.what), [askWhat('Why (replaced by, job closed…)', false)]),
  ],
  check: (f) => [
    ...(f.status === 'Active' && !text(f.version) ? ['Add the version, so anyone holding a copy can tell if it is current.'] : []),
    ...(!text(f.category) ? ['Add a category (spec, manual, procedure…) so it can be found again.'] : []),
  ],
};

const siteVault: ModuleTools = {
  summary: (rows, today) => {
    const soon = within(rows, 'expiry_date', today, 30).length;
    const gone = past(rows, 'expiry_date', today).length;
    return [
      { label: 'Secure', value: plain(on(rows, 'Secure').length), statuses: ['Secure'] },
      { label: 'Expiring in 30 days', value: plain(soon), tone: soon ? 'warn' : 'good' },
      { label: 'Past expiry', value: plain(gone), tone: gone ? 'bad' : 'good' },
      { label: 'No expiry date', value: plain(rows.filter((r) => !r.expiry_date).length) },
    ];
  },
  findings: (rows, today) => [
    ...countFinding(rows.filter((r) => !text(r.confidentiality)).length, 'warn', (n) => `${plural(n, 'item has', 'items have')} no confidentiality level.`),
    ...countFinding(on(rows, 'Secure').filter((r) => (daysTo(r.expiry_date, today) ?? 0) < 0).length, 'bad', (n) => `${plural(n, 'item is', 'items are')} past expiry but still marked Secure. Renew or mark expired.`),
    ...countFinding(rows.filter((r) => !text(r.document_type)).length, 'warn', (n) => `${plural(n, 'item has', 'items have')} no type entered.`),
  ],
  facts: (row, today) => {
    const d = daysTo(row.expiry_date, today);
    if (row.status === 'Secure' && d !== null && d < 0) return [{ tone: 'bad', text: `Expired ${plural(-d, 'day')} ago, still marked Secure` }];
    if (d !== null && d >= 0 && d <= 30) return [{ tone: 'warn', text: `Expires in ${plural(d, 'day')}` }];
    if (!row.expiry_date) return [{ tone: 'warn', text: 'No expiry date — nobody is warned before it lapses' }];
    return [];
  },
  actions: [
    {
      id: 'renew',
      label: 'Renew',
      from: ['Secure', 'Expired'],
      ask: [askWhen('New expiry date')],
      apply: (row, a, today) => (a.when <= today ? { error: 'Pick a date after today.' } : { status: 'Secure', expiry_date: a.when, ...logged(row, today, `Renewed to ${a.when}`) }),
      done: 'Renewed.',
    },
    {
      id: 'expire',
      label: 'Mark expired',
      from: ['Secure'],
      ask: [askWhat('Why (lapsed, replaced, access revoked…)')],
      // A future expiry date and an Expired status contradict each other; the
      // edit form refuses that pair, so this step must too.
      apply: (row, a, today) =>
        (daysTo(row.expiry_date, today) ?? -1) >= 0
          ? { error: 'Its expiry date is still ahead, so it is not expired yet. Edit the date first if it ended early.' }
          : { status: 'Expired', ...logged(row, today, `Marked expired: ${a.what}`) },
      done: 'Marked expired.',
    },
  ],
  check: (f) => [
    ...(!text(f.confidentiality) ? ['Pick a confidentiality level — this is the restricted register.'] : []),
    ...(!text(f.expiry_date) ? ['Add the expiry date, or nobody is warned before it lapses.'] : []),
  ],
};

const commissioning: ModuleTools = {
  summary: (rows) => {
    const failed = on(rows, 'Failed').length;
    return [
      { label: 'Passed', value: percent(on(rows, 'Passed').length, rows.length), caption: `${on(rows, 'Passed').length} of ${rows.length} checks`, statuses: ['Passed'] },
      { label: 'Failed', value: plain(failed), tone: failed ? 'bad' : 'good', statuses: ['Failed'] },
      { label: 'In progress', value: plain(on(rows, 'In Progress').length), statuses: ['In Progress'] },
      { label: 'Not started', value: plain(on(rows, 'Not Started').length), statuses: ['Not Started'] },
    ];
  },
  findings: (rows) => {
    const systems = new Map<string, ToolRow[]>();
    for (const r of rows) if (same(r.system_type)) systems.set(same(r.system_type), [...(systems.get(same(r.system_type)) ?? []), r]);
    const loose = on(rows, 'Failed').filter((r) => !same(r.system_type)).length;
    // Only what was recorded. Whether a system is ready is for the person signing it over.
    return [
      ...[...systems.values()].slice(0, 6).map((list): Finding => {
        const passed = on(list, 'Passed').length;
        return { tone: passed === list.length ? 'good' : on(list, 'Failed').length ? 'bad' : 'warn', text: `${text(list[0].system_type)}: ${passed} of ${plural(list.length, 'recorded check')} passed.` };
      }),
      ...(systems.size > 6 ? [{ tone: 'warn' as const, text: `+${systems.size - 6} more systems recorded — see the list below.` }] : []),
      ...(loose ? [{ tone: 'bad' as const, text: `${plural(loose, 'failed check has', 'failed checks have')} no system entered.` }] : []),
    ];
  },
  facts: (row, today) => {
    if (row.status === 'Failed') return [{ tone: 'bad', text: `Failed ${plural(sinceStep(row, today, 'Failed'), 'day')} ago, not retested` }];
    if (row.status === 'In Progress' && age(row, today) >= 14) return [{ tone: 'warn', text: `In progress ${plural(age(row, today), 'day')}` }];
    if (!text(row.equipment_tag) && row.status !== 'Passed') return [{ tone: 'warn', text: 'No equipment tag' }];
    return [];
  },
  actions: [
    step('start', 'Start', ['Not Started'], 'In Progress', (a) => said('Started', a.who && `by ${a.who}`), [{ key: 'who', label: 'Started by', type: 'text', placeholder: 'Name (optional)' }]),
    step('pass', 'Passed', ['In Progress', 'Not Started'], 'Passed', (a) => said(`Passed, tested by ${a.who}`, a.what), [askWho('Tested by'), askWhat('Readings and settings', false)]),
    step('fail', 'Failed', ['In Progress', 'Not Started'], 'Failed', (a) => said(`Failed, tested by ${a.who}`, a.what), [askWho('Tested by'), askWhat('What failed')]),
    step('retest', 'Retest', ['Failed', 'Passed'], 'In Progress', (a) => `Retest: ${a.what}`, [askWhat('What was corrected')]),
  ],
  check: (f) => [
    ...(!text(f.equipment_tag) ? ['Add the equipment tag, so this check can be matched to the gear and its warranty.'] : []),
    ...(!text(f.system_type) ? ['Add the system, so passed checks add up by system.'] : []),
  ],
  calculator: {
    title: 'Three-phase voltage unbalance',
    help: 'Line-to-line readings at the motor or panel: the largest difference from the average, over the average.',
    inputs: [
      { key: 'ab', label: 'A to B (V)' },
      { key: 'bc', label: 'B to C (V)' },
      { key: 'ca', label: 'C to A (V)' },
    ],
    run: (v) => {
      const n = needNumbers(v, { ab: 'the A to B voltage', bc: 'the B to C voltage', ca: 'the C to A voltage' });
      if (typeof n === 'string') return n;
      const average = (n.ab + n.bc + n.ca) / 3;
      if (!average) return 'Enter the three voltages.';
      const off = Math.max(...[n.ab, n.bc, n.ca].map((x) => Math.abs(x - average)));
      const pct = (off / average) * 100;
      return {
        lines: [['Average', `${plain(average, 1)} V`], ['Unbalance', `${plain(pct)}%`]],
        note: pct > 5 ? 'Over 5%. Motors shouldn’t be run on this. Find the cause first.' : pct > 1 ? 'Over 1%. Motors are normally derated above this. Check the manufacturer’s curve.' : 'At or under 1%.',
        fill: { notes: `Voltage A-B ${plain(n.ab)}, B-C ${plain(n.bc)}, C-A ${plain(n.ca)}. Unbalance ${plain(pct)}%.` },
      };
    },
  },
};

/** A megohm figure from what people type on a meter sheet: "550", ">1000", "1.5 GΩ", "0,5", "800 Ω". */
export function megohms(reading: unknown): number | null {
  // "1,500" is fifteen hundred. Any other comma is a decimal point, as in French.
  const raw = String(reading ?? '').trim().replace(/([1-9]\d{0,2}),(?=\d{3}(?!\d))/g, '$1').replace(',', '.');
  const m = /^[><≥≤~]*\s*(\d+(?:\.\d+)?)\s*(t|g|m|k|[\u03a9\u2126]|ohm)?/i.exec(raw);
  if (!m) return null;
  const unit = (m[2] ?? 'm').toLowerCase();
  return (Number(m[1]) * ({ t: 1e12, g: 1e9, m: 1e6, k: 1000 }[unit] ?? 1)) / 1e6;
}

/** A continuity test, where a low reading is the good one: it says so, or it reads 100 Ω or less. */
export function isContinuity(r: Record<string, unknown>): boolean {
  const reading = megohms(r.reading);
  return /continu/i.test(`${text(r.title)} ${text(r.test_voltage)}`) || (reading !== null && reading <= 0.0001);
}

const cableTesting: ModuleTools = {
  summary: (rows) => {
    const failed = on(rows, 'Fail', 'Retest').length;
    const readings = on(rows, 'Pass').filter((r) => !isContinuity(r)).map((r) => megohms(r.reading)).filter((n): n is number => n !== null);
    return [
      { label: 'Passed', value: plain(on(rows, 'Pass').length), statuses: ['Pass'] },
      { label: 'Failed or to retest', value: plain(failed), tone: failed ? 'bad' : 'good', statuses: ['Fail', 'Retest'] },
      { label: 'Pass rate', value: percent(on(rows, 'Pass').length, rows.length) },
      { label: 'Lowest passing insulation reading', value: readings.length ? `${plain(Math.min(...readings))} MΩ` : '—' },
    ];
  },
  findings: (rows, today) => {
    const blank = on(rows, 'Pass').filter((r) => megohms(r.reading) === null).length;
    return [
      ...repeatFindings(rows.filter((r) => !isContinuity(r)), 'cable_tag', 'Cable tag', 'project_id'),
      ...(blank ? [{ tone: 'warn' as const, text: `${plural(blank, 'test is', 'tests are')} marked Pass with no reading.` }] : []),
      ...countFinding(on(rows, 'Fail', 'Retest').filter((r) => age(r, today) >= 7).length, 'bad', (n) => `${plural(n, 'failed test has', 'failed tests have')} waited a week or more for a retest.`),
      ...countFinding(rows.filter((r) => !text(r.cable_tag)).length, 'warn', (n) => `${plural(n, 'test has', 'tests have')} no cable tag, so the result cannot be tied to a cable.`),
    ];
  },
  facts: (row, today) => {
    const reading = megohms(row.reading);
    if (row.status === 'Pass' && reading !== null && reading < 1 && !isContinuity(row)) return [{ tone: 'bad', text: 'Under 1 MΩ. Check this result' }];
    if (row.status === 'Fail') return [{ tone: 'bad', text: `Failed — retest before energizing (${plural(age(row, today), 'day')} old)` }];
    if (row.status === 'Retest') return [{ tone: 'warn', text: 'Waiting on a retest result' }];
    if (!text(row.test_voltage) && !isContinuity(row)) return [{ tone: 'warn', text: 'No test voltage recorded' }];
    return [];
  },
  actions: [
    {
      id: 'result',
      label: 'Record retest',
      from: ['Pass', 'Fail', 'Retest'],
      ask: [
        { key: 'volts', label: 'Test voltage', type: 'text', required: true, initial: (r) => text(r.test_voltage) },
        { key: 'reading', label: 'Reading (MΩ)', type: 'text', required: true },
        { key: 'result', label: 'Result against your spec', type: 'select', options: ['Pass', 'Fail'], required: true },
      ],
      apply: (row, a, today) =>
        megohms(a.reading) === null
          ? { error: 'Enter the reading as a number, for example 550 or 1.5 G.' }
          : { status: a.result, test_voltage: a.volts, reading: a.reading, ...logged(row, today, `Retest at ${a.volts}: ${a.reading}${/[a-z\u03a9\u2126]/i.test(a.reading) ? '' : ' MΩ'}, ${a.result}. Before: ${text(row.reading) || 'no reading'}, ${row.status}`) },
      done: 'Retest recorded.',
    },
    step('retest', 'Needs retest', ['Pass', 'Fail'], 'Retest', (a) => `Retest needed: ${a.what}`, [askWhat('Why')]),
  ],
  check: (f) => {
    const reading = megohms(f.reading);
    const out: string[] = [];
    if (!text(f.cable_tag)) out.push('Add the cable tag, so this result can be tied to a cable.');
    if (!text(f.test_voltage)) out.push('Add the test voltage — a reading without it cannot be compared.');
    if (f.status === 'Pass' && reading === null) out.push('This is marked Pass with no reading.');
    else if (f.status === 'Pass' && reading !== null && reading < 1 && !isContinuity(f)) out.push('Under 1 MΩ and marked Pass. Check it against your spec.');
    if (f.status === 'Fail' && reading === null) out.push('Add the failing reading, so the retest can be compared with it.');
    return out;
  },
  calculator: {
    title: 'Insulation resistance, corrected to 20 °C',
    help: 'Compares readings taken at different temperatures. Uses the common rule that resistance halves for each 10 °C rise.',
    inputs: [
      { key: 'reading', label: 'Reading (MΩ)' },
      { key: 'temp', label: 'Cable temperature (°C)' },
      { key: 'metres', label: 'Cable length (m)' },
      { key: 'minimum', label: 'Minimum in your spec (MΩ)' },
    ],
    run: (v) => {
      const n = needNumbers(v, { reading: 'the reading', metres: 'the length', minimum: 'the minimum your spec calls for' });
      if (typeof n === 'string') return n;
      const temp = num(v.temp);
      if (temp === null || temp < -50 || temp > 120) return 'Enter the cable temperature, from -50 to 120 °C.';
      if (!n.metres) return 'Enter the cable length.';
      const at20 = n.reading * 2 ** ((temp - 20) / 10);
      const meets = at20 >= n.minimum;
      return {
        lines: [['At 20 °C', `${plain(at20)} MΩ`], ['For 1 km of it', `${plain((at20 * n.metres) / 1000)} MΩ·km`], ['Against your minimum', meets ? 'Meets it' : 'Below it']],
        note: 'An approximation. The cable maker’s correction factors and your project spec decide the result.',
        fill: { reading: String(n.reading), notes: `${plain(n.reading)} MΩ at ${plain(temp)} °C = ${plain(at20)} MΩ at 20 °C. Spec minimum ${plain(n.minimum)} MΩ.`, status: meets ? 'Pass' : 'Fail' },
      };
    },
  },
};

const qualityControl: ModuleTools = {
  summary: (rows) => {
    const failed = on(rows, 'Failed').length;
    return [
      { label: 'Open checks', value: plain(on(rows, 'Open').length), statuses: ['Open'] },
      { label: 'Failed', value: plain(failed), tone: failed ? 'bad' : 'good', statuses: ['Failed'] },
      { label: 'Passed', value: plain(on(rows, 'Passed').length), statuses: ['Passed'] },
      { label: 'Pass rate', value: percent(on(rows, 'Passed').length, on(rows, 'Passed', 'Failed').length) },
    ];
  },
  findings: (rows, today) => [
    ...countFinding(on(rows, 'Passed', 'Failed').filter((r) => !text(r.checked_by)).length, 'warn', (n) => `${plural(n, 'finished check has', 'finished checks have')} no name on it.`),
    ...countFinding(on(rows, 'Open').filter((r) => age(r, today) >= 14).length, 'warn', (n) => `${plural(n, 'check has', 'checks have')} sat open for 14 days or more.`),
    ...countFinding(on(rows, 'Failed').filter((r) => sinceStep(r, today, 'Failed') >= 7).length, 'bad', (n) => `${plural(n, 'failed check has', 'failed checks have')} not been checked again within a week.`),
  ],
  facts: (row, today) => {
    if (row.status === 'Failed') return [{ tone: 'bad', text: `Failed ${plural(sinceStep(row, today, 'Failed'), 'day')} ago, not checked again` }];
    if (row.status === 'Open' && age(row, today) >= 14) return [{ tone: 'warn', text: `Open ${plural(age(row, today), 'day')}` }];
    if (row.status !== 'Open' && !text(row.checked_by)) return [{ tone: 'warn', text: 'No name on this check' }];
    return [];
  },
  actions: [
    step('pass', 'Passed', ['Open'], 'Passed', (a) => said(`Passed, checked by ${a.who}`, a.what), [askWho('Checked by'), askWhat('Values and tool used', false)], (a, _r, today) => ({ checked_by: a.who, check_date: today })),
    step('fail', 'Failed', ['Open'], 'Failed', (a) => said(`Failed, checked by ${a.who}`, a.what), [askWho('Checked by'), askWhat('What was wrong')], (a, _r, today) => ({ checked_by: a.who, check_date: today })),
    step('recheck', 'Check again', ['Failed', 'Passed'], 'Open', (a) => `To be checked again: ${a.what}`, [askWhat('What was corrected')]),
  ],
  check: (f, today) => [
    ...(f.status !== 'Open' && !text(f.checked_by) ? ['Name who checked it — a finished check with no name proves nothing.'] : []),
    ...(text(f.check_date) && text(f.check_date) > today ? ['The check date is in the future.'] : []),
  ],
  calculator: {
    title: 'Torque units',
    help: 'Converts a termination torque between N·m, lb·in and lb·ft. Use the value on the equipment label.',
    inputs: [
      { key: 'value', label: 'Torque' },
      { key: 'unit', label: 'Unit', type: 'select', options: ['N·m', 'lb·in', 'lb·ft'], initial: 'lb·in' },
    ],
    run: (v) => {
      const n = needNumbers(v, { value: 'the torque' });
      if (typeof n === 'string') return n;
      const inNm = { 'N·m': 1, 'lb·in': 0.1129848, 'lb·ft': 1.3558179 }[v.unit];
      if (!inNm) return 'Pick the unit.';
      const nm = n.value * inNm;
      const lines: [string, string][] = [['N·m', plain(nm)], ['lb·in', plain(nm / 0.1129848, 1)], ['lb·ft', plain(nm / 1.3558179, 1)]];
      return { lines, fill: { notes: `Torque ${lines.map(([u, x]) => `${x} ${u}`).join(' = ')}` } };
    },
  },
};

const nonConformance: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'Open', 'Disposition Pending');
    return [
      { label: 'Not closed', value: plain(live.length), tone: live.length ? 'warn' : 'good', statuses: ['Open', 'Disposition Pending'] },
      { label: 'No disposition yet', value: plain(live.filter((r) => !text(r.disposition)).length) },
      { label: 'Oldest open', value: live.length ? plural(Math.max(...live.map((r) => age(r, today))), 'day') : '—' },
      { label: 'Closed', value: percent(on(rows, 'Closed').length, rows.length), statuses: ['Closed'] },
    ];
  },
  findings: (rows, today) => {
    const counts = ['Rework', 'Repair', 'Use As Is', 'Reject'].map((d) => [d, rows.filter((r) => r.disposition === d).length] as const).filter(([, c]) => c);
    const live = on(rows, 'Open', 'Disposition Pending');
    return [
      ...(counts.length > 1 ? [{ tone: 'warn' as const, text: `By disposition: ${counts.map(([d, c]) => `${d} ${c}`).join(', ')}.` }] : []),
      ...countFinding(live.filter((r) => age(r, today) >= 30).length, 'bad', (n) => `${plural(n, 'non-conformance has', 'non-conformances have')} been open for 30 days or more.`),
      ...countFinding(live.filter((r) => !text(r.raised_by)).length, 'warn', (n) => `${plural(n, 'open non-conformance has', 'open non-conformances have')} nobody named as raising it.`),
    ];
  },
  facts: (row, today) => {
    if (row.status === 'Closed') return [];
    if (!text(row.disposition)) return [{ tone: 'bad', text: `Open ${plural(age(row, today), 'day')}, no disposition yet` }];
    return [{ tone: age(row, today) >= 30 ? 'bad' : 'warn', text: `${row.disposition} — open ${plural(age(row, today), 'day')}, not verified closed` }];
  },
  actions: [
    step('dispose', 'Set disposition', ['Open', 'Disposition Pending'], 'Disposition Pending', (a) => `Disposition ${a.choice}: ${a.what}`, [{ key: 'choice', label: 'Disposition', type: 'select', options: ['Rework', 'Repair', 'Use As Is', 'Reject'], required: true, initial: (r) => text(r.disposition) }, askWhat('Reason and who agreed')], (a) => ({ disposition: a.choice })),
    {
      id: 'close',
      label: 'Verify and close',
      from: ['Open', 'Disposition Pending'],
      ask: [askWho('Verified by'), askWhat('What was checked')],
      apply: (row, a, today) => (text(row.disposition) ? { status: 'Closed', ...logged(row, today, `Verified and closed by ${a.who}: ${a.what}`) } : { error: 'Set the disposition before closing this.' }),
      done: 'Closed.',
    },
    step('reopen', 'Reopen', ['Closed'], 'Open', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
  ],
  check: (f) => [
    ...(f.status === 'Closed' && !text(f.disposition) ? ['A closed non-conformance needs its disposition on record.'] : []),
    ...(!text(f.raised_by) ? ['Name who raised it, so questions go back to a person.'] : []),
  ],
  calculator: {
    title: 'Cost of rework',
    help: 'Labour and material to put it right, and what it takes off the job’s profit.',
    inputs: [
      { key: 'hours', label: 'Rework hours' },
      { key: 'rate', label: 'Labour cost ($/hr)' },
      { key: 'material', label: 'Material ($)', initial: '0' },
      { key: 'backcharge', label: 'Back-charged to others ($)', initial: '0' },
    ],
    run: (v) => {
      const n = needNumbers(v, { hours: 'the rework hours', rate: 'the labour cost', material: 'the material cost', backcharge: 'the back-charge' });
      if (typeof n === 'string') return n;
      const cost = n.hours * n.rate + n.material;
      return { lines: [['Labour', dollars(n.hours * n.rate)], ['Total cost', dollars(cost)], ['Cost to you', dollars(Math.max(0, cost - n.backcharge))]], fill: { notes: `Rework cost ${dollars(cost)} (${plain(n.hours)} h at ${dollars(n.rate)} + ${dollars(n.material)} material). Back-charged ${dollars(n.backcharge)}.` } };
    },
  },
};

const defectLiability: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'Open', 'Scheduled');
    const critical = live.filter((r) => r.severity === 'Critical').length;
    return [
      { label: 'Open', value: plain(on(rows, 'Open').length), tone: on(rows, 'Open').length ? 'warn' : 'good', statuses: ['Open'] },
      { label: 'Critical, not fixed', value: plain(critical), tone: critical ? 'bad' : 'good' },
      { label: 'Visit booked', value: plain(on(rows, 'Scheduled').length), statuses: ['Scheduled'] },
      { label: 'Oldest open', value: live.length ? plural(Math.max(...live.map((r) => age(r, today))), 'day') : '—' },
    ];
  },
  findings: (rows, today) => {
    const places = new Map<string, number>();
    for (const r of rows) if (text(r.facility)) places.set(text(r.facility), (places.get(text(r.facility)) ?? 0) + 1);
    const worst = [...places].sort((a, b) => b[1] - a[1])[0];
    const live = on(rows, 'Open', 'Scheduled');
    return [
      ...(worst && worst[1] > 2 ? [{ tone: 'warn' as const, text: `${worst[0]} has had ${worst[1]} callbacks. Look for one cause.` }] : []),
      ...countFinding(live.filter((r) => r.severity === 'Critical' && age(r, today) >= 7).length, 'bad', (n) => `${plural(n, 'critical defect has', 'critical defects have')} waited a week or more.`),
      ...countFinding(live.filter((r) => !text(r.severity)).length, 'warn', (n) => `${plural(n, 'open defect has', 'open defects have')} no severity, so it cannot be triaged.`),
    ];
  },
  facts: (row, today) => {
    if (row.status === 'Closed') return [];
    if (row.severity === 'Critical') return [{ tone: 'bad', text: `Critical, open ${plural(age(row, today), 'day')}` }];
    if (row.status === 'Open' && age(row, today) >= 14) return [{ tone: 'warn', text: `Open ${plural(age(row, today), 'day')}, no visit booked` }];
    return [];
  },
  actions: [
    {
      id: 'book',
      label: 'Book visit',
      from: ['Open', 'Scheduled'],
      ask: [askWhen('Visit date'), askWho('Who is going')],
      apply: (row, a, today) => (a.when < today ? { error: 'Pick a visit date from today on.' } : { status: 'Scheduled', ...logged(row, today, `Visit booked for ${a.when} with ${a.who}`) }),
      done: 'Visit booked.',
    },
    step('fix', 'Fixed', ['Open', 'Scheduled'], 'Closed', (a) => `Fixed by ${a.who}: ${a.what}`, [askWho('Fixed by'), askWhat('Cause and repair')]),
    step('reopen', 'Reopen', ['Closed'], 'Open', (a) => `Reopened: ${a.what}`, [askWhat('Why')]),
  ],
  check: (f) => [
    ...(!text(f.facility) ? ['Add the facility, so callbacks at one place add up.'] : []),
    ...(!text(f.severity) ? ['Pick a severity, so critical defects surface first.'] : []),
  ],
  calculator: {
    title: 'Is it still under warranty?',
    help: 'Compares the day the defect was reported with the end of your workmanship warranty.',
    inputs: [
      { key: 'turnover', label: 'Turnover or substantial completion', type: 'date' },
      { key: 'months', label: 'Workmanship warranty (months)', initial: '12' },
      { key: 'reported', label: 'Defect reported', type: 'date' },
    ],
    run: (v) => {
      const months = num(v.months);
      if (!isDate(v.turnover) || !isDate(v.reported)) return 'Pick the turnover date and the day it was reported.';
      if (!months || months < 1 || months > 240) return 'Enter the warranty in months, from 1 to 240.';
      const end = addMonthsTo(v.turnover, Math.round(months));
      const left = daysTo(end, v.reported)!;
      return { lines: [['Warranty ends', end], ['When reported', left >= 0 ? `Under warranty, ${plural(left, 'day')} left` : `Ended ${plural(-left, 'day')} before`]], note: 'Your contract wording decides. Some run from acceptance, not turnover.' };
    },
  },
};

const warranty: ModuleTools = {
  summary: (rows, today) => {
    const live = on(rows, 'Active', 'Expiring');
    const soon = within(live, 'expiry_date', today, 60).length;
    return [
      { label: 'Under warranty', value: plain(live.filter((r) => (daysTo(r.expiry_date, today) ?? 0) >= 0).length), statuses: ['Active', 'Expiring'] },
      { label: 'Ending in 60 days', value: plain(soon), tone: soon ? 'warn' : 'good' },
      { label: 'Claims open', value: plain(on(rows, 'Claimed').length), statuses: ['Claimed'] },
      { label: 'Expired', value: plain(on(rows, 'Expired').length), statuses: ['Expired'] },
    ];
  },
  findings: (rows, today) => [
    ...countFinding(on(rows, 'Claimed').filter((r) => sinceStep(r, today, 'Claim started') >= 30).length, 'bad', (n) => `${plural(n, 'claim has', 'claims have')} been open for 30 days or more. Chase the supplier.`),
    ...countFinding(on(rows, 'Active', 'Expiring').filter((r) => !r.expiry_date).length, 'warn', (n) => `${plural(n, 'warranty has', 'warranties have')} no end date, so nobody is warned before it runs out.`),
    ...countFinding(on(rows, 'Active', 'Expiring').filter((r) => (daysTo(r.expiry_date, today) ?? 0) < 0).length, 'bad', (n) => `${plural(n, 'warranty is', 'warranties are')} past its end date but still marked live.`),
  ],
  facts: (row, today) => {
    const d = daysTo(row.expiry_date, today);
    if (row.status === 'Claimed') return [{ tone: sinceStep(row, today, 'Claim started') >= 30 ? 'bad' : 'warn', text: `Claim open ${plural(sinceStep(row, today, 'Claim started'), 'day')}` }];
    if (d === null) return [{ tone: 'warn', text: 'No end date' }];
    if (d < 0 && row.status !== 'Expired') return [{ tone: 'bad', text: `Ended ${plural(-d, 'day')} ago, still marked ${row.status}` }];
    return d >= 0 && d <= 60 ? [{ tone: 'warn', text: `${plural(d, 'day')} left. Inspect it before it ends` }] : [];
  },
  actions: [
    step('claim', 'Start a claim', ['Active', 'Expiring', 'Expired'], 'Claimed', (a) => said(`Claim started, reference ${a.ref || 'not given yet'}`, a.what), [{ key: 'ref', label: 'Claim or RMA number', type: 'text' }, askWhat('What failed')]),
    step('chase', 'Chase claim', ['Claimed'], 'Claimed', (a) => `Claim chased with ${a.who}`, [askWho('Chased with')]),
    {
      id: 'settle',
      label: 'Settle claim',
      from: ['Claimed'],
      ask: [askWhat('Outcome')],
      apply: (row, a, today) => {
        const d = daysTo(row.expiry_date, today);
        return { status: d === null ? 'Active' : d < 0 ? 'Expired' : d <= 30 ? 'Expiring' : 'Active', ...logged(row, today, `Claim settled: ${a.what}`) };
      },
      done: 'Claim settled.',
    },
    {
      id: 'extend',
      label: 'Extend',
      from: ['Active', 'Expiring', 'Expired'],
      ask: [askWhen('New end date')],
      apply: (row, a, today) => (a.when <= today ? { error: 'Pick a date after today.' } : { status: (daysTo(a.when, today) ?? 0) <= 30 ? 'Expiring' : 'Active', expiry_date: a.when, ...logged(row, today, `Extended to ${a.when}`) }),
      done: 'Warranty extended.',
    },
  ],
  check: (f) => [
    ...(!text(f.expiry_date) ? ['Add the end date, or nobody is warned before it runs out.'] : []),
    ...(!text(f.equipment_tag) ? ['Add the equipment tag, so this warranty can be matched to the gear and its commissioning checks.'] : []),
  ],
  calculator: {
    title: 'Warranty end date',
    help: 'From the start date and the length on the warranty card.',
    inputs: [
      { key: 'start', label: 'Starts', type: 'date' },
      { key: 'months', label: 'Length (months)', initial: '12' },
    ],
    run: (v, today) => {
      const months = num(v.months);
      if (!isDate(v.start)) return 'Pick the start date.';
      if (!months || months < 1 || months > 600) return 'Enter the length in months, from 1 to 600.';
      const end = addMonthsTo(v.start, Math.round(months));
      const left = daysTo(end, today)!;
      return { lines: [['Ends', end], [left < 0 ? 'Ended' : 'Time left', left < 0 ? `${plural(-left, 'day')} ago` : plural(left, 'day')]], fill: { expiry_date: end } };
    },
  },
};

export const CONTROLS_TOOLS: Record<string, ModuleTools> = {
  rfis,
  submittals,
  drawings,
  documents,
  'site-vault': siteVault,
  commissioning,
  'cable-testing': cableTesting,
  'quality-control': qualityControl,
  'non-conformance': nonConformance,
  'defect-liability': defectLiability,
  warranty,
};

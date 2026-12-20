// Status guards for project-controls, resources and money modules: a record starts at
// the beginning of its workflow, and afterwards only moves along the steps its
// workflow buttons offer. The generic status picker used to let anyone jump
// straight to Answered / Passed / Hired / Closed with no name, answer or
// evidence recorded. No database change: the API checks the move against the
// record as it stands, and the form only offers moves that will be accepted.

/** Modules whose new records must start at their first workflow status. */
export const CREATE_START_STATUS: Record<string, string> = {
  rfis: 'Open',
  submittals: 'Pending Review',
  commissioning: 'Not Started',
  'quality-control': 'Open',
  'non-conformance': 'Open',
  'defect-liability': 'Open',
  hiring: 'Applied',
  maintenance: 'Scheduled',
  // Money records start at the beginning too: a bill entered already Paid, an
  // order entered already Received or a receivable entered already Collected
  // skips the approval, receiving and collection steps that record who did
  // it, when, and against what reference.
  invoices: 'Draft',
  'change-orders': 'Draft',
  // progress-billing needs no entry: Draft is its only pickable status
  receivables: 'Current',
  payables: 'To Approve',
  'purchase-orders': 'Draft',
};

/** Allowed status moves per module, mirroring the workflow actions in lib/module-tools. */
export const STATUS_TRANSITIONS: Record<string, Record<string, string[]>> = {
  rfis: { Open: ['Answered'], Answered: ['Closed', 'Open'], Closed: ['Open'] },
  submittals: {
    'Pending Review': ['Approved', 'Approved as Noted', 'Revise & Resubmit'],
    'Revise & Resubmit': ['Pending Review'],
    Approved: [],
    'Approved as Noted': [],
  },
  drawings: {
    'For Review': ['Issued for Construction', 'Superseded'],
    'Issued for Construction': ['For Review', 'Superseded'],
    Superseded: [],
  },
  documents: { Draft: ['Active', 'Archived'], Active: ['Archived'], Archived: ['Active'] },
  'site-vault': { Secure: ['Expired'], Expired: ['Secure'] },
  commissioning: {
    'Not Started': ['In Progress', 'Passed', 'Failed'],
    'In Progress': ['Passed', 'Failed'],
    Passed: ['In Progress'],
    Failed: ['In Progress'],
  },
  'cable-testing': { Pass: ['Fail', 'Retest'], Fail: ['Pass', 'Retest'], Retest: ['Pass', 'Fail'] },
  'quality-control': { Open: ['Passed', 'Failed'], Passed: ['Open'], Failed: ['Open'] },
  'non-conformance': { Open: ['Disposition Pending', 'Closed'], 'Disposition Pending': ['Closed', 'Open'], Closed: ['Open'] },
  'defect-liability': { Open: ['Scheduled', 'Closed'], Scheduled: ['Closed', 'Open'], Closed: ['Open'] },
  warranty: {
    Active: ['Claimed', 'Expiring', 'Expired'],
    Expiring: ['Claimed', 'Active', 'Expired'],
    Expired: ['Claimed', 'Active', 'Expiring'],
    Claimed: ['Active', 'Expiring', 'Expired'],
  },
  // Preferred is workflow-only: the button refuses lapsed paperwork, the picker must not bypass it
  vendors: { Preferred: ['Approved', 'On Hold'], Approved: ['On Hold'], 'On Hold': ['Approved'] },
  employees: { Active: ['On Leave', 'Terminated'], 'On Leave': ['Active', 'Terminated'], Terminated: ['Active'] },
  hiring: {
    Applied: ['Interview', 'Declined'],
    Interview: ['Offer', 'Declined'],
    Offer: ['Hired', 'Declined'],
    Hired: [],
    Declined: ['Applied'],
  },
  equipment: {
    'In Yard': ['On Site', 'In Repair', 'Retired'],
    'On Site': ['In Yard', 'In Repair', 'Retired'],
    'In Repair': ['In Yard', 'Retired'],
    Retired: ['In Yard'],
  },
  'equipment-rentals': { 'On Rent': ['Called Off', 'Returned'], 'Called Off': ['Returned', 'On Rent'], Returned: ['On Rent'] },
  fleet: {
    Operational: ['Service Due', 'Out of Service'],
    'Service Due': ['Operational', 'Out of Service'],
    'Out of Service': ['Operational', 'Service Due'],
  },
  maintenance: { Scheduled: ['In Progress', 'Complete'], 'In Progress': ['Complete', 'Scheduled'], Complete: ['Scheduled'] },
  // Money: the generic picker/API may only make moves that need no extra
  // evidence. Moves with a guard or a capture (approve/pay a bill, issue or
  // receive an order, collect or reopen a receivable, reopen a paid bill or
  // a closed order) happen through the workflow buttons in
  // lib/module-tools/money.ts, which record the date, reference or reason;
  // the action route applies those directly and is not limited by this map.
  // Invoice and change-order moves below mirror their detail-page buttons,
  // which move status through this same generic route: a draft invoice
  // cannot jump to Paid, a void one cannot come back, a paid one can only
  // undo to Sent, and an approved change order can only reopen through its
  // signed-approval route, never by picking Draft here.
  invoices: {
    Draft: ['Sent', 'Void'],
    Sent: ['Paid', 'Draft', 'Void'],
    Overdue: ['Paid', 'Draft', 'Void'],
    Paid: ['Sent'],
    Void: [],
  },
  'change-orders': {
    Draft: ['Sent'],
    Sent: ['Rejected', 'Draft'],
    Rejected: ['Draft'],
    Approved: [],
  },
  // A draw follows its invoice; the one generic move is the old-app recovery
  // back to Draft, and lib/crud.ts only allows it with no invoice linked.
  'progress-billing': { Draft: [], Invoiced: ['Draft'], Paid: ['Draft'] },
  receivables: { Current: [], '30 Days': [], '60 Days': [], '90+ Days': [], Collected: [] },
  payables: { 'To Approve': [], Approved: ['To Approve'], Paid: [] },
  'purchase-orders': {
    Draft: [],
    Issued: [],
    'Partially Received': [],
    Received: ['Closed'],
    Closed: [],
  },
  // Worked out from budget against actual; closing/reopening goes through
  // set_job_closed on the job page, never the generic route.
  'job-costing': { 'On Track': [], 'At Risk': [], 'Over Budget': [], Closed: [] },
};

/** True when the module's status moves are guarded at all. */
export const statusGuarded = (slug: string) => slug in STATUS_TRANSITIONS;

/** Whether a record may move from one status to another. Staying put always may. */
export function statusMoveAllowed(slug: string, from: string, to: string): boolean {
  if (from === to) return true;
  const moves = STATUS_TRANSITIONS[slug];
  if (!moves) return true;
  return (moves[from] ?? []).includes(to);
}

/** The statuses the edit form may offer: where it is, plus where it may go. Null when unguarded. */
export function statusChoices(slug: string, current: string): string[] | null {
  const moves = STATUS_TRANSITIONS[slug];
  if (!moves) return null;
  return [current, ...(moves[current] ?? [])];
}

/** Plain-English refusal for a blocked move, pointing at the workflow buttons. */
export function statusMoveRefusal(recordLabel: string, from: string, to: string): string {
  return `This ${recordLabel.toLowerCase()} cannot go straight from ${from} to ${to}. Use the workflow buttons on the record so who did it and what happened are recorded.`;
}

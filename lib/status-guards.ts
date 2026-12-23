// Status guards for project-controls, resources and money modules: a record starts at
// the beginning of its workflow, and afterwards only moves along the steps its
// workflow buttons offer. The generic status picker used to let anyone jump
// straight to Answered / Passed / Hired / Closed with no name, answer or
// evidence recorded. No database change: the API checks the move against the
// record as it stands, and the form only offers moves that will be accepted.

/** Modules whose new records must start at their first workflow status. */
export const CREATE_START_STATUS: Record<string, string> = {
  // People/field/safety: a record made already closed/passed/done would skip
  // the workflow step that records who closed, passed or finished it.
  // Clients, projects, employees, crew bookings and tools are deliberately
  // absent: entering an existing active client/job, a booking already on
  // site, or a tool already out/in repair is legitimate stocking-up.
  'field-logs': 'Logged',
  'punch-list': 'Open',
  inspections: 'Scheduled',
  tasks: 'To Do',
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
  // People/field/safety, mirroring the workflow actions in module-tools
  // (people.ts / field.ts / resources.ts employees). Signed records
  // (tailgate, safety inspections, LOTO) and timecards are absent on
  // purpose: their status is derived from signatures / the decide flow
  // and the database refuses hand-set system statuses already.
  crm: {
    Lead: ['Active Client', 'Inactive'],
    'Active Client': ['Inactive'],
    Inactive: ['Active Client'],
  },
  projects: {
    Planning: ['Active', 'On Hold'],
    Active: ['On Hold', 'Complete'],
    'On Hold': ['Active', 'Complete'],
    Complete: ['Active'],
  },
  'crew-schedule': {
    Scheduled: ['On Site', 'Complete', 'Cancelled'],
    'On Site': ['Complete', 'Cancelled'],
    Complete: ['Scheduled'],
    Cancelled: ['Scheduled'],
  },
  tasks: {
    'To Do': ['In Progress', 'Done'],
    'In Progress': ['Done', 'To Do'],
    Done: ['To Do'],
  },
  'punch-list': {
    Open: ['In Progress', 'Ready for Review'],
    'In Progress': ['Ready for Review'],
    'Ready for Review': ['Closed', 'In Progress'],
    Closed: ['In Progress'],
  },
  inspections: {
    Scheduled: ['Passed', 'Failed'],
    'Re-inspect': ['Passed', 'Failed', 'Scheduled'],
    Failed: ['Scheduled', 'Re-inspect'],
    Passed: [],
  },
  'tool-crib': {
    Available: ['Checked Out', 'Out for Calibration', 'Lost', 'Retired'],
    'Checked Out': ['Available', 'In Repair', 'Lost'],
    'Out for Calibration': ['Available', 'In Repair', 'Lost'],
    'In Repair': ['Available', 'Retired'],
    Lost: ['Available', 'Retired'],
    Retired: [],
  },
  'field-logs': {
    Logged: ['Actioned', 'Closed'],
    Actioned: ['Closed', 'Logged'],
    Closed: ['Logged'],
  },
  'daily-logs': {
    Draft: ['Submitted'],
    Submitted: ['Reviewed', 'Draft'],
    Reviewed: ['Draft'],
  },
  'safety-logs': {
    Open: ['Under Investigation', 'Resolved'],
    'Under Investigation': ['Resolved'],
    Resolved: ['Open'],
  },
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
  // Supplier quotes and bid opportunities (lane C): a quote cannot be awarded
  // before it is quoted, and a bid cannot be won before it is submitted.
  // Creating one already Quoted/Won stays allowed for records brought in from
  // elsewhere; the evidence check below still asks for the amount/value.
  rfq: {
    Draft: ['Sent', 'Closed'],
    Sent: ['Quoted', 'Closed', 'Draft'],
    Quoted: ['Awarded', 'Closed', 'Sent'],
    Awarded: [],
    Closed: ['Draft'],
  },
  rfp: {
    Reviewing: ['Bidding', 'No Bid'],
    Bidding: ['Submitted', 'No Bid', 'Reviewing'],
    Submitted: ['Won', 'Lost'],
    Won: [],
    Lost: ['Reviewing'],
    'No Bid': ['Reviewing'],
  },
};

const said = (v: unknown) => typeof v === 'string' && v.trim() !== '';
const dated = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * A field/safety status must carry its evidence, checked on the record as it
 * will stand (stored row merged with the edit), so clearing the name off a
 * checked-out tool or submitting an empty log is refused the same as jumping
 * straight to Closed/Passed/Resolved in the picker. The workflow buttons
 * already ask for this evidence and log it in notes; this is the backstop for
 * the edit form and the API. Returns the field to highlight, or null.
 */
export function fieldEvidenceProblem(slug: string, row: Record<string, unknown>): { field: string; message: string } | null {
  const status = String(row.status ?? '');
  switch (slug) {
    case 'daily-logs':
      if (status === 'Submitted' || status === 'Reviewed') {
        if (!dated(row.log_date)) return { field: 'log_date', message: 'Add the date before this log is submitted or reviewed.' };
        if (!said(row.work_done)) return { field: 'work_done', message: 'Say what work was completed before this log is submitted or reviewed.' };
      }
      return null;
    case 'field-logs':
      if (status === 'Actioned' && !said(row.notes)) return { field: 'notes', message: 'Say what action was taken before marking this actioned.' };
      return null;
    case 'safety-logs':
      if (status === 'Resolved') {
        if (!dated(row.incident_date)) return { field: 'incident_date', message: 'Add the incident date before resolving this — reporting deadlines run from it.' };
        if (!said(row.notes)) return { field: 'notes', message: 'Record the root cause and corrective action in the notes before resolving this.' };
      }
      return null;
    case 'inspections':
      if (['Passed', 'Failed', 'Re-inspect'].includes(status) && !dated(row.inspection_date)) {
        return { field: 'inspection_date', message: 'Add the inspection date before recording a result.' };
      }
      if (status === 'Failed' && !said(row.notes)) return { field: 'notes', message: 'Record the defects to correct in the notes before marking this failed.' };
      return null;
    case 'punch-list':
      if (status === 'Closed' && !said(row.notes)) return { field: 'notes', message: 'Say who checked and accepted this in the notes before closing it.' };
      return null;
    case 'tool-crib':
      if (status === 'Checked Out') {
        if (!said(row.assigned_to)) return { field: 'assigned_to', message: 'Who has the tool? A checked-out tool needs a name on it.' };
        if (!dated(row.due_back)) return { field: 'due_back', message: 'Add a due-back date, or nothing will flag this tool late.' };
      }
      if (status === 'Out for Calibration') {
        if (!said(row.assigned_to)) return { field: 'assigned_to', message: 'Name the calibration lab this tool went to.' };
        if (!dated(row.due_back)) return { field: 'due_back', message: 'Add the date it is expected back from calibration.' };
      }
      if ((status === 'Lost' || status === 'Retired') && !said(row.notes)) {
        return { field: 'notes', message: status === 'Lost' ? 'Say where it was last seen in the notes before marking it lost.' : 'Say why it is being retired in the notes.' };
      }
      return null;
    default:
      return null;
  }
}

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

/**
 * Evidence a status needs on the record itself, checked against the whole
 * record (stored row merged with the edit), so a generic edit or a workflow
 * step cannot land on Passed / Closed / Awarded / Won with nothing recorded
 * to show for it. Returns the field to highlight and plain-English wording,
 * or null when the record carries what its status claims. Project-controls
 * and field/safety modules are listed; other modules return null.
 */
export function recordEvidenceError(
  slug: string,
  row: Record<string, unknown>,
  // Callers that know the company pass its today; the default allows a day for
  // time zones, so an evening create in Saskatchewan is not refused for an
  // expiry that is still today there.
  today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
): { field: string; message: string } | null {
  const field = fieldEvidenceProblem(slug, row);
  if (field) return field;
  const status = typeof row.status === 'string' ? row.status : '';
  const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
  const noNotes = blank(row.notes);
  switch (slug) {
    case 'rfis':
      if ((status === 'Answered' || status === 'Closed') && noNotes)
        return { field: 'notes', message: 'Record the answer in the notes before marking this RFI answered or closed, so the crew can read what was decided.' };
      break;
    case 'submittals':
      if (['Approved', 'Approved as Noted', 'Revise & Resubmit'].includes(status) && noNotes)
        return { field: 'notes', message: 'Record who reviewed it and what they said in the notes before marking this submittal reviewed.' };
      break;
    case 'commissioning':
      if ((status === 'Passed' || status === 'Failed') && noNotes)
        return { field: 'notes', message: 'Record who tested it and the readings or what failed in the notes before marking this check passed or failed.' };
      break;
    case 'cable-testing':
      if ((status === 'Pass' || status === 'Fail') && blank(row.reading))
        return { field: 'reading', message: 'Enter the reading before marking this test pass or fail, so the result can be checked later.' };
      break;
    case 'quality-control':
      if ((status === 'Passed' || status === 'Failed') && blank(row.checked_by))
        return { field: 'checked_by', message: 'Name who checked it before marking this QC check passed or failed.' };
      break;
    case 'non-conformance':
      if (status === 'Closed' && blank(row.disposition))
        return { field: 'disposition', message: 'Set the disposition (rework, repair, use as is or reject) before closing this non-conformance.' };
      if (status === 'Closed' && noNotes)
        return { field: 'notes', message: 'Record who verified the fix in the notes before closing this non-conformance.' };
      break;
    case 'defect-liability':
      if (status === 'Closed' && noNotes)
        return { field: 'notes', message: 'Record the cause and repair in the notes before closing this deficiency.' };
      break;
    case 'rfq':
      if ((status === 'Quoted' || status === 'Awarded') && blank(row.quoted_amount))
        return { field: 'quoted_amount', message: 'Enter the quoted amount, so quotes can be compared.' };
      if (['Sent', 'Quoted', 'Awarded'].includes(status) && blank(row.vendor))
        return { field: 'vendor', message: 'Name the supplier this RFQ went to.' };
      break;
    case 'rfp':
      if ((status === 'Submitted' || status === 'Won') && blank(row.estimated_value))
        return { field: 'estimated_value', message: 'Enter the bid price before marking this opportunity submitted or won, so the win rate means something.' };
      break;
    case 'warranty':
    case 'site-vault': {
      // A status that contradicts its own expiry date misleads lists and alerts.
      // Checked on the merged record, so changing only the date (or only the
      // status) cannot slip past the way a partial edit used to.
      const expiry = typeof row.expiry_date === 'string' ? row.expiry_date : '';
      if (expiry && expiry < today && ['Active', 'Expiring', 'Secure'].includes(status))
        return { field: 'expiry_date', message: `That date has passed, so this cannot still be ${status}. Renew it or mark it expired.` };
      if (expiry && expiry >= today && status === 'Expired')
        return { field: 'expiry_date', message: 'That date is still ahead, so this is not expired yet.' };
      break;
    }
  }
  return null;
}

/** Modules whose whole-record evidence is checked on create, edit and workflow steps. */
export const EVIDENCE_GUARDED = new Set([
  'rfis', 'submittals', 'commissioning', 'cable-testing', 'quality-control',
  'non-conformance', 'defect-liability', 'rfq', 'rfp', 'warranty', 'site-vault',
  'daily-logs', 'field-logs', 'safety-logs', 'inspections', 'punch-list', 'tool-crib',
]);

// Status guards for project-controls and resources modules: a record starts at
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
  vendors: { Preferred: ['Approved', 'On Hold'], Approved: ['Preferred', 'On Hold'], 'On Hold': ['Approved'] },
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

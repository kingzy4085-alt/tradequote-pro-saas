// Status guards for project-controls and resources modules: a record starts at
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
  // Field/safety: a punch item, inspection or field note is worked through its
  // steps, not created already closed/passed with nobody named. Daily logs and
  // safety logs already start at Draft/Open (lib/validation.ts); tool crib is
  // the exception, because existing inventory is imported as it stands.
  'punch-list': 'Open',
  inspections: 'Scheduled',
  'field-logs': 'Logged',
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
  // Field/safety workflows, mirroring the steps in lib/module-tools/field.ts.
  // Tailgate, safety inspections and LOTO are absent on purpose: their status
  // is worked out from signatures (lib/records.ts), never picked. Timecards
  // are absent too: decide_timecards and the guard trigger own those moves.
  'daily-logs': { Draft: ['Submitted'], Submitted: ['Reviewed', 'Draft'], Reviewed: ['Draft'] },
  'field-logs': { Logged: ['Actioned', 'Closed'], Actioned: ['Closed', 'Logged'], Closed: ['Logged'] },
  'safety-logs': { Open: ['Under Investigation', 'Resolved'], 'Under Investigation': ['Resolved'], Resolved: ['Open'] },
  inspections: {
    Scheduled: ['Passed', 'Failed'],
    Failed: ['Scheduled', 'Re-inspect'],
    'Re-inspect': ['Passed', 'Failed', 'Scheduled'],
    Passed: ['Scheduled'],
  },
  'punch-list': {
    Open: ['In Progress', 'Ready for Review'],
    'In Progress': ['Ready for Review', 'Open'],
    'Ready for Review': ['Closed', 'In Progress'],
    Closed: ['In Progress'],
  },
  'tool-crib': {
    Available: ['Checked Out', 'Out for Calibration', 'In Repair', 'Lost', 'Retired'],
    'Checked Out': ['Available', 'In Repair', 'Lost'],
    'Out for Calibration': ['Available', 'In Repair', 'Lost'],
    'In Repair': ['Available', 'Retired'],
    Lost: ['Available', 'Retired'],
    Retired: ['Available'],
  },
};

/** Field/safety modules whose status must carry its evidence (below). */
export const FIELD_EVIDENCE_SLUGS = ['daily-logs', 'field-logs', 'safety-logs', 'inspections', 'punch-list', 'tool-crib'] as const;

/** Columns the evidence check reads, so an update can be checked merged with the stored record. */
export const EVIDENCE_COLUMNS: Record<string, string[]> = {
  'daily-logs': ['status', 'notes', 'log_date', 'work_done'],
  'field-logs': ['status', 'notes'],
  'safety-logs': ['status', 'notes', 'incident_date'],
  inspections: ['status', 'notes', 'inspection_date'],
  'punch-list': ['status', 'notes'],
  'tool-crib': ['status', 'notes', 'assigned_to', 'due_back'],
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

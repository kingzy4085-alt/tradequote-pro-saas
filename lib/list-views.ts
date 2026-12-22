// Named views of a module list, so the Command Center can link to "the overdue RFIs" rather than
// to all of them. `?view=overdue` matches the same rows the list highlights: both read the date
// rules in lib/alerts.ts, and it's worked out from the record's own date, so it's right even if
// last night's automation run was missed. `?view=attention` is the project-controls triage view:
// the records in each register that are stuck, failed, expiring or missing the evidence their
// status needs, worked out from the record itself the same way. Safe to import from the browser.
import { AUTOMATION_RULES } from './alerts';
import { addDays } from './calendar';

const quoted = (values: readonly string[]) => values.map((v) => `"${v}"`).join(',');

function overdueRules(slug: string) {
  return AUTOMATION_RULES.filter((rule) => rule.module === slug && rule.overdueWord && rule.dateColumn);
}

const HOLDBACK_STATUSES = ['Sent', 'Overdue', 'Paid'];

/**
 * The attention filter per controls register, as a PostgREST `or` string built from today.
 * Every column named here is one the register already has; no view invents a field.
 * Ages read created_at (or updated_at where the last move is what matters), so a record
 * shows up here even if last night's automation run was missed.
 */
function attentionFilter(slug: string, today: string): string | null {
  const ago = (days: number) => addDays(today, -days);
  const ahead = (days: number) => addDays(today, days);
  const inStatuses = (statuses: string[]) => `status.in.(${quoted(statuses)})`;
  switch (slug) {
    case 'rfis':
      // Open and past the answer date, or open with no date to be overdue against.
      return `and(status.eq.Open,or(due_date.lt.${today},due_date.is.null))`;
    case 'submittals':
      return `or(status.eq."Revise & Resubmit",and(status.eq."Pending Review",created_at.lt.${ago(14)}))`;
    case 'drawings':
      return `or(and(status.eq."For Review",created_at.lt.${ago(14)}),and(status.eq."Issued for Construction",or(revision.is.null,revision.eq."",drawing_number.is.null)))`;
    case 'documents':
      return `or(and(status.eq.Draft,created_at.lt.${ago(30)}),and(status.eq.Active,or(version.is.null,version.eq."")))`;
    case 'site-vault':
      return `or(status.eq.Expired,and(status.eq.Secure,expiry_date.lte.${ahead(30)}),and(status.eq.Secure,expiry_date.is.null))`;
    case 'commissioning':
      return `or(status.eq.Failed,and(status.eq."In Progress",created_at.lt.${ago(14)}),and(status.eq."Not Started",created_at.lt.${ago(30)}))`;
    case 'cable-testing':
      return inStatuses(['Fail', 'Retest']);
    case 'quality-control':
      return `or(status.eq.Failed,and(status.eq.Open,created_at.lt.${ago(14)}))`;
    case 'non-conformance':
      return `and(${inStatuses(['Open', 'Disposition Pending'])},or(disposition.is.null,created_at.lt.${ago(30)}))`;
    case 'defect-liability':
      return `and(status.neq.Closed,or(severity.eq.Critical,and(status.eq.Open,created_at.lt.${ago(14)})))`;
    case 'warranty':
      return `or(status.eq.Claimed,and(${inStatuses(['Active', 'Expiring'])},or(expiry_date.is.null,expiry_date.lte.${ahead(60)})))`;
    case 'rfq':
      // Sent and past the quote deadline, or quoted a fortnight ago with no decision.
      return `or(and(status.eq.Sent,deadline.lt.${today}),and(status.eq.Quoted,updated_at.lt.${ago(14)}))`;
    case 'rfp':
      return `or(and(${inStatuses(['Reviewing', 'Bidding'])},closing_date.lte.${ahead(7)}),and(status.eq.Submitted,updated_at.lt.${ago(30)}))`;
    default:
      return null;
  }
}

/** The registers that have an attention view. */
export const ATTENTION_SLUGS = [
  'rfis',
  'submittals',
  'drawings',
  'documents',
  'site-vault',
  'commissioning',
  'cable-testing',
  'quality-control',
  'non-conformance',
  'defect-liability',
  'warranty',
  'rfq',
  'rfp',
] as const;

/** The words on the list's filter chip, or null if this module has no such view. */
export function listViewLabel(slug: string, view: string | null | undefined): string | null {
  if (view === 'overdue') {
    const word = overdueRules(slug)[0]?.overdueWord;
    return word ? `${word} only` : null;
  }
  if (view === 'holdback' && slug === 'invoices') return 'With holdback';
  if (view === 'attention' && (ATTENTION_SLUGS as readonly string[]).includes(slug)) return 'Needs attention';
  return null;
}

/** A PostgREST `or` filter for the view, or null. `today` is the company's date, from the server. */
export function listViewFilter(slug: string, view: string | null | undefined, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  if (view === 'overdue') {
    const parts = overdueRules(slug).map((rule) => {
      const late = `${rule.dateColumn}.lt.${today}`;
      return rule.statuses ? `and(${late},status.in.(${quoted(rule.statuses)}))` : late;
    });
    return parts.length ? parts.join(',') : null;
  }
  if (view === 'holdback' && slug === 'invoices') return `and(holdback_amount.gt.0,status.in.(${quoted(HOLDBACK_STATUSES)}))`;
  if (view === 'attention') return attentionFilter(slug, today);
  return null;
}

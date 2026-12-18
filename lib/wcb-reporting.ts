// When and how an employer reports a work injury to each province's or territory's compensation board.
// Checked against each board's own pages on 2026-12-17 (see `source`). Boards change their rules and forms:
// the board's page is the authority, and the app links to it rather than copying the form.

export interface WcbReporting {
  /** Province or territory code. */
  province: string;
  board: string;
  /** The employer's report, as the board names it. */
  form: string;
  /** The employer's deadline, in the board's own terms. */
  deadline: string;
  /** Working days for the deadline, used to flag late reports. Calendar days are counted as given. */
  days: number;
  businessDays: boolean;
  /** Something about this board that differs from the usual pattern. */
  note?: string;
  source: string;
}

export const WCB_CHECKED = '2026-12-17';

export const WCB_REPORTING: Record<string, WcbReporting> = {
  BC: { province: 'BC', board: 'WorkSafeBC', form: "Form 7, Employer's Report of Injury or Occupational Disease", deadline: 'within 3 days of the injury, even if you disagree with the claim', days: 3, businessDays: false, source: 'https://www.worksafebc.com/en/health-safety/create-manage/incident-investigations/reporting-incidents-worksafebc' },
  AB: { province: 'AB', board: 'WCB-Alberta', form: 'Employer Report of Injury or Occupational Disease', deadline: 'within 72 hours of becoming aware of the injury', days: 3, businessDays: false, note: 'Report when the worker needs treatment beyond first aid, misses time or is on modified work.', source: 'https://www.wcb.ab.ca/assets/pdfs/employers/c040_instn.pdf' },
  SK: { province: 'SK', board: 'WCB Saskatchewan', form: "Employer's Initial Report of Injury (E1)", deadline: 'within 5 days of learning of the injury', days: 5, businessDays: false, source: 'https://www.wcbsask.com/how-report-work-injury' },
  MB: { province: 'MB', board: 'WCB of Manitoba', form: 'Employer Incident Report', deadline: 'within 5 business days of learning of an injury that needs medical treatment or causes time loss', days: 5, businessDays: true, source: 'https://www.wcb.mb.ca/employers/report-an-injury/' },
  ON: { province: 'ON', board: 'WSIB', form: "Form 7, Employer's Report of Injury/Illness", deadline: 'within 3 business days of learning of the injury or illness; give the worker a copy', days: 3, businessDays: true, source: 'https://www.wsib.ca/en/businesses/claims/report-injury-or-illness' },
  QC: { province: 'QC', board: 'CNESST', form: "Avis de l'employeur et demande de remboursement (ADR)", deadline: "for an absence beyond the day of the accident: complete the ADR covering the worker's first 14 days off and give the worker a copy", days: 0, businessDays: false, note: 'The ADR follows the absence, not a fixed count of days from the injury: see CNESST for the timing in your case.', source: 'https://www.cnesst.gouv.qc.ca/fr/demarches-formulaires/employeurs/demarche-lemployeur-lors-dun-accident-travail' },
  NB: { province: 'NB', board: 'WorkSafeNB', form: 'Report of Accident or Occupational Disease', deadline: 'within 3 working days of learning of the accident', days: 3, businessDays: true, source: 'https://www.worksafenb.ca/policy-and-legal/policy/view-our-policies/accident-reporting-and-application-for-benefits' },
  NS: { province: 'NS', board: 'WCB Nova Scotia', form: "Employer's report of injury", deadline: 'within 5 business days of becoming aware of the injury', days: 5, businessDays: true, source: 'https://www.wcb.ns.ca/media/wcb-reference-guide' },
  PE: { province: 'PE', board: 'WCB PEI', form: "Form 7, Employer's Report", deadline: 'within 3 days of being notified, even if the worker misses no time', days: 3, businessDays: false, source: 'https://www.wcb.pe.ca/employers/ReportingAnInjury' },
  NL: { province: 'NL', board: 'WorkplaceNL', form: "Form 7, Employer's Report of Injury", deadline: 'within 3 days of learning of the injury', days: 3, businessDays: false, source: 'https://workplacenl.ca/employers/report-a-workplace-injury/' },
  YT: { province: 'YT', board: 'Yukon WSCB', form: "Employer's Report of Injury/Illness", deadline: 'within 3 days of learning of the injury', days: 3, businessDays: false, source: 'https://www.wcb.yk.ca/web-0021/web-0037' },
  NT: { province: 'NT', board: 'WSCC', form: "Employer's Report of Injury", deadline: 'within 3 business days', days: 3, businessDays: true, note: 'Serious injuries and dangerous occurrences also need a call to the incident reporting line as soon as possible.', source: 'https://wscc.nt.ca/content/injury-reporting-process-employers' },
  NU: { province: 'NU', board: 'WSCC', form: "Employer's Report of Injury", deadline: 'within 3 business days', days: 3, businessDays: true, note: 'Serious injuries and dangerous occurrences also need a call to the incident reporting line as soon as possible.', source: 'https://wscc.nt.ca/content/injury-reporting-process-employers' },
};

/** The guide for a province, falling back to Ontario's for an unknown code. */
export function wcbReporting(province: string): WcbReporting {
  return WCB_REPORTING[province?.toUpperCase()] ?? WCB_REPORTING.ON;
}

/** The last day to report, from the day the employer learned of the injury (YYYY-MM-DD). Null when the board sets no fixed count. */
export function reportDueBy(learned: string, rule: Pick<WcbReporting, 'days' | 'businessDays'>): string | null {
  if (!rule.days || !/^\d{4}-\d{2}-\d{2}$/.test(learned)) return null;
  const d = new Date(`${learned}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  let left = rule.days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (rule.businessDays && (day === 0 || day === 6)) continue;
    left--;
  }
  return d.toISOString().slice(0, 10);
}

/** The duty every province shares, separate from the compensation board report. */
export const SERIOUS_INJURY_NOTE =
  "A serious injury or a death must also be reported right away to the province's occupational health and safety regulator. That is a separate duty from the board report, and the scene may need to be left as it is.";

import { z } from 'zod';
import { pickableStatuses, type FieldDef, type ModuleDef } from './modules';
import { CREATE_START_STATUS, recordEvidenceError } from './status-guards';

const TEXT_MAX = 300;
const LONG_TEXT_MAX = 10_000;

const camelToSnake = (key: string) => key.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());

/** Maps aliases and camelCase keys onto the module's column names. Unknown keys are left for zod to drop. */
export function normalizeKeys(module: ModuleDef, input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(input)) {
    const key = module.aliases?.[rawKey] ?? camelToSnake(rawKey);
    // An explicit column wins over an alias that maps onto it
    if (key in out && rawKey !== key) continue;
    out[key] = value;
  }
  return out;
}

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** True for a real YYYY-MM-DD date. Date.parse alone would accept 2026-02-31. */
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function fieldSchema(def: FieldDef, mode: 'create' | 'update'): z.ZodTypeAny {
  let base: z.ZodTypeAny;
  switch (def.type) {
    case 'textarea':
      base = z.string().trim().max(LONG_TEXT_MAX);
      break;
    case 'email':
      base = z.string().trim().email().max(TEXT_MAX);
      break;
    case 'tel':
      base = z.string().trim().max(40);
      break;
    case 'number':
      base = z.coerce.number().finite().min(def.min ?? -1e9).max(def.max ?? 1e9);
      break;
    case 'money':
      base = z.coerce.number().finite().min(def.min ?? -1e11).max(def.max ?? 1e11).transform((n) => Math.round(n * 100) / 100);
      break;
    case 'project':
    case 'client':
    case 'uuid':
      // That it belongs to the caller's company is enforced by a database trigger
      base = z.string().uuid('Pick one from the list');
      break;
    case 'date':
      base = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine(isCalendarDate, 'That date does not exist');
      break;
    case 'datetime':
      base = z.string().datetime({ offset: true });
      break;
    case 'select':
      base = z.enum(def.options as [string, ...string[]]);
      break;
    case 'boolean':
      base = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
      break;
    default:
      base = z.string().trim().max(TEXT_MAX);
  }
  // Required fields must be present on create and can never be cleared to null
  if (def.required) {
    const schema = z.preprocess(emptyToNull, base);
    return mode === 'create' ? schema : schema.optional();
  }
  return z.preprocess(emptyToNull, base.nullable()).optional();
}

/** Builds the strict input schema for a module. `create` requires a title; `update` makes every field optional. */
export function recordSchema(module: ModuleDef, mode: 'create' | 'update') {
  const shape: Record<string, z.ZodTypeAny> = {
    title: mode === 'create' ? z.string().trim().min(1, `${module.titleLabel} is required`).max(TEXT_MAX) : z.string().trim().min(1, `${module.titleLabel} is required`).max(TEXT_MAX).optional(),
    status: z.enum(pickableStatuses(module) as [string, ...string[]]).optional(),
    notes: z.preprocess(emptyToNull, z.string().trim().max(LONG_TEXT_MAX).nullable()).optional(),
  };
  // Computed fields stay out of the shape, so whatever the client sends for them is dropped
  for (const def of module.fields) if (!def.computed) shape[def.key] = fieldSchema(def, mode);
  // .strip() (the default) drops id, company_id, created_by and anything else not in the shape
  return z.object(shape).strip();
}

/** The validator's own wording never reaches a contractor. A message written for a field above is kept as it is. */
function plainMessage(module: ModuleDef, issue: z.core.$ZodIssue): string {
  if (!/expected|received|too small|too big|invalid/i.test(issue.message)) return issue.message;
  const key = String(issue.path[0] ?? '');
  const label = key === 'title' ? module.titleLabel : key === 'status' ? 'Status' : key === 'notes' ? 'Notes' : module.fields.find((f) => f.key === key)?.label ?? 'This field';
  if (/received (null|undefined)/.test(issue.message)) return `${label} is required`;
  switch (issue.code) {
    case 'invalid_type':
      return /expected number/.test(issue.message) ? `${label} must be a number` : `${label} is not valid`;
    case 'too_small':
      return issue.origin === 'string' ? `${label} is required` : `${label} must be at least ${String(issue.minimum)}`;
    case 'too_big':
      return issue.origin === 'string' ? `${label} is too long` : `${label} cannot be more than ${String(issue.maximum)}`;
    case 'invalid_value':
      return 'Pick one from the list';
    default:
      return `Enter a valid ${label.toLowerCase()}`;
  }
}

export type ParseResult = { ok: true; data: Record<string, unknown> } | { ok: false; errors: Record<string, string> };

export function parseRecord(module: ModuleDef, input: unknown, mode: 'create' | 'update'): ParseResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: { _: 'Expected a JSON object' } };
  }
  const result = recordSchema(module, mode).safeParse(normalizeKeys(module, input as Record<string, unknown>));
  if (!result.success) {
    const errors: Record<string, string> = {};
    for (const issue of result.error.issues) errors[issue.path.join('.') || '_'] = plainMessage(module, issue);
    return { ok: false, errors };
  }
  const data = Object.fromEntries(Object.entries(result.data).filter(([, v]) => v !== undefined));
  // A job or crew booking that ends before it starts breaks the calendar and every days-left figure.
  if (['crew-schedule', 'projects'].includes(module.slug) && typeof data.start_date === 'string' && typeof data.end_date === 'string' && data.end_date < data.start_date) {
    return { ok: false, errors: { end_date: 'The end date is before the start date.' } };
  }
  // A daily log cannot hold more hours than the crew could work in a day.
  if (module.slug === 'daily-logs' && typeof data.crew_count === 'number' && typeof data.hours === 'number' && data.hours > data.crew_count * 24) {
    return { ok: false, errors: { hours: 'Total crew hours cannot be more than 24 hours a person. Check the crew count and hours.' } };
  }
  // Safety records start at the first status; workflow steps move them from there.
  if (mode === 'create' && ['daily-logs', 'safety-logs'].includes(module.slug) && data.status && data.status !== pickableStatuses(module)[0]) {
    return { ok: false, errors: { status: `New ${module.label.toLowerCase()} start as ${pickableStatuses(module)[0]}.` } };
  }
  // Safety dates describe work that happened; allow one day for time zones, not future records.
  const safetyDate = { 'daily-logs': 'log_date', 'tailgate-logs': 'meeting_date', 'safety-inspections': 'record_date', 'safety-logs': 'incident_date', 'loto-permits': 'record_date', timecards: 'work_date' }[module.slug];
  if (safetyDate && typeof data[safetyDate] === 'string') {
    const limit = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    if (data[safetyDate] > limit) return { ok: false, errors: { [safetyDate]: 'That date is in the future.' } };
  }
  if (module.slug === 'daily-logs' && typeof data.crew_count === 'number' && !Number.isInteger(data.crew_count)) {
    return { ok: false, errors: { crew_count: 'Crew count must be a whole number of people.' } };
  }
  if (module.slug === 'tool-crib' && data.status === 'Checked Out' && mode === 'create' && !data.assigned_to) {
    return { ok: false, errors: { assigned_to: 'Who has the tool? A checked-out tool needs a name on it.' } };
  }
  // A tool out of the crib needs a holder and a return date on any save that
  // carries both fields (the edit form always does), and a tool back in the
  // crib must not still show a holder — that stale name is who gets chased.
  if (module.slug === 'tool-crib' && typeof data.status === 'string') {
    if (['Checked Out', 'Out for Calibration'].includes(data.status)) {
      if ('assigned_to' in data && !data.assigned_to) {
        return { ok: false, errors: { assigned_to: data.status === 'Checked Out' ? 'Who has the tool? A checked-out tool needs a name on it.' : 'Which lab has it? Name who it went to.' } };
      }
      if ('due_back' in data && !data.due_back) {
        return { ok: false, errors: { due_back: 'Enter a due-back date, or nothing will flag this tool late.' } };
      }
    }
    if (['Available', 'In Repair', 'Lost', 'Retired'].includes(data.status) && data.assigned_to) {
      return { ok: false, errors: { assigned_to: 'This tool is not checked out, so clear who it was assigned to — use Check in so the return is logged.' } };
    }
  }
  // One person, one day: regular plus overtime cannot pass 24 hours.
  if (module.slug === 'timecards') {
    const regular = typeof data.regular_hours === 'number' ? data.regular_hours : null;
    const overtime = typeof data.overtime_hours === 'number' ? data.overtime_hours : null;
    if ((regular !== null && regular > 24) || (overtime !== null && overtime > 24) || (regular !== null && overtime !== null && regular + overtime > 24)) {
      return { ok: false, errors: { regular_hours: 'Regular plus overtime cannot be more than 24 hours in a day. Check the hours.' } };
    }
  }
  // An hourly cost nobody would pay is a typed extra zero, and it would
  // poison every job-cost figure the employee touches.
  if (module.slug === 'employees' && typeof data.hourly_cost === 'number' && data.hourly_cost > 1000) {
    return { ok: false, errors: { hourly_cost: 'That hourly cost is over $1,000 an hour. Check for an extra zero.' } };
  }
  // Money dates have to run forwards, or aging and holdback release lie.
  if (module.slug === 'invoices') {
    if (typeof data.issue_date === 'string' && typeof data.due_date === 'string' && data.due_date < data.issue_date) {
      return { ok: false, errors: { due_date: 'The due date is before the issue date.' } };
    }
    if (typeof data.issue_date === 'string' && typeof data.holdback_release_date === 'string' && data.holdback_release_date < data.issue_date) {
      return { ok: false, errors: { holdback_release_date: 'Holdback cannot be released before the invoice is issued.' } };
    }
  }
  // A bill or order with no amount is not ready to approve, issue or pay; the workflow steps guard that too.
  if (['payables', 'purchase-orders', 'receivables'].includes(module.slug) && typeof data.amount === 'number' && data.amount <= 0 && data.status && !['Draft', 'To Approve', 'Current'].includes(String(data.status))) {
    return { ok: false, errors: { amount: 'Enter an amount above $0 before moving this past its first step.' } };
  }
  // The status a new record lands on when none was picked, settled before the
  // guards below so a default Pass/Active is checked like a picked one.
  if (mode === 'create' && !data.status) data.status = pickableStatuses(module)[0];
  // A supplier cannot be entered as Preferred with paperwork already lapsed:
  // the Make Preferred button refuses that, and creating one must not bypass it.
  if (mode === 'create' && module.slug === 'vendors' && data.status === 'Preferred') {
    const today = new Date().toISOString().slice(0, 10);
    if ((typeof data.insurance_expiry === 'string' && data.insurance_expiry < today) || (typeof data.wcb_clearance_expiry === 'string' && data.wcb_clearance_expiry < today)) {
      return { ok: false, errors: { status: 'Their paperwork on file has lapsed. Update it before making them preferred.' } };
    }
  }
  // Controls/resources workflows start at the beginning; the workflow buttons
  // record who answered, passed, hired or closed it from there.
  const startStatus = CREATE_START_STATUS[module.slug];
  if (mode === 'create' && startStatus && data.status && data.status !== startStatus) {
    return { ok: false, errors: { status: `New ${module.label.toLowerCase()} start as ${startStatus}. Use the workflow buttons on the record to move it from there.` } };
  }
  // A status has to carry its evidence: an answered RFI needs the answer, a
  // passed cable test its reading, a quoted RFQ its amount, and a warranty or
  // vault status cannot contradict its expiry date. On create the payload is
  // the whole record; edits and workflow steps check the stored record merged
  // with the change (lib/crud.ts, the action route), so a partial edit that
  // only moves the date or only the status cannot slip past.
  if (mode === 'create') {
    const evidence = recordEvidenceError(module.slug, data);
    if (evidence) return { ok: false, errors: { [evidence.field]: evidence.message } };
  }
  if (mode === 'create' && module.slug === 'equipment' && data.status === 'On Site' && !data.location) {
    return { ok: false, errors: { location: 'Where is it? Equipment on site needs a location, or nobody will find it.' } };
  }
  if (mode === 'create' && module.slug === 'equipment-rentals' && ['Called Off', 'Returned'].includes(String(data.status)) && !data.off_rent_date) {
    return { ok: false, errors: { off_rent_date: 'Enter the off-rent date, so the rental cost stops on the right day.' } };
  }
  // An odometer reads in whole kilometres; a fraction is a typo that poisons every service figure.
  if (module.slug === 'fleet') {
    for (const key of ['mileage', 'next_service_km'] as const) {
      if (typeof data[key] === 'number' && !Number.isInteger(data[key])) {
        return { ok: false, errors: { [key]: 'Enter whole kilometres, no decimals.' } };
      }
    }
  }
  // A rental on rent at $0 a day hides its running cost everywhere it should show.
  if (mode === 'create' && module.slug === 'equipment-rentals' && (data.status === undefined || data.status === 'On Rent') && data.daily_rate === 0) {
    return { ok: false, errors: { daily_rate: 'Enter the daily rate, above $0, so the running cost shows. Leave it blank only if the supplier has not quoted yet.' } };
  }
  if (mode === 'update' && Object.keys(data).length === 0) {
    return { ok: false, errors: { _: 'Nothing to update' } };
  }
  return { ok: true, data };
}

export const uuidSchema = z.string().uuid();
export const recordIdSchema = z.union([uuidSchema, z.string().regex(/^\d+$/, 'Invalid ID')]);

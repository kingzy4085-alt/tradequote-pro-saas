// Search across the whole app from one box. Kept apart from the route so the role gate, the
// filter text, the ranking and the links can be tested without a database.
import { detailHref } from './detail-pages';
import { getModule, type ModuleDef } from './modules';
import { hasRank, type Role } from './roles';

/**
 * Modules the search box looks in, most useful first, with the columns besides the title that are
 * matched. Every visible module is here: a record a person can open from the menu should be
 * findable from the box. Columns are names, numbers and contacts a person would type — never a
 * money, cost or account-number column, and searchTargets drops anything the registry marks
 * restricted or hidden even if it is listed here by mistake.
 */
const SEARCHED: [slug: string, columns: string[]][] = [
  ['crm', ['contact_person', 'email', 'phone', 'project_site']],
  ['estimates', ['client_name', 'client_address']],
  ['proposals', ['client_name']],
  ['projects', ['client_name', 'site']],
  ['invoices', ['invoice_number', 'client_name', 'client_address']],
  ['receivables', ['client_name']],
  ['progress-billing', ['billing_period']],
  ['change-orders', ['co_number', 'project_name', 'approved_by']],
  ['job-costing', []],
  ['payables', ['vendor']],
  ['purchase-orders', ['vendor', 'project_name']],
  ['vendors', ['contact_person', 'phone', 'email', 'trade_category']],
  ['sub-compliance', ['contact_person', 'trade_type']],
  ['employees', ['trade', 'phone', 'email']],
  ['hiring', ['position', 'phone', 'email']],
  ['tasks', ['assigned_to']],
  ['rfis', ['rfi_number', 'assignee']],
  ['submittals', ['submittal_number', 'spec_section']],
  ['drawings', ['drawing_number', 'revision']],
  ['documents', ['category', 'version']],
  ['site-vault', ['document_type', 'confidentiality']],
  ['commissioning', ['equipment_tag', 'system_type']],
  ['cable-testing', ['cable_tag', 'test_voltage', 'reading']],
  ['quality-control', ['checked_by']],
  ['non-conformance', ['raised_by', 'disposition']],
  ['defect-liability', ['facility', 'severity']],
  ['warranty', ['equipment_tag']],
  ['rfq', ['vendor']],
  ['rfp', ['owner_name']],
  ['equipment', ['asset_tag', 'serial_number', 'location']],
  ['equipment-rentals', ['supplier']],
  ['tool-crib', ['tool_number', 'assigned_to']],
  ['punch-list', ['project_name', 'assigned_trade', 'location', 'priority']],
  ['inspections', ['inspector', 'permit_number']],
  ['daily-logs', ['crew_lead', 'weather']],
  ['tailgate-logs', ['topic']],
  ['safety-inspections', ['location', 'inspection_type']],
  ['safety-logs', ['incident_type', 'severity']],
  ['loto-permits', ['equipment_isolated', 'authorized_person', 'lock_number']],
  ['crew-schedule', ['location', 'shift']],
  ['fleet', ['unit_number', 'plate']],
  ['maintenance', ['asset']],
  ['warehouse-inventory', ['sku', 'bin']],
  ['timecards', ['employee_name']],
];

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 80;
/** Hits shown per module, after ranking. */
export const SEARCH_PER_MODULE = 5;
/** Rows fetched per module to rank. The best match is often not the most recently edited. */
export const SEARCH_POOL = 25;

export interface SearchTarget {
  mod: ModuleDef;
  /** Text columns matched, title first. Only ones the registry has and a signed-in user may read. */
  columns: string[];
  /** Of those, the phone columns, which also match a number typed without its punctuation. */
  phoneColumns: string[];
}

const TEXT_TYPES = new Set(['text', 'email', 'tel', 'select']);

/**
 * What this role can search. A module the role can't read is never queried at all, and a hidden
 * module (kept for data, its list redirects elsewhere) is never offered as a destination.
 */
export function searchTargets(role: Role): SearchTarget[] {
  return SEARCHED.flatMap(([slug, extra]) => {
    const mod = getModule(slug);
    if (!mod || mod.hidden || !hasRank(role, mod.read)) return [];
    const fields = extra.flatMap((key) => {
      const f = mod.fields.find((field) => field.key === key);
      // Computed text (an invoice number the server assigns) is still readable and searchable.
      return f && TEXT_TYPES.has(f.type) && !f.restricted && !f.hidden ? [f] : [];
    });
    return [{ mod, columns: ['title', ...fields.map((f) => f.key)], phoneColumns: fields.filter((f) => f.type === 'tel').map((f) => f.key) }];
  });
}

/** The typed text, trimmed, single-spaced and capped, or null when it's too short to search. */
export function cleanQuery(raw: string | null | undefined): string | null {
  const q = (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, SEARCH_MAX_LENGTH).trim();
  return q.length >= SEARCH_MIN_LENGTH ? q : null;
}

/** The words of a query. Each one has to match somewhere, so "smith panel" finds Smith's panel job. */
export function queryTokens(q: string): string[] {
  return [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))];
}

const escapeToken = (token: string) => token.replace(/[\\%_]/g, (c) => '\\' + c).replace(/[,()"]/g, ' ');

/**
 * A PostgREST `or` filter matching every word of the query in any of the columns: words may land
 * in different columns ("smith 1042" — client in one, invoice number in another) and in any order.
 * Characters that mean something to ilike are escaped, and ones that would end the value early
 * (comma, brackets, quotes) become spaces, so nothing typed can add a condition of its own.
 * A word that is mostly digits also matches a phone column digit by digit, so 3065551234 finds
 * (306) 555-1234.
 */
export function searchFilter(columns: readonly string[], q: string, phoneColumns: readonly string[] = []): string {
  // Words as typed (ilike ignores case); duplicates dropped.
  const words = [...new Map(q.split(/\s+/).filter(Boolean).map((w) => [w.toLowerCase(), w])).values()];
  const groups = words.map((token) => {
    const pattern = escapeToken(token);
    const conditions = columns.map((c) => `${c}.ilike.%${pattern}%`);
    const digits = token.replace(/\D/g, '');
    if (digits.length >= 7 && digits.length >= token.length - 2) {
      for (const c of phoneColumns) conditions.push(`${c}.ilike.%${digits.split('').join('%')}%`);
    }
    return conditions;
  });
  if (groups.length <= 1) return (groups[0] ?? []).join(',');
  return `and(${groups.map((g) => `or(${g.join(',')})`).join(',')})`;
}

/**
 * The Postgres error for ilike on a column that isn't text. Production keeps some record numbers
 * (invoice_number, co_number) as integers, while the repo's schema has them as text.
 */
export const NOT_TEXT_COLUMN_ERROR = '42883';

const NUMBER_COLUMN = /_number$/;

/** A record number typed into search, as in "1042", "#1042", "INV 1042" or "CO-7", or null. */
export function typedNumber(q: string): number | null {
  const m = /^(?:#|no\.?|inv(?:oice)?|co)?\s*[-#]?\s*(\d{1,9})$/i.exec(q.trim());
  return m ? Number(m[1]) : null;
}

/**
 * The filter to retry with when a number column isn't text: text columns still match anywhere,
 * and number columns match the typed number exactly, or drop out when no number was typed.
 */
export function numberSafeFilter(columns: readonly string[], q: string, phoneColumns: readonly string[] = []): string {
  const n = typedNumber(q);
  const numbers = n === null ? [] : columns.filter((c) => NUMBER_COLUMN.test(c)).map((c) => `${c}.eq.${n}`);
  return [searchFilter(columns.filter((c) => !NUMBER_COLUMN.test(c)), q, phoneColumns), ...numbers].filter(Boolean).join(',');
}

export interface SearchHit {
  id: string;
  title: string;
  status: string | null;
  /** The matched extra column's value, if the title wasn't what matched. */
  detail: string | null;
  href: string;
}

export interface SearchGroup {
  slug: string;
  label: string;
  hits: SearchHit[];
  /** More records matched than are shown. */
  more?: boolean;
}

/**
 * The record's own page, or its list narrowed to that one record by id. By title would also
 * return every other record that happens to share the name.
 */
export function hitHref(slug: string, id: string, _title?: string): string {
  return detailHref(slug, id) ?? `/${slug}?${new URLSearchParams({ q: id })}`;
}

const text = (row: Record<string, unknown>, column: string) => String(row[column] ?? '').toLowerCase();

/**
 * How well a row answers the query, best first. An exact name or number beats a name that merely
 * contains the words, which beats a match buried in a secondary column. Recency only breaks ties
 * (the route orders by it), so an old exact match is never pushed out by five newer near-misses.
 */
export function scoreRow(target: SearchTarget, row: Record<string, unknown>, q: string): number {
  const phrase = q.toLowerCase();
  const tokens = queryTokens(q);
  const title = text(row, 'title');
  const extras = target.columns.slice(1).map((c) => text(row, c));
  // The strongest phrase match counts, not the sum: a title and a number both starting with
  // the query is one good match, not two.
  const titleScore = title === phrase ? 100 : title.startsWith(phrase) ? 80 : title.split(/[^a-z0-9]+/).some((word) => word.startsWith(tokens[0] ?? '')) ? 65 : title.includes(phrase) ? 60 : 0;
  const extraScore = extras.some((v) => v === phrase) ? 95 : extras.some((v) => v.startsWith(phrase)) ? 55 : extras.some((v) => v.includes(phrase)) ? 40 : 0;
  let score = Math.max(titleScore, extraScore);
  for (const token of tokens) {
    if (title.includes(token)) score += 20;
    else if (extras.some((v) => v.includes(token))) score += 8;
    else if (target.phoneColumns.some((c) => text(row, c).replace(/\D/g, '').includes(token.replace(/\D/g, '')) && token.replace(/\D/g, '').length >= 7)) score += 8;
  }
  return score;
}

/** The pool ranked best first; equal scores keep the route's most-recent-first order. */
export function rankRows<T extends Record<string, unknown>>(target: SearchTarget, rows: readonly T[], q: string): T[] {
  return rows
    .map((row, i) => ({ row, i, score: scoreRow(target, row, q) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ row }) => row);
}

export function toHit(target: SearchTarget, row: Record<string, unknown>, q: string): SearchHit {
  const title = String(row.title ?? '');
  const tokens = queryTokens(q);
  const titleMatches = tokens.every((t) => title.toLowerCase().includes(t));
  const extra = titleMatches ? undefined : target.columns.slice(1).find((c) => tokens.some((t) => text(row, c).includes(t)));
  const fallback = target.columns.slice(1).map((c) => row[c]).find((v) => v !== null && v !== undefined && v !== '');
  const detail = extra ? row[extra] : fallback;
  return {
    id: String(row.id),
    title,
    status: typeof row.status === 'string' ? row.status : null,
    detail: detail === null || detail === undefined || detail === '' ? null : String(detail),
    href: hitHref(target.mod.slug, String(row.id), title),
  };
}

export interface QuickAction {
  label: string;
  href: string;
}

// Timecards have their own entry page rather than the shared list's "new" form
const QUICK_ACTIONS: [slug: string, label: string, href?: string][] = [
  ['estimates', 'New Estimate'],
  ['crm', 'New Client'],
  ['invoices', 'New Invoice'],
  ['daily-logs', 'New Daily Log'],
  ['timecards', 'Enter Time', '/timecards'],
  ['tasks', 'New Task'],
];

/** The "new" shortcuts this person can actually use: their role may write there, and the company can still edit. */
export function quickActions(role: Role, canWrite: boolean): QuickAction[] {
  if (!canWrite) return [];
  return QUICK_ACTIONS.flatMap(([slug, label, href]) => {
    const mod = getModule(slug);
    return mod && hasRank(role, mod.write) ? [{ label, href: href ?? `/${slug}?new=1` }] : [];
  });
}

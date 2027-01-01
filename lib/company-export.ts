// "Download all company data": one JSON file with every row the company owns, read as the
// signed-in owner so row security decides what is in it. tests/company-export.test.ts checks these
// lists against the database: a company table an owner can read that is missing here fails it.
import type { SupabaseClient } from '@supabase/supabase-js';
import { recordColumns } from '@/lib/crud';
import { MODULES } from '@/lib/modules';
import { followUpsNotReady } from '@/lib/proposal-follow-ups';
import { provinceTimeZone } from '@/lib/provinces';

export const EXPORT_FORMAT = 'ScopeIron-company-export';
export const EXPORT_VERSION = 2;
/** Rows per request. Supabase returns at most 1000 by default; reading goes on until the count is reached, whatever the server's limit. */
export const EXPORT_PAGE_SIZE = 1000;

export interface ExportSource {
  table: string;
  /** What to select: `*`, or the columns a signed-in user may read when some are closed to everyone. */
  columns: string;
  /** A stable order, so pages neither skip nor repeat rows. */
  order: string[];
}

// The company row. default_markup and default_labour_rate come from company_rates below (no
// signed-in user can select them directly); the Stripe ids stay out: they are billing plumbing
// a contractor leaving does not need, and whoever held the file should not have them.
export const COMPANY_EXPORT_COLUMNS =
  'id, name, province, subscription_status, trial_ends_at, current_period_end, contact, phone, email, address, default_tax, default_terms, overtime_multiplier, default_holdback_pct, created_at, tax_number, logo_path, cancel_at_period_end, canceled_at, proposal_reminders';

const FOLLOW_UPS = 'proposal_follow_ups';

/** Company tables outside the module registry that an owner can read. */
const OTHER_SOURCES: ExportSource[] = [
  { table: 'company_users', columns: '*', order: ['user_id'] },
  // Not the token: whoever held the file could accept a pending invitation with it
  { table: 'invitations', columns: 'id, company_id, email, role, invited_by, created_at, expires_at, accepted_at', order: ['id'] },
  { table: 'estimate_items', columns: '*', order: ['id'] },
  // Not token_hash either: a share link's fingerprint has no use in a records file
  { table: 'proposal_shares', columns: 'id, company_id, proposal_id, created_by, created_at, expires_at, revoked_at, first_viewed_at, decided_at, decision, signer_name, signature, decline_reason, decided_ip, decided_agent', order: ['id'] },
  // Not link_seed: no signed-in user can read it
  { table: FOLLOW_UPS, columns: 'share_id, company_id, proposal_id, recipient, reply_to, started_at, paused_at, stopped_reason, day2_claimed_at, day2_outcome, day5_claimed_at, day5_outcome', order: ['share_id'] },
  { table: 'assemblies', columns: '*', order: ['id'] },
  { table: 'assembly_lines', columns: '*', order: ['id'] },
  { table: 'invoice_payments', columns: '*', order: ['id'] },
  // The file list: names, sizes and where each is stored. The files themselves stay in storage.
  { table: 'record_attachments', columns: '*', order: ['id'] },
  { table: 'job_cost_entries', columns: '*', order: ['id'] },
  { table: 'alerts', columns: '*', order: ['id'] },
  // Snoozes and dismissals: row security returns only the owner's own
  { table: 'alert_member_state', columns: '*', order: ['alert_id', 'user_id'] },
  { table: 'automation_company_state', columns: '*', order: ['company_id'] },
  { table: 'ai_usage', columns: '*', order: ['day'] },
  { table: 'material_price_book', columns: '*', order: ['id'] },
  // What each change order looked like when it was approved or reopened
  { table: 'change_order_history', columns: '*', order: ['id'] },
];

/**
 * Company tables only the server reads (automation history, digest and trial email sends, clients who stopped
 * proposal reminders, funnel counts, where the company heard of us, number counters). No signed-in user can select
 * them, so they can't be in an export made as the owner.
 */
export const SERVER_ONLY_TABLES = ['ai_usage_refunds', 'automation_events', 'company_counters', 'company_signup_sources', 'digest_sends', 'growth_events', 'proposal_reminder_opt_outs', 'trial_emails'];

export const EXPORT_SOURCES: ExportSource[] = [...MODULES.map((m) => ({ table: m.table, columns: recordColumns(m), order: ['id'] })), ...OTHER_SOURCES];

/** Columns left out of the file, and why, so whoever reads it knows nothing was lost by accident. */
export const EXPORT_OMITTED_COLUMNS: Record<string, string[]> = {
  companies: ['stripe_customer_id', 'stripe_subscription_id'],
  invitations: ['token'],
  proposal_follow_ups: ['link_seed'],
  proposal_shares: ['token_hash'],
};

/**
 * Money columns nobody signed in can select directly, served by rank-gated functions that check
 * the caller's rank and company in the database. The export is owner-only, so it fills these in:
 * without them a contractor leaving would lose every contract value, change-order price and
 * frozen labour cost, which is exactly the data this file exists to hand back.
 */
export const RESTRICTED_MONEY_SOURCES: Record<string, string> = {
  projects: 'project_money',
  change_orders: 'change_order_money',
  timecards: 'timecard_pay',
};
/** Ids per restricted-money call, so a large company never sends one giant array. */
export const RESTRICTED_MONEY_BATCH = 500;

const NOTES = [
  'Every record your company has in Scope Iron Pro, one list per table, as the owner could read it on the day of the export, including contract values, change-order money and frozen labour costs.',
  'All money amounts are in CAD. Dates and timestamps are as stored; exported_at is UTC.',
  'Photos, attachments and the company logo are not inside this file. Records list the names of their files (record_attachments, logo_path); download the files themselves before closing the account.',
  'Left out on purpose, and listed under omitted_columns: Stripe billing ids, pending invitation tokens and the keys behind proposal links. Whoever held this file must not be able to act on them.',
  'Server-only tables with no company records to hand back are listed under omitted_tables.',
];

type Row = Record<string, unknown>;
type DbError = { code?: string; message: string };
type Page = { data: unknown[] | null; error: DbError | null; count?: number | null };

export interface CompanyExport {
  export_format: typeof EXPORT_FORMAT;
  export_version: typeof EXPORT_VERSION;
  exported_at: string;
  company_name: string;
  /** The role that made the file, never a login email: this file gets forwarded to bookkeepers. */
  exported_by: 'company owner';
  currency: 'CAD';
  notes: string[];
  omitted_columns: Record<string, string[]>;
  omitted_tables: string[];
  row_counts: Record<string, number>;
  tables: Record<string, Row[]>;
}

/** Every row of one table the caller can read, page by page. */
export async function readAllRows(supabase: SupabaseClient, source: ExportSource, pageSize = EXPORT_PAGE_SIZE): Promise<{ rows: Row[] } | { error: DbError }> {
  const rows: Row[] = [];
  let total: number | null = null;
  for (;;) {
    // The count is asked for once, with the first page
    const first = rows.length === 0;
    const select = supabase.from(source.table).select(source.columns, first ? { count: 'exact' } : undefined);
    const ordered = source.order.reduce((query, column) => query.order(column, { ascending: true }), select);
    const { data, error, count } = (await ordered.range(rows.length, rows.length + pageSize - 1)) as Page;
    if (error) return { error };
    const page = (data ?? []) as Row[];
    if (first) total = typeof count === 'number' ? count : null;
    rows.push(...page);
    // Stop once the count is reached. A server limit below pageSize only means more pages.
    // An empty page before the count is reached means rows went missing mid-read: fail the
    // whole export rather than hand over a file that is quietly short.
    if (total !== null && rows.length >= total) return { rows };
    if (!page.length) return total !== null && total > 0 ? { error: { message: `read ${rows.length} of ${total} rows` } } : { rows };
    if (total === null && page.length < pageSize) return { rows };
  }
}

/**
 * Fills the restricted money columns into rows already read, batch by batch. The database
 * function checks rank and company itself, so this can never pull another company's money or
 * money above the caller's rank. Any failure, or a row the function does not answer for,
 * fails the whole export: a partial costing history is worse than no file and a retry.
 */
export async function hydrateRestrictedMoney(
  supabase: SupabaseClient,
  table: string,
  rows: Row[]
): Promise<{ rows: Row[] } | { error: DbError }> {
  const fn = RESTRICTED_MONEY_SOURCES[table];
  if (!fn || rows.length === 0) return { rows };
  const money = new Map<string, Row>();
  for (let i = 0; i < rows.length; i += RESTRICTED_MONEY_BATCH) {
    const ids = rows.slice(i, i + RESTRICTED_MONEY_BATCH).map((r) => r.id);
    const { data, error } = await supabase.rpc(fn, { p_ids: ids });
    if (error) return { error };
    if (!Array.isArray(data)) return { error: { message: `${fn} did not return rows` } };
    for (const row of data as Row[]) if (typeof row?.id === 'string') money.set(row.id, row);
  }
  const missing = rows.filter((r) => !money.has(String(r.id)));
  if (missing.length) return { error: { message: `${fn} answered for ${rows.length - missing.length} of ${rows.length} rows` } };
  return { rows: rows.map((r) => ({ ...r, ...money.get(String(r.id)) })) };
}

/** Runs `work` over `items`, a few at a time. */
async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += size) results.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return results;
}

/**
 * Reads the whole company as the signed-in user. Fails as a whole when any table can't be read,
 * so an owner never keeps a file that is quietly missing part of their data.
 */
export async function buildCompanyExport(
  supabase: SupabaseClient,
  company: { id: string; name: string },
  options: { now?: Date; pageSize?: number } = {}
): Promise<{ data: CompanyExport } | { error: DbError; table: string }> {
  const readCompany = (columns: string) => supabase.from('companies').select(columns).eq('id', company.id).maybeSingle();
  let { data: companyRow, error: companyError } = await readCompany(COMPANY_EXPORT_COLUMNS);
  // Before the proposal follow-ups database file is applied there is no such column and no such table: nothing is missing from the file
  if (followUpsNotReady(companyError)) ({ data: companyRow, error: companyError } = await readCompany(COMPANY_EXPORT_COLUMNS.replace(', proposal_reminders', '')));
  if (companyError) return { error: companyError, table: 'companies' };

  const results = await inBatches(EXPORT_SOURCES, 6, async (source) => ({ source, result: await readAllRows(supabase, source, options.pageSize) }));
  const tables: Record<string, Row[]> = { companies: companyRow ? [companyRow as unknown as Row] : [] };
  for (const { source, result } of results) {
    if ('error' in result && source.table === FOLLOW_UPS && followUpsNotReady(result.error)) continue;
    if ('error' in result) return { error: result.error, table: source.table };
    tables[source.table] = result.rows;
  }

  // The company's own markup and labour rate, from the rank-gated function. Only merged into a
  // company row that was actually read, so asking for another company can never dress this
  // company's rates up as theirs.
  if (tables.companies.length) {
    const { data: rates, error: ratesError } = await supabase.rpc('company_rates', {});
    if (ratesError) return { error: ratesError, table: 'companies' };
    if (!rates || typeof rates !== 'object' || Array.isArray(rates)) return { error: { message: 'company_rates did not return the company rates' }, table: 'companies' };
    tables.companies = [{ ...tables.companies[0], ...(rates as Row) }];
  }
  for (const table of Object.keys(RESTRICTED_MONEY_SOURCES)) {
    const hydrated = await hydrateRestrictedMoney(supabase, table, tables[table] ?? []);
    if ('error' in hydrated) return { error: hydrated.error, table };
    tables[table] = hydrated.rows;
  }

  const companyName = (companyRow as { name?: string } | null)?.name ?? company.name;
  return {
    data: {
      export_format: EXPORT_FORMAT,
      export_version: EXPORT_VERSION,
      exported_at: (options.now ?? new Date()).toISOString(),
      company_name: companyName,
      exported_by: 'company owner',
      currency: 'CAD',
      notes: NOTES,
      omitted_columns: EXPORT_OMITTED_COLUMNS,
      omitted_tables: SERVER_ONLY_TABLES,
      row_counts: Object.fromEntries(Object.entries(tables).map(([table, rows]) => [table, rows.length])),
      tables,
    },
  };
}

/** A file name with the company and the date in it, safe on every operating system. The date is the company's own day (its province), the same day the bookkeeping files use, not the server's UTC day. */
export function exportFileName(companyName: string, now: Date = new Date(), province?: string): string {
  const day = province
    ? new Intl.DateTimeFormat('en-CA', { timeZone: provinceTimeZone(province), year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
    : now.toISOString().slice(0, 10);
  const slug = companyName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return `Scope-Iron-Pro-${slug || 'company'}-${day}.json`;
}


// The money on a job, added up from the records themselves: bills, costs typed in by hand, purchase
// orders and invoices. The database keeps the same totals on job_costing
// (public.recalc_job_cost) and these are the same sums, so a job reads right the moment a record is
// saved, even where the stored row has not caught up. Labour and change orders come from the
// database's own totals: pay and a change order's cost are not readable here, and both are kept current
// whenever a timecard or a change order is saved.
import type { SupabaseClient } from '@supabase/supabase-js';
import { cents } from './billing-math';
import { jobStatus, type EntryCategory, type JobCost } from './job-cost';

const PAGE = 1000;
// A company past this many records of one kind gets an error rather than a total with some left out
const MAX_PAGES = 50;

interface Query {
  range(from: number, to: number): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

async function every<T>(query: () => Query): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await query().range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) throw new Error(`Could not load job costs: ${error.message}`);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
  throw new Error('Could not load job costs: too many records to add up.');
}

type Num = number | string | null;
const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export interface JobRecords {
  stored: { project_id: string; budget_labour_hours: Num; co_revenue: Num; co_cost: Num; co_labour_hours: Num; actual_material: Num; committed: Num; billed_amount: Num; paid_amount: Num }[];
  entries: { project_id: string; category: string; amount: Num }[];
  orders: { id: string; project_id: string; amount: Num; status: string }[];
  /** null when this person's role cannot see bills and invoices: the stored totals are used instead. */
  bills: { project_id: string | null; purchase_order_id: string | null; amount: Num }[] | null;
  invoices: { project_id: string; amount: Num; holdback_amount: Num; status: string }[] | null;
}

const OPEN_ORDERS = ['Issued', 'Partially Received', 'Received'];

/** One job's figures with its costs and billing worked out from its records. */
export function addUpJob(job: JobCost, r: JobRecords): JobCost {
  const mine = <T extends { project_id: string | null }>(rows: readonly T[]) => rows.filter((x) => x.project_id === job.project_id);
  const sum = <T,>(rows: readonly T[], of: (row: T) => number) => cents(rows.reduce((s, x) => s + of(x), 0));
  const stored = mine(r.stored)[0];

  const entries: Partial<Record<EntryCategory, number>> = {};
  for (const e of mine(r.entries)) entries[e.category as EntryCategory] = cents((entries[e.category as EntryCategory] ?? 0) + n(e.amount));
  const typedMaterial = entries.Material ?? 0;
  const typedOther = cents(Object.values(entries).reduce((s, v) => s + v, 0) - typedMaterial);

  const orders = mine(r.orders);
  const orderIds = new Set(orders.map((o) => o.id));
  // A bill with no job of its own belongs to the job of the purchase order it is for
  const payables = r.bills
    ? sum(r.bills.filter((b) => b.project_id === job.project_id || (!b.project_id && b.purchase_order_id && orderIds.has(b.purchase_order_id))), (b) => n(b.amount))
    : Math.max(0, cents(n(stored?.actual_material) - typedMaterial));
  const committed = r.bills
    ? sum(orders.filter((o) => OPEN_ORDERS.includes(o.status)), (o) => Math.max(0, n(o.amount) - r.bills!.filter((b) => b.purchase_order_id === o.id).reduce((s, b) => s + n(b.amount), 0)))
    : n(stored?.committed);
  const invoices = r.invoices && mine(r.invoices);
  // Before tax, so billed compares with the contract. Paid is the same, less the holdback still withheld.
  const billed = invoices ? sum(invoices, (i) => n(i.amount)) : n(stored?.billed_amount);
  const paid = invoices ? sum(invoices.filter((i) => i.status === 'Paid'), (i) => n(i.amount) - n(i.holdback_amount)) : n(stored?.paid_amount);

  const coCost = n(stored?.co_cost);
  const material = cents(payables + typedMaterial);
  const actual = cents(n(job.actual_labour) + material + typedOther);
  const budget = cents(n(job.budget_labour) + n(job.budget_material) + n(job.budget_other) + coCost);
  const revenue = n(job.revised_contract);
  const margin = cents(revenue - actual);
  return {
    ...job,
    budget,
    budget_labour_hours: stored ? stored.budget_labour_hours : job.budget_labour_hours,
    co_revenue: n(stored?.co_revenue),
    co_cost: coCost,
    co_labour_hours: n(stored?.co_labour_hours),
    actual_cost: actual,
    actual_material: material,
    actual_other: typedOther,
    committed,
    billed_amount: billed,
    paid_amount: paid,
    margin,
    margin_pct: revenue > 0 ? cents((margin / revenue) * 100) : null,
    cost_used_pct: budget > 0 ? cents((actual / budget) * 100) : null,
    status: jobStatus(actual, budget, job.status),
    entries,
  };
}

/** Reads the records behind the jobs, as the signed-in user, and adds them up. */
export async function withLiveFigures(supabase: SupabaseClient, jobs: JobCost[], seesBilling: boolean, project?: string): Promise<JobCost[]> {
  if (jobs.length === 0) return jobs;
  const read = <T,>(table: string, columns: string, statuses?: string[], everyJob = false) =>
    every<T>(() => {
      let q = supabase.from(table).select(columns);
      if (statuses) q = q.in('status', statuses);
      if (project && !everyJob) q = q.eq('project_id', project);
      return q.order('id', { ascending: true });
    });
  const [stored, entries, orders, bills, invoices] = await Promise.all([
    read<JobRecords['stored'][number]>('job_costing', 'id, project_id, budget_labour_hours, co_revenue, co_cost, co_labour_hours, actual_material, committed, billed_amount, paid_amount'),
    read<JobRecords['entries'][number]>('job_cost_entries', 'id, project_id, category, amount'),
    read<JobRecords['orders'][number]>('purchase_orders', 'id, project_id, amount, status'),
    // Every job's bills: one for this job's purchase order may not name the job itself
    seesBilling ? read<NonNullable<JobRecords['bills']>[number]>('payables', 'id, project_id, purchase_order_id, amount', ['Approved', 'Paid'], true) : null,
    seesBilling ? read<NonNullable<JobRecords['invoices']>[number]>('invoices', 'id, project_id, amount, holdback_amount, status', ['Sent', 'Overdue', 'Paid']) : null,
  ]);
  return jobs.map((job) => addUpJob(job, { stored, entries, orders, bills, invoices }));
}

/**
 * Has the database redo its stored totals for a job after a cost on it changed. Saving the project
 * is what sets that off. Best effort: the cost itself is already saved, and the nightly run catches up.
 */
export async function refreshStoredTotals(supabase: SupabaseClient, project: string): Promise<void> {
  const { error } = await supabase.from('projects').update({ updated_at: new Date().toISOString() }).eq('id', project);
  if (error) console.error('Stored job cost totals were not refreshed', { code: error.code, message: error.message });
}

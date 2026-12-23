// The logic behind the Command Center, kept apart from the page so the rank gates and the date
// rules can be tested. No figure is worked out from scratch here: the database totals them in
// dashboard_figures and job_cost_rollup, and this only sorts and sums what those return.
import { ALERT_SEVERITIES, type AlertRow, type AlertSeverity } from './alerts';
import { cents } from './billing-math';
import type { JobCost } from './job-cost';

/** Which money a rank sees. dashboard_figures and job_cost_rollup hold the same lines in the database. */
export function dashboardAccess(rank: number) {
  return { crew: rank >= 2, jobMoney: rank >= 3, finance: rank >= 4 };
}

export interface DashboardFigures {
  labour: { week_start: string; regular: number; overtime: number; cards: number };
  timecards?: { total: number; fresh: number; waiting: number; old: number; oldest_work_date: string | null };
  pipeline?: { total: number; proposals: number; estimates: number };
  receivables?: { outstanding: number; overdue: number; overdue_count: number; over_30: number; over_60: number; over_90: number };
  holdback?: { total: number; invoices: number; past_release: number };
}

/** An invoice still owed that has had money in, with its payments. */
export interface PartPaidInvoice {
  due_date: string | null;
  /** The invoice total, which is what its receivable carries. Absent on older callers. */
  total?: unknown;
  invoice_payments: { amount: unknown }[] | null;
}

/**
 * dashboard_figures adds up receivables at their full amount, and one made from an invoice keeps that
 * until the invoice is paid off. This takes off what has come in so far, by how late each one is —
 * the same day boundaries the database buckets use (overdue from the day after the due date, then
 * 30/60/90 days past it). A bucket never goes below zero: payments against one invoice cannot make
 * what everyone else owes negative. When the payments cover the invoice in full it also stops
 * counting as an overdue receivable, not just as overdue money.
 */
export function lessPartPayments(figures: NonNullable<DashboardFigures['receivables']>, open: readonly PartPaidInvoice[], today: string): NonNullable<DashboardFigures['receivables']> {
  const out = { ...figures };
  for (const invoice of open) {
    const paid = cents((invoice.invoice_payments ?? []).reduce((sum, p) => sum + cents(p.amount), 0));
    if (!paid) continue;
    const due = invoice.due_date?.slice(0, 10);
    const late = due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000) : 0;
    out.outstanding -= paid;
    if (late > 0) {
      out.overdue -= paid;
      const total = cents(invoice.total);
      if (total > 0 && paid >= total) out.overdue_count = Math.max(0, out.overdue_count - 1);
    }
    if (late >= 30) out.over_30 -= paid;
    if (late >= 60) out.over_60 -= paid;
    if (late >= 90) out.over_90 -= paid;
  }
  const floor = (v: number) => Math.max(0, cents(v));
  return { ...out, outstanding: floor(out.outstanding), overdue: floor(out.overdue), over_30: floor(out.over_30), over_60: floor(out.over_60), over_90: floor(out.over_90) };
}

export const isOverdueAlert = (alert: Pick<AlertRow, 'due_on'>, today: string) => !!alert.due_on && alert.due_on < today;

const severityOrder = (severity: AlertSeverity) => ALERT_SEVERITIES.indexOf(severity);

/**
 * What is due today or already past first, most serious and oldest at the top — a critical item
 * due today is not less urgent than an overdue note for information. A critical alert with no
 * date (an incident, a failed inspection) is happening now, so it sits with them too.
 */
export function attentionOrder<T extends Pick<AlertRow, 'due_on' | 'severity' | 'id'>>(alerts: readonly T[], today: string): T[] {
  const isNow = (a: T) => (!!a.due_on && a.due_on <= today) || (a.severity === 'critical' && !a.due_on);
  return [...alerts].sort(
    (a, b) =>
      Number(isNow(b)) - Number(isNow(a)) ||
      severityOrder(a.severity) - severityOrder(b.severity) ||
      (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') ||
      a.id.localeCompare(b.id)
  );
}

/** How many alerts each module has, busiest first. */
export function alertCountsByModule(alerts: readonly Pick<AlertRow, 'module'>[]): { module: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const alert of alerts) counts.set(alert.module, (counts.get(alert.module) ?? 0) + 1);
  return [...counts].map(([module, count]) => ({ module, count })).sort((a, b) => b.count - a.count || a.module.localeCompare(b.module));
}

const CHECK_STALE_MS = 30 * 3_600_000;

/**
 * The daily run should be under a day old. Past 30 hours it was missed, and the list could be
 * behind. A timestamp that cannot be read is treated as behind too — never as freshly checked.
 * (Never checked at all is its own message, not staleness.)
 */
export function checkIsStale(lastChecked: string | null | undefined, now: Date = new Date()): boolean {
  if (!lastChecked) return false;
  const at = new Date(lastChecked).getTime();
  return !Number.isFinite(at) || now.getTime() - at > CHECK_STALE_MS;
}

export interface JobSummary {
  activeJobs: number;
  contract: number;
  billed: number;
  /** Left to bill, job by job: billing over on one job doesn't hide what's left on another. */
  remaining: number;
  overBudget: number;
  margin: number;
  marginPct: number | null;
  /** Active jobs, thinnest margin first. A job with no contract to measure against goes last. */
  byMargin: JobCost[];
}

/** A rollup figure as a finite number. One unreadable value must not turn every total into NaN. */
const amount = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export function summariseJobs(jobs: readonly JobCost[]): JobSummary {
  const active = jobs.filter((j) => j.project_status === 'Active' && j.status !== 'Closed');
  const sum = (pick: (j: JobCost) => number) => cents(active.reduce((total, j) => total + pick(j), 0));
  const contract = sum((j) => amount(j.revised_contract));
  const margin = sum((j) => amount(j.margin));
  const pct = (j: JobCost) => (j.margin_pct === null || j.margin_pct === undefined || !Number.isFinite(Number(j.margin_pct)) ? Infinity : Number(j.margin_pct));
  return {
    activeJobs: active.length,
    contract,
    billed: sum((j) => amount(j.billed_amount)),
    remaining: sum((j) => Math.max(0, amount(j.revised_contract) - amount(j.billed_amount))),
    overBudget: jobs.filter((j) => j.status === 'Over Budget').length,
    margin,
    marginPct: contract > 0 ? cents((margin / contract) * 100) : null,
    byMargin: [...active].sort((a, b) => pct(a) - pct(b) || a.project_title.localeCompare(b.project_title)),
  };
}

export const hoursLabel = (hours: number) => `${Math.round(amount(hours) * 100) / 100}`;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

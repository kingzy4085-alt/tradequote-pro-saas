// End-to-end unison at unit/integration level: the same figures must survive
// calculator -> estimate -> proposal -> project/client -> change order ->
// progress draw -> invoice/receivable -> job costing, and the same crew day
// must survive schedule -> timecard -> safety -> calendar.
//
// Deterministic and offline by construction: pure lib functions only, fixed
// dates, no database boot, no network, no sends, nothing against production.
// The database-level proof of these same sums lives in tests/billing.test.ts,
// tests/jobcost.test.ts and scripts/e2e-local.mjs (local stack only); the
// signed-in production script is docs/end-to-end-unison-test.md. Exact dollar
// figures below are the ones e2e-local proves against the real database, so
// the preview math and the stored math are pinned to each other here.
import { describe, expect, it } from 'vitest';
import { runCalculator } from '@/lib/calc/registry';
import { buildEstimateLines, salesTaxFor } from '@/lib/estimate-helpers';
import { estimateTotals, lineSellPrice } from '@/lib/estimate-math';
import {
  changeOrderBudgetCost,
  changeOrderTotals,
  drawHoldbackDecision,
  drawNet,
  invoiceTotals,
  percentAmount,
  percentLeft,
  pricePercentLines,
  receivableAge,
} from '@/lib/billing-math';
import { paymentTotals } from '@/lib/payments';
import { barPercent, jobStatus } from '@/lib/job-cost';
import {
  CALENDAR_SOURCES,
  itemsOnDay,
  newRecordFill,
  quickAdds,
  toItems,
  viewRange,
  visibleSources,
} from '@/lib/calendar';
import { groupCards, hidePay, hoursProblem, totals, weekDays, weekStart, type Timecard } from '@/lib/timecards';
import { derivedStatus, isLocked, missingFor, nextSlots, recordConfig, type RecordSignature } from '@/lib/records';

const cents = (v: number) => Math.round(v * 100) / 100;

describe('unison money chain: calculator -> estimate', () => {
  it('a calculator takeoff prices into estimate lines whose sell prices add to the subtotal', () => {
    const run = runCalculator('voltage-drop', {});
    expect(run).not.toBeNull();
    expect(run!.takeoff.length).toBeGreaterThan(0);
    // Same input, same answer: no clock, no randomness in the chain.
    expect(runCalculator('voltage-drop', {})).toEqual(run);

    const built = buildEstimateLines(run!.takeoff, 'SK', []);
    expect(built.lines.length).toBeGreaterThan(0);
    expect(built.unpriced).toBe(0);
    for (const line of built.lines) {
      expect(line.quantity).toBeGreaterThan(0);
      expect(Number(line.material_unit_cost)).toBeGreaterThan(0);
    }

    const tax = salesTaxFor('SK', 'electrical');
    expect(tax.total).toBe(11); // 5% GST + 6% PST on the contract price in SK
    const totals = estimateTotals(built.lines, 100, 15, tax.total);
    const sellSum = cents(built.lines.reduce((s, _l, i) => s + lineSellPrice(totals, i), 0));
    expect(sellSum).toBe(totals.beforeTax);
    expect(totals.total).toBe(cents(totals.beforeTax + totals.tax));
    expect(totals.labourHours).toBeGreaterThan(0);
  });

  it('an unpriced takeoff line is reported, never silently priced', () => {
    const built = buildEstimateLines(
      [{ code: 'NO-SUCH-CODE', description: 'Mystery part', quantity: 2, unit: 'ea' } as never],
      'SK',
      [],
    );
    expect(built.unpriced).toBe(1);
    expect(Number(built.lines[0]?.material_unit_cost ?? 0)).toBe(0);
  });
});

describe('unison money chain: estimate -> proposal -> project -> change order', () => {
  // The e2e-local job: MCC + cable, $100/h, 10% markup, 5% tax.
  const lines = [
    { description: 'MCC', quantity: 1, unit: 'ea', material_unit_cost: 50000, labour_hours_per_unit: 100 },
    { description: 'Cable', quantity: 100, unit: 'm', material_unit_cost: 20, labour_hours_per_unit: 0.5 },
  ];
  const estimate = estimateTotals(lines, 100, 10, 5);

  it('estimate, proposal and contract carry one figure, tax only where it belongs', () => {
    expect(estimate.material).toBe(52000);
    expect(estimate.labourHours).toBe(150);
    expect(estimate.beforeTax).toBe(73700);
    expect(estimate.total).toBe(77385);
    // Proposal shows the client the taxed total; the project contract is pre-tax.
    const proposalTotal = estimate.total;
    const contractValue = estimate.beforeTax;
    expect(proposalTotal).toBe(77385);
    expect(contractValue).toBe(73700);
    expect(cents(lines.reduce((s, _l, i) => s + lineSellPrice(estimate, i), 0))).toBe(contractValue);
  });

  it('an approved change order moves the revised contract by its price, not its cost or total', () => {
    const co = changeOrderTotals({ material_cost: 1000, labour_hours: 10, labour_rate: 100, markup_pct: 10, tax_pct: 5 });
    expect(co.price).toBe(2200);
    expect(co.total).toBe(2310);
    // Budget cost uses the company rate ($95), so margin on the extra is visible.
    expect(changeOrderBudgetCost({ material_cost: 1000, labour_hours: 10 }, 95)).toBe(1950);
    const revisedContract = cents(estimate.beforeTax + co.price);
    expect(revisedContract).toBe(75900);
  });
});

describe('unison money chain: draw -> invoice -> receivable -> payment', () => {
  const contract = 73700; // original contract; the change order bills on its own line
  const coPrice = 2200;

  it('a 25% draw plus the change order prices, taxes and holds back consistently', () => {
    expect(percentAmount(contract, 25)).toBe(18425);
    expect(percentLeft(25)).toBe(75);
    const priced = pricePercentLines(
      [
        { type: 'percent', percent: 25 },
        { type: 'change_order', amount: coPrice },
        { type: 'free', amount: 100 },
      ] as { type: string; percent?: number; amount?: number }[],
      contract,
      0,
      0,
    );
    expect(priced[0].amount).toBe(18425);
    const invoice = invoiceTotals(priced, 5, 10);
    expect(invoice.subtotal).toBe(20725);
    expect(invoice.tax).toBe(1036.25);
    expect(invoice.holdback).toBe(2072.5);
    // Draw arithmetic from the unison script: subtotal - holdback + tax = due.
    expect(invoice.total).toBe(cents(invoice.subtotal - invoice.holdback + invoice.tax));
    expect(invoice.total).toBe(19688.75);
    expect(drawNet(invoice.subtotal, 10)).toEqual({ holdback: 2072.5, net: 18652.5 });
  });

  it('percents that reach 100 never bill more than the contract', () => {
    const priced = pricePercentLines(
      [
        { type: 'percent', percent: 33.3333 },
        { type: 'percent', percent: 33.3333 },
        { type: 'percent', percent: 33.3334 },
      ] as { type: string; percent?: number; amount?: number }[],
      10000,
      0,
      0,
      0,
    );
    expect(cents(priced.reduce((s, l) => s + Number(l.amount), 0))).toBe(10000);
  });

  it('a draw only joins an invoice whose holdback % it can share', () => {
    expect(drawHoldbackDecision(0, 0, 10)).toBe('adopt');
    expect(drawHoldbackDecision(2, 10, 10)).toBe('ok');
    expect(drawHoldbackDecision(2, 10, 5)).toBe('separate-invoice');
  });

  it('a partial payment drops the receivable by exactly the payment; aging follows due date', () => {
    const invoice = { status: 'Sent', total: 19688.75 };
    expect(paymentTotals(invoice, [])).toMatchObject({ balance: 19688.75, paid: 0 });
    expect(paymentTotals(invoice, [{ amount: 9688.75 }])).toMatchObject({ balance: 10000, paid: 9688.75, room: 10000 });
    expect(paymentTotals({ status: 'Paid', total: 19688.75 }, [{ amount: 19688.75 }])).toMatchObject({ balance: 0 });
    // A draft is not owed yet, however it is priced.
    expect(paymentTotals({ status: 'Draft', total: 19688.75 }, []).balance).toBe(0);
    expect(receivableAge(null)).toBe('Current');
    expect(receivableAge(29)).toBe('Current');
    expect(receivableAge(30)).toBe('30 Days');
    expect(receivableAge(90)).toBe('90+ Days');
  });
});

describe('unison money chain: job costing sees the same job', () => {
  it('budget, billed, actuals and margin reconcile across the whole chain', () => {
    // Budget seeded from the estimate, then the approved change order's cost.
    const budgetMaterial = 52000;
    const budgetLabour = 150 * 100;
    const coCost = changeOrderBudgetCost({ material_cost: 1000, labour_hours: 10 }, 95);
    const budget = budgetMaterial + budgetLabour + coCost;
    expect(budget).toBe(68950);

    // Actuals: approved timecards only (crew chain below), approved bill only.
    const actualLabour = 660 + 640;
    const actualMaterial = 500;
    const actualCost = actualLabour + actualMaterial;
    const billed = 20725; // invoice subtotal from the draw test
    const paidPreTaxLessHoldback = cents(billed - 2072.5);
    expect(paidPreTaxLessHoldback).toBe(18652.5);

    const revisedContract = 75900;
    const margin = cents(revisedContract - budget);
    expect(margin).toBe(6950);
    expect(jobStatus(actualCost, budget, 'On Track')).toBe('On Track');
    expect(barPercent(actualCost, budget)).toBeGreaterThan(0);
    expect(barPercent(actualCost, budget)).toBeLessThan(85);
    // Status thresholds the rollup uses, including Closed never moving itself.
    expect(jobStatus(budget * 0.85, budget, 'On Track')).toBe('At Risk');
    expect(jobStatus(budget, budget, 'At Risk')).toBe('Over Budget');
    expect(jobStatus(budget * 2, budget, 'Closed')).toBe('Closed');
  });
});

describe('unison crew chain: schedule -> timecard -> safety -> calendar', () => {
  const day = '2026-12-21'; // a Monday; fixed so the test never depends on today
  const card = (over: Partial<Timecard>): Timecard => ({
    id: 'card-1',
    title: 'E2E Job',
    status: 'Approved',
    notes: null,
    project_id: 'project-1',
    employee_name: 'E2E Crew',
    employee_id: null,
    worker_user_id: null,
    work_date: day,
    regular_hours: 8,
    overtime_hours: 0,
    reject_reason: null,
    hourly_cost: 60,
    labour_cost: 660,
    approved_by_name: 'Fred Foreman',
    approved_at: '2026-12-21T17:00:00Z',
    exported_at: null,
    created_by: null,
    ...over,
  });

  it('approved hours and frozen cost are what job costing counts; rejected hours do not count', () => {
    const ellie = card({ id: 'c1', employee_name: 'Ellie Electrician', regular_hours: 8, overtime_hours: 2, labour_cost: 660 });
    const fred = card({ id: 'c2', employee_name: 'Fred Foreman', regular_hours: 8, overtime_hours: 0, hourly_cost: 80, labour_cost: 640 });
    const rejected = card({ id: 'c3', employee_name: 'Ellie Electrician', status: 'Rejected', regular_hours: 8, labour_cost: 480 });
    const t = totals([ellie, fred, rejected]);
    expect(t).toEqual({ regular: 16, overtime: 2, cost: 1300 });
    expect(groupCards([fred, ellie], 'worker').map((g) => g.label)).toEqual(['Ellie Electrician', 'Fred Foreman']);
    expect(hoursProblem(8, 2)).toBeNull();
    expect(hoursProblem(20, 5)).toMatch(/24 hours/);
    expect(hoursProblem(0, 0)).toMatch(/Enter the hours/);
    // Pay is hidden below PM rank; the hours stay visible.
    expect(hidePay(ellie)).toMatchObject({ regular_hours: 8, hourly_cost: null, labour_cost: null });
    // The card sits in its own week, Sunday to Saturday.
    expect(weekDays(weekStart(day))).toContain(day);
    expect(weekDays(weekStart(day))).toHaveLength(7);
  });

  it('LOTO sign-off order is enforced by the slot chain, and a finished permit locks', () => {
    const config = recordConfig('loto-permits')!;
    const sig = (slot: string): RecordSignature => ({ slot, name: 'E2E Crew', signed_at: '2026-12-21T15:00:00Z' }) as RecordSignature;
    expect(nextSlots(config, []).map((s) => s.key)).toEqual(['lock_on']);
    expect(missingFor(config, config.slots[0], {})).toContain('Lock #');
    const filled = {
      equipment_isolated: 'MCC-3',
      authorized_person: 'E2E Crew',
      lock_number: 'L-1',
      record_date: day,
      isolation_points: 'Breaker 12',
      energy_sources: ['Electrical'],
    };
    expect(missingFor(config, config.slots[0], filled)).toEqual([]);
    expect(derivedStatus(config, [sig('lock_on')])).toBe('Locked Out');
    expect(nextSlots(config, [sig('lock_on')]).map((s) => s.key)).toEqual(['verified']);
    const done = [sig('lock_on'), sig('verified'), sig('lock_off')];
    expect(derivedStatus(config, done)).toBe('Released');
    expect(isLocked(config, done)).toBe(true);
    expect(nextSlots(config, done)).toEqual([]);
  });

  it('a tailgate cannot complete before an attendee signs in', () => {
    const config = recordConfig('tailgate-logs')!;
    const sig = (slot: string): RecordSignature => ({ slot, name: 'E2E Crew', signed_at: '2026-12-21T15:00:00Z' }) as RecordSignature;
    expect(nextSlots(config, []).map((s) => s.key)).toEqual(['attendee']);
    expect(nextSlots(config, [sig('attendee')]).map((s) => s.key)).toEqual(['attendee', 'supervisor']);
    expect(derivedStatus(config, [sig('attendee'), sig('supervisor')])).toBe('Completed');
  });

  it('the scheduled job, timecard and safety records land on the same calendar day in every view', () => {
    const rows: Record<string, Record<string, unknown>[]> = {
      crew: [{ id: 'crew-1', title: 'E2E Crew on E2E Job', status: 'Scheduled', start_date: day, end_date: '2026-12-23' }],
      timecard: [{ id: 'c1', title: 'Ellie Electrician', status: 'Approved', work_date: day }],
      tailgate: [{ id: 'tg-1', title: 'Morning tailgate', status: 'Completed', meeting_date: day }],
      'safety-inspection': [{ id: 'si-1', title: 'Panel inspection', status: 'Signed Off', record_date: day }],
      loto: [{ id: 'loto-1', title: 'MCC-3 LOTO', status: 'Released', record_date: day }],
      invoice: [{ id: 'inv-1', title: 'Invoice 1001', status: 'Sent', due_date: day }],
    };
    const items = CALENDAR_SOURCES.flatMap((source) => toItems(source, rows[source.key] ?? []));
    const onDay = itemsOnDay(items, day).map((i) => i.source);
    expect(onDay).toEqual(expect.arrayContaining(['crew', 'timecard', 'tailgate', 'safety-inspection', 'loto', 'invoice']));
    // A multi-day crew booking covers the days between, and only those.
    expect(itemsOnDay(items, '2026-12-22').map((i) => i.source)).toEqual(['crew']);
    expect(itemsOnDay(items, '2026-12-24')).toEqual([]);
    for (const view of ['month', 'week', 'day', 'agenda'] as const) {
      const range = viewRange(view, day);
      expect(range.from <= day && day <= range.to, view).toBe(true);
    }
    // Cancelled crew bookings and void invoices stay off the calendar.
    const cancelled = toItems(CALENDAR_SOURCES.find((s) => s.key === 'crew')!, [
      { id: 'x', title: 'Off', status: 'Cancelled', start_date: day, end_date: day },
    ]);
    expect(cancelled).toEqual([]);
  });

  it('crew roles see field sources but never money sources; quick-add fills the day', () => {
    const crewKeys = visibleSources('electrician').map((s) => s.key);
    expect(crewKeys).toEqual(expect.arrayContaining(['crew', 'timecard', 'tailgate', 'loto']));
    expect(crewKeys).not.toContain('invoice');
    expect(crewKeys).not.toContain('draw-holdback');
    expect(visibleSources('owner').map((s) => s.key)).toContain('invoice');
    expect(newRecordFill('crew-schedule', day)).toEqual({ start_date: day, end_date: day });
    expect(newRecordFill('crew-schedule', 'not-a-day')).toEqual({});
    expect(quickAdds('electrician', false, day)).toEqual([]);
    expect(quickAdds('foreman', true, day).every((q) => q.href.includes(`date=${day}`))).toBe(true);
  });
});

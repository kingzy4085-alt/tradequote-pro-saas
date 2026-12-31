// The sums behind the public money calculators: holdback, markup and margin, the hourly rate, a progress
// claim and a change order. The pages and the emailed breakdown both use these, so they always agree.
import { cents } from './billing-math';

/**
 * Holdback rules read from each Act on 2026-12-17, and Manitoba's on 2026-12-30. Only provinces whose Act was read are listed; everywhere
 * else the visitor types the percentage from their own contract or Act. Do not add one from memory.
 */
export const HOLDBACK_RULES: readonly { province: string; name: string; pct: number; release: string; act: string; section: string; url: string }[] = [
  { province: 'SK', name: 'Saskatchewan', pct: 10, release: '40 clear days after the certificate of substantial performance is given, or after the contract is completed or abandoned when there is no certificate', act: 'The Builders’ Lien Act', section: 's. 34, 43 and 44', url: 'https://publications.saskatchewan.ca/api/v1/products/402/formats/445/download' },
  { province: 'AB', name: 'Alberta', pct: 10, release: '60 days after the certificate of substantial performance is issued, or after completion when there is no certificate. Concrete and oil and gas well work is 90 days', act: 'Prompt Payment and Construction Lien Act', section: 's. 18', url: 'https://kings-printer.alberta.ca/documents/Acts/P26P4.pdf' },
  { province: 'BC', name: 'British Columbia', pct: 10, release: '55 days after the certificate of completion is issued, or after the head contract is completed, abandoned or terminated when there is no certificate', act: 'Builders Lien Act', section: 's. 4 and 8', url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/97045_01' },
  { province: 'MB', name: 'Manitoba', pct: 7.5, release: 'at least 60 days after a certificate of substantial performance is given, or after the contract is completed or abandoned, whichever is first', act: 'The Builders’ Liens Act', section: 's. 24', url: 'https://web2.gov.mb.ca/laws/statutes/ccsm/b091.php?lang=en' },
  { province: 'ON', name: 'Ontario', pct: 10, release: 'once the liens that could be claimed against it have expired or been dealt with. Since January 1, 2026 the Act also requires holdback to be released every year', act: 'Construction Act', section: 's. 22 and 26', url: 'https://www.ontario.ca/laws/statute/90c30' },
];

const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const pct = (x: unknown, max = 100) => Math.min(Math.max(num(x), 0), max);

export interface HoldbackInput {
  /** Value of the work on this bill, before tax. */
  billed: number;
  holdbackPct: number;
  taxPct: number;
  /** True adds tax on the full amount now; false leaves the tax on the holdback until it is released. */
  taxHoldbackNow: boolean;
}

export function holdbackBreakdown(i: HoldbackInput) {
  const billed = cents(Math.max(num(i.billed), 0));
  const holdback = cents((billed * pct(i.holdbackPct)) / 100);
  const net = cents(billed - holdback);
  const tax = cents((billed * pct(i.taxPct)) / 100);
  const taxNow = i.taxHoldbackNow ? tax : cents((net * pct(i.taxPct)) / 100);
  // What is left of the tax, so the two payments always add up to the whole bill
  const taxLater = cents(tax - taxNow);
  return { billed, holdback, net, taxNow, dueNow: cents(net + taxNow), taxLater, dueLater: cents(holdback + taxLater), total: cents(billed + tax) };
}

/** Price, profit and margin from a cost and a markup. Margin is profit as a share of the price. */
export function markupBreakdown(cost: number, markupPct: number) {
  const c = cents(Math.max(num(cost), 0));
  const profit = cents((c * pct(markupPct, 1000)) / 100);
  const price = cents(c + profit);
  return { cost: c, profit, price, marginPct: price > 0 ? (profit / price) * 100 : 0 };
}

/** The markup that leaves a given margin: 20% margin needs 25% markup. Margin stops at 95%. */
export const markupForMargin = (marginPct: number) => {
  const m = pct(marginPct, 95);
  return (m / (100 - m)) * 100;
};

export interface HourlyInput {
  wage: number;
  /** CPP, EI, WCB, vacation and holidays as a percent of the wage. */
  burdenPct: number;
  /** Share of paid hours you can bill. */
  billablePct: number;
  overheadPct: number;
  profitPct: number;
}

export function hourlyBreakdown(i: HourlyInput) {
  const wage = cents(Math.max(num(i.wage), 0));
  const cost = cents(wage * (1 + pct(i.burdenPct, 300) / 100));
  const perBillable = cents(cost / (Math.max(pct(i.billablePct), 10) / 100));
  const withOverhead = cents(perBillable * (1 + pct(i.overheadPct, 500) / 100));
  const rate = cents(withOverhead * (1 + pct(i.profitPct, 500) / 100));
  return { wage, cost, perBillable, withOverhead, profit: cents(rate - withOverhead), rate };
}

export interface ProgressInput {
  contract: number;
  changeOrders: number;
  percentComplete: number;
  /** Billed on earlier claims, before tax and before holdback came off. */
  previouslyBilled: number;
  holdbackPct: number;
  taxPct: number;
  taxHoldbackNow: boolean;
}

/** A progress claim: the work done so far, less what was already billed, less holdback, plus tax. */
export function progressClaim(i: ProgressInput) {
  const contractNow = cents(Math.max(num(i.contract), 0) + num(i.changeOrders));
  const earned = cents((contractNow * pct(i.percentComplete)) / 100);
  const previous = cents(Math.max(num(i.previouslyBilled), 0));
  const overbilled = previous > earned;
  const claim = holdbackBreakdown({ billed: overbilled ? 0 : earned - previous, holdbackPct: i.holdbackPct, taxPct: i.taxPct, taxHoldbackNow: i.taxHoldbackNow });
  return { ...claim, contractNow, earned, previous, overbilled, leftToBill: cents(contractNow - Math.max(earned, previous)) };
}

export interface LeakInput {
  jobsPerMonth: number;
  /** Extra work per job that never gets billed, in dollars. */
  extrasPerJob: number;
  billedPerMonth: number;
  daysLate: number;
  /** Yearly rate on the money you borrow, or would, to cover the wait. */
  borrowPct: number;
}

/** What unbilled extras and slow payment cost a month, next to the plan price. The visitor's own numbers, no assumed savings. */
export function monthlyLeak(input: LeakInput, planPrice: number) {
  const v = (x: number) => (Number.isFinite(x) ? Math.max(0, x) : 0);
  const extras = cents(v(input.jobsPerMonth) * v(input.extrasPerJob));
  const waiting = cents((v(input.billedPerMonth) * v(input.daysLate)) / 365 * (v(input.borrowPct) / 100));
  return {
    extras,
    waiting,
    total: cents(extras + waiting),
    /** Extras that have to be billed to cover a month of the plan. Null when no extra is entered. */
    extrasToCover: v(input.extrasPerJob) > 0 ? Math.ceil(planPrice / v(input.extrasPerJob)) : null,
  };
}

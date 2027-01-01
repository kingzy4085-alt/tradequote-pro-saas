// What we sell: one plan, matching the single STRIPE_PRICE_ID that checkout uses. The pricing page
// and the billing page both read from here, so they can't disagree. The Stripe Price itself is
// set in the Stripe dashboard, and the figure below has to match it: this only sets what we show.

export const PLAN_NAME = 'Scope Iron Pro';

/** Monthly subscription price in CAD. Must match the active live STRIPE_PRICE_ID in Stripe. */
export const PLAN_PRICE_MONTHLY_CAD = 299;

/**
 * The founding offer, on the owner's terms: the first 25 accepted companies pay the normal
 * price, locked for their first 12 paid months, with a 30-day money-back guarantee from the
 * first payment. There is no discount, so there is no Stripe coupon, promotion code or price
 * change to set up: founding companies check out on the same STRIPE_PRICE_ID as everyone else.
 * If the list price ever rises inside a founding company's lock, honouring the lock means
 * keeping that company on the old price (an old Stripe Price or a coupon) until its 12 paid
 * months are up. The guarantee is honoured by refunding in Stripe on request. Set enabled to
 * false to close applications and take every mention of the offer off the public pages; terms
 * already accepted by a founding company still stand.
 */
export const FOUNDING_OFFER: { enabled: boolean; percentOff: number; spots: number; priceLockMonths: number; guaranteeDays: number } = {
  enabled: false,
  percentOff: 0,
  spots: 25,
  priceLockMonths: 12,
  guaranteeDays: 30,
};

export const PLAN_FEATURES = [
  'Estimates and proposals from one record, printed with your letterhead',
  'Timecards with foreman approval, by job',
  'Priced change orders with client sign-off that update the contract',
  'Invoices and progress draws with holdback, tax and receivables',
  'Job costing: budget, actual cost and margin on every job',
  'LOTO permits, tailgate meetings and safety inspections with ordered sign-offs',
  'Daily alerts for overdue invoices, expiring insurance and open safety items',
  'Sub compliance: WCB clearance and insurance tracking',
  'Your whole crew on one price, with role-based access',
  'AI Assistant for Canadian code and construction questions (fair-use daily limit)',
  'Desktop, Android and iPhone install',
] as const;

/** What "your whole crew" means. Checked against the app: there is no seat count in the code or the billing. */
export const WHOLE_CREW: readonly [who: string, what: string][] = [
  ['Office, estimators and project managers', 'Included. No per-person fee and no cap on how many you invite.'],
  ['Foremen and field crew', 'Included, on their own phones. Each person sees only what their role allows. Field workers cannot open estimates, invoices or job costing.'],
  ['Subtrades', 'Tracked as records, with insurance and WCB expiry dates. They do not need a login.'],
  ['Your clients', 'Read and sign proposals from a private link, with no account.'],
  ['One price covers', 'One company. A second company is a second subscription.'],
  ['Limits', 'A daily fair-use limit on the AI tools, and files up to 25 MB each.'],
];

/** "$299", for the page's own wording around it. */
export const planPriceLabel = () => `$${PLAN_PRICE_MONTHLY_CAD.toLocaleString('en-CA')}`;

/** Whether checkout adds sales tax. Off until the owner's own tax numbers are set: see lib/tax-numbers.mjs and next.config.js. */
export const salesTaxAdded = () => process.env.SALES_TAX_LIVE === 'true';

/** Goes right after the price. Empty until checkout really adds tax. */
export const plusTax = () => (salesTaxAdded() ? ' + tax' : '');

/** "$299 CAD a month", or "$299 CAD a month + tax" once tax is added. */
export const planPriceMonthly = () => `${planPriceLabel()} CAD a month${plusTax()}`;

/** The founding price, to the cent, if the discount leaves any. */
export function foundingPriceLabel(): string {
  const price = Math.round(PLAN_PRICE_MONTHLY_CAD * (100 - FOUNDING_OFFER.percentOff)) / 100;
  return `$${price.toLocaleString('en-CA', { minimumFractionDigits: Number.isInteger(price) ? 0 : 2, maximumFractionDigits: 2 })}`;
}


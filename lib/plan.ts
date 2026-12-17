// What we sell: one plan, matching the single STRIPE_PRICE_ID that checkout uses. The pricing page
// and the billing page both read from here, so they can't disagree. The Stripe Price itself is
// set in the Stripe dashboard, and the figure below has to match it: this only sets what we show.

export const PLAN_NAME = 'Scope Iron Pro';

/** Monthly subscription price in CAD. Must match the active live STRIPE_PRICE_ID in Stripe. */
export const PLAN_PRICE_MONTHLY_CAD = 299;

/**
 * Honoured by a Stripe coupon (40% off, duration forever, 25 redemptions) with a promotion code,
 * which checkout already accepts. The owner has to create that coupon. Set enabled to false to
 * take every mention of the offer off the pricing page.
 */
export const FOUNDING_OFFER: { enabled: boolean; percentOff: number; spots: number } = { enabled: false, percentOff: 0, spots: 25 };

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

/** The founding price, to the cent, if the discount leaves any. */
export function foundingPriceLabel(): string {
  const price = Math.round(PLAN_PRICE_MONTHLY_CAD * (100 - FOUNDING_OFFER.percentOff)) / 100;
  return `$${price.toLocaleString('en-CA', { minimumFractionDigits: Number.isInteger(price) ? 0 : 2, maximumFractionDigits: 2 })}`;
}


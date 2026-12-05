// The single ScopeIron launch plan. Checkout independently verifies the configured Stripe Price.

export const PLAN_NAME = 'ScopeIron';

export const PLAN_PRICE_MONTHLY_CAD = 299;
export const PLAN_PRICE_CONFIRMED = true;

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

export const planPriceLabel = () => `$${PLAN_PRICE_MONTHLY_CAD.toLocaleString('en-CA')} CAD / month`;

export function stripeCheckoutSettingsPresent(): boolean {
  return /^price_[A-Za-z0-9]+$/.test(process.env.STRIPE_PRICE_ID ?? '') &&
    Boolean(process.env.STRIPE_SECRET_KEY) &&
    process.env.STRIPE_AUTOMATIC_TAX === 'true' &&
    Boolean(process.env.NEXT_PUBLIC_SITE_URL);
}

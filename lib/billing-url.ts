// Kept free of the Stripe SDK so the billing page's client component can use it.

/** Only Stripe's own checkout/portal hosts may be navigated to from a billing API response. */
export function isStripeBillingUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'checkout.stripe.com' || url.hostname === 'billing.stripe.com');
  } catch {
    return false;
  }
}

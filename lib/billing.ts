import Stripe from 'stripe';
import type { AppContext, Company } from '@/lib/context';
import { env } from '@/lib/env';
import { ownTaxNumbers } from './tax-numbers.mjs';

let stripe: Stripe | undefined;

export function getStripe(): Stripe {
  if (!stripe) stripe = new Stripe(env.stripeSecretKey(), { apiVersion: '2023-10-16', typescript: true });
  return stripe;
}

/**
 * Scope Iron's own tax numbers as Stripe holds them, for a subscription to print on every invoice.
 * Throws if Stripe does not have one of them: tax is never charged on an invoice without its number.
 */
export async function ownTaxIds(stripe: Stripe): Promise<string[]> {
  const { gstHst, skPst } = ownTaxNumbers(process.env);
  const { data } = await stripe.taxIds.list({ owner: { type: 'self' }, limit: 100 });
  return [
    { type: 'ca_gst_hst', value: gstHst },
    { type: 'ca_pst_sk', value: skPst },
  ].flatMap(({ type, value }) => {
    if (!value) return [];
    const found = data.find((id) => id.type === type && id.value.replace(/[\s-]/g, '').toUpperCase() === value);
    if (!found) throw new Error(`Stripe has no ${type} tax ID matching the one set for this site`);
    return [found.id];
  });
}

export type BilledCompany = Company & { stripe_customer_id: string | null; stripe_subscription_id: string | null };

/**
 * The company with its Stripe ids, for an owner or admin. Null if they could not be read: going on
 * without them would look like no subscription, and checkout would make a second Stripe customer.
 */
export async function withBillingIds(ctx: Pick<AppContext, 'supabase' | 'company'>): Promise<BilledCompany | null> {
  if (ctx.company.stripe_customer_id !== undefined) return { stripe_subscription_id: null, ...ctx.company, stripe_customer_id: ctx.company.stripe_customer_id };
  const { data, error } = await ctx.supabase.rpc('company_billing_ids');
  if (error) {
    console.error('Could not load company billing details', error);
    return null;
  }
  return { ...ctx.company, stripe_customer_id: null, stripe_subscription_id: null, ...(data && typeof data === 'object' ? data : {}) };
}

/** What we store on the company for a Stripe subscription state. Unknown states lock editing. */
export function companyStatusFromSubscription(status: Stripe.Subscription.Status): string {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
      return 'past_due';
    case 'canceled':
    case 'unpaid':
    case 'incomplete_expired':
      return 'canceled';
    default:
      return 'incomplete';
  }
}

/**
 * A company on its free trial keeps it until a subscription is actually running. A first payment
 * that failed, stalled, expired or was cancelled unpaid must not end the trial early.
 */
export function keepsFreeTrial(company: { subscription_status?: string | null; trial_ends_at?: string | null }, sub: Pick<Stripe.Subscription, 'status'>, now = new Date()): boolean {
  if (company.subscription_status !== 'trialing' || !company.trial_ends_at || !(new Date(company.trial_ends_at) > now)) return false;
  const next = companyStatusFromSubscription(sub.status);
  return next !== 'active' && next !== 'past_due';
}

/**
 * Company columns to write for a subscription. past_due stays editable while Stripe retries the card.
 * A missing or nonsense period end becomes null, never a throw: throwing here would make Stripe
 * retry a signed event that can never succeed. Newer Stripe API versions carry the period end on
 * the subscription item instead of the subscription, so fall back to that.
 */
export function subscriptionUpdate(sub: Stripe.Subscription) {
  const itemEnd = (sub.items?.data?.[0] as { current_period_end?: number } | undefined)?.current_period_end;
  const periodEnd = [sub.current_period_end, itemEnd].find((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
  return {
    stripe_subscription_id: sub.id,
    subscription_status: companyStatusFromSubscription(sub.status),
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
  };
}

/** Stripe will never bill this subscription again. */
export function subscriptionEnded(status: Stripe.Subscription.Status): boolean {
  return status === 'canceled' || status === 'incomplete_expired';
}

/** Stripe is billing, or still trying to bill, this subscription; a second one would double-charge. */
export function subscriptionLive(status: Stripe.Subscription.Status): boolean {
  return status === 'active' || status === 'trialing' || status === 'past_due' || status === 'unpaid' || status === 'paused';
}

/** What this app already knows, before asking Stripe. A live company fixes billing in the portal, not by subscribing again. */
export function companyHasLiveSubscription(company: { subscription_status: string; stripe_subscription_id: string | null }): boolean {
  if (company.subscription_status === 'active' || company.subscription_status === 'past_due') return true;
  return !!company.stripe_subscription_id && company.subscription_status !== 'canceled' && company.subscription_status !== 'incomplete';
}

/** Stripe has no such customer: deleted there, or made under another key. Retrying can't help; a new one can. */
export function customerMissing(err: unknown): boolean {
  const { code, param } = (err ?? {}) as { code?: string; param?: string };
  return code === 'resource_missing' && param === 'customer';
}

/**
 * A subscription Stripe is not billing and will not bill again without the customer acting:
 * first payment unfinished, retries exhausted, or paused. A live subscription may replace one
 * of these as the company's current subscription; active/trialing/past_due may not be replaced,
 * because Stripe is still billing (or retrying) them and a second pointer would hide that.
 */
export function subscriptionReplaceable(status: Stripe.Subscription.Status): boolean {
  return status === 'incomplete' || status === 'unpaid' || status === 'paused';
}

/**
 * Whether an event's mode matches the configured secret key's mode. A test-mode event must never
 * change a live company (and the reverse), even if a webhook secret was pasted into the wrong
 * environment. Keys whose prefix says nothing about mode do not block: Stripe itself will
 * reject a malformed key on the first API call.
 */
export function livemodeMatchesKey(livemode: unknown, secretKey: string): boolean {
  if (typeof livemode !== 'boolean') return true;
  if (/^(sk|rk)_live_/.test(secretKey)) return livemode;
  if (/^(sk|rk)_test_/.test(secretKey)) return !livemode;
  return true;
}

/** One log-safe line for an error: no payloads, signatures or keys, however the error was built. */
export function safeErrorLabel(err: unknown): string {
  const e = (err ?? {}) as { name?: unknown; code?: unknown; message?: unknown };
  const parts = [e.name, e.code, e.message].filter((v): v is string => typeof v === 'string' && v.length > 0);
  const text = (parts.join(' ') || 'unknown error')
    .replace(/\b(?:sk|rk|whsec)_(?:live_|test_)?[A-Za-z0-9]+/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .slice(0, 200);
  return text;
}

/** The newest live subscription for a customer, other than `exceptId`. Pages: a customer with
 *  more than one page of old subscriptions must not hide the live one past the first page. */
export async function findLiveSubscription(client: Stripe, customerId: string, exceptId?: string): Promise<Stripe.Subscription | null> {
  const live: Stripe.Subscription[] = [];
  let startingAfter: string | undefined;
  for (let page = 0; page < 10; page++) {
    const { data, has_more } = await client.subscriptions.list({ customer: customerId, status: 'all', limit: 100, ...(startingAfter ? { starting_after: startingAfter } : {}) });
    live.push(...data.filter((s) => s.id !== exceptId && subscriptionLive(s.status)));
    if (!has_more || data.length === 0) break;
    startingAfter = data[data.length - 1].id;
  }
  live.sort((a, b) => b.created - a.created);
  return live[0] ?? null;
}

const STATUS_LABEL: Record<string, string> = {
  trialing: 'Free trial',
  active: 'Active',
  past_due: 'Payment past due',
  canceled: 'Cancelled',
  incomplete: 'Payment incomplete',
};

/** Human status for the billing page. An unknown stored value is never dressed up as paid/active, and never shown raw. */
export function billingStatusLabel(status: string): string {
  return STATUS_LABEL[status] ?? 'Status unknown';
}

/**
 * What the ?checkout= return flag may claim. The flag is just a URL anyone can type,
 * so it never proves payment: only the stored subscription status does.
 */
export function checkoutBanner(status: string, checkout: string | undefined): { tone: 'success' | 'info'; text: string } | null {
  if (checkout === 'success') {
    if (status === 'active') return { tone: 'success', text: 'Your subscription is active. Thanks for subscribing.' };
    if (status === 'past_due') return { tone: 'info', text: 'Checkout finished, but the payment is past due. Update your card in the billing portal.' };
    return { tone: 'info', text: 'Checkout returned, but no active subscription is confirmed yet. The status below is what we have on record; it updates within a minute of Stripe confirming payment.' };
  }
  if (checkout === 'cancelled') {
    if (status === 'active' || status === 'past_due') return { tone: 'info', text: 'Checkout was cancelled. Your existing subscription is unchanged.' };
    return { tone: 'info', text: 'Checkout was cancelled. No subscription was started from that checkout.' };
  }
  return null;
}

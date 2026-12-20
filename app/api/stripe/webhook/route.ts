import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import {
  findLiveSubscription,
  getStripe,
  keepsFreeTrial,
  livemodeMatchesKey,
  safeErrorLabel,
  subscriptionEnded,
  subscriptionLive,
  subscriptionReplaceable,
  subscriptionUpdate,
} from '@/lib/billing';
import { env } from '@/lib/env';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { uuidSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const HANDLED = new Set(['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted']);

/**
 * Hard cap on the webhook body, enforced while reading and before signature verification, so an
 * unauthenticated sender cannot make the server buffer an unbounded payload. Real Stripe events
 * are a few kilobytes; 1 MiB is generous headroom, not a tight fit.
 */
export const MAX_WEBHOOK_BODY_BYTES = 1024 * 1024;
const MAX_SIGNATURE_CHARS = 4096;
const MAX_ID_CHARS = 255;

interface CompanyBilling {
  id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  subscription_status?: string | null;
  trial_ends_at?: string | null;
  current_period_end?: string | null;
}
const COMPANY_COLUMNS = 'id, stripe_customer_id, stripe_subscription_id, subscription_status, trial_ends_at, current_period_end';

/** What an event may change. The write only lands if these are still as they were read. */
const GUARDED = ['stripe_customer_id', 'stripe_subscription_id', 'subscription_status', 'current_period_end'] as const;
const MAX_TRIES = 5;

const idOf = (value: string | { id: string } | null | undefined) => (typeof value === 'string' ? value : (value?.id ?? null));
const usableId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_CHARS;

/** Reads the body with the cap applied as bytes arrive. Null means the cap was exceeded. */
async function readBodyCapped(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_WEBHOOK_BODY_BYTES) return null;
  if (!request.body) {
    const text = await request.text();
    return new TextEncoder().encode(text).length > MAX_WEBHOOK_BODY_BYTES ? null : text;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_WEBHOOK_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** Stripe answers a missing object with resource_missing; anything else should be retried. */
async function retrieveOrNull(stripe: Stripe, id: string): Promise<Stripe.Subscription | null> {
  try {
    return await stripe.subscriptions.retrieve(id);
  } catch (err) {
    if ((err as { code?: string }).code === 'resource_missing') return null;
    throw err;
  }
}

/** Which subscription an event is about, and the company id it carries if any. Only ids are read from the event. */
function subjectOf(event: Stripe.Event): { subscriptionId: string | null; companyId: string | null } {
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.mode !== 'subscription') return { subscriptionId: null, companyId: null };
    const subscriptionId = idOf(session.subscription);
    return { subscriptionId: usableId(subscriptionId) ? subscriptionId : null, companyId: session.client_reference_id ?? session.metadata?.company_id ?? null };
  }
  const id = (event.data.object as Stripe.Subscription).id;
  // A handled subscription event with no usable id is our parsing problem or Stripe's, not the
  // sender's: throw so Stripe retries and a fix within its retry window can still apply it.
  if (!usableId(id)) throw new Error(`Stripe ${event.type} event carried no subscription id`);
  return { subscriptionId: id, companyId: null };
}

/**
 * Finds the company by Stripe customer, then by the company id set at checkout. The ids an event
 * carries must agree with each other and with the customer link: a conflict means the data is
 * corrupt or forged, and applying the event to either company could bill the wrong one, so the
 * event changes nothing.
 */
async function findCompany(admin: SupabaseClient, customerId: string, companyIds: (string | null | undefined)[]): Promise<CompanyBilling | null> {
  const claimed = [...new Set(companyIds.filter((id): id is string => !!id && uuidSchema.safeParse(id).success))];
  if (claimed.length > 1) {
    console.warn('Stripe event carried conflicting company ids; ignoring it');
    return null;
  }

  const byCustomer = await admin.from('companies').select(COMPANY_COLUMNS).eq('stripe_customer_id', customerId).maybeSingle();
  if (byCustomer.error) throw byCustomer.error;
  if (byCustomer.data) {
    const company = byCustomer.data as CompanyBilling;
    if (claimed.length === 1 && claimed[0] !== company.id) {
      console.warn('Stripe event company id disagrees with the customer link; ignoring it');
      return null;
    }
    return company;
  }

  for (const id of claimed) {
    const byId = await admin.from('companies').select(COMPANY_COLUMNS).eq('id', id).maybeSingle();
    if (byId.error) throw byId.error;
    const company = byId.data as CompanyBilling | null;
    if (!company) continue;
    // Metadata can't move a subscription onto a company that already bills through another customer
    if (company.stripe_customer_id && company.stripe_customer_id !== customerId) {
      console.warn('Stripe event company bills through another customer; ignoring it');
      return null;
    }
    return company;
  }
  return null;
}

/**
 * Decides which subscription the company should now reflect, or null to change nothing.
 * Reads Stripe's current state, so the order events arrive in doesn't matter.
 */
async function subscriptionToApply(stripe: Stripe, company: CompanyBilling, incoming: Stripe.Subscription, customerId: string): Promise<Stripe.Subscription | null> {
  const currentId = company.stripe_subscription_id;
  if (currentId && currentId !== incoming.id) {
    const current = await retrieveOrNull(stripe, currentId);
    // A subscription Stripe is not billing (unfinished, unpaid or paused) shouldn't lock out a
    // company paying on another subscription
    const replaceable = current !== null && subscriptionReplaceable(current.status) && subscriptionLive(incoming.status);
    if (current && !subscriptionEnded(current.status) && !replaceable) return null;
    // The current one is over: only a subscription still running can replace it
    if (subscriptionEnded(incoming.status)) return null;
    return incoming;
  }
  // The company's subscription ended, but it may have paid for another one (say, a duplicate)
  if (subscriptionEnded(incoming.status)) return (await findLiveSubscription(stripe, customerId, incoming.id)) ?? incoming;
  return incoming;
}

/**
 * Brings the company in line with Stripe. Events for one checkout arrive together, so two of these can
 * run at once, and the slower one may hold an older answer from Stripe. Stripe is therefore asked after
 * the company is read, and the write is dropped and tried again if the company changed in between.
 */
async function syncCompany(admin: SupabaseClient, stripe: Stripe, eventId: string, subscriptionId: string, companyId: string | null): Promise<void> {
  const first = await retrieveOrNull(stripe, subscriptionId);
  if (!first) return;
  const customerId = idOf(first.customer);
  if (!usableId(customerId)) throw new Error(`Stripe subscription for event ${eventId} carried no customer id`);

  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const company = await findCompany(admin, customerId, [first.metadata?.company_id, companyId]);
    if (!company) {
      console.warn(`Stripe event ${eventId}: no company matched; nothing changed`);
      return;
    }
    const incoming = await retrieveOrNull(stripe, subscriptionId);
    if (!incoming) return;
    const apply = await subscriptionToApply(stripe, company, incoming, customerId);
    if (!apply) {
      console.warn(`Stripe event ${eventId}: not the company's current subscription; ignored`);
      return;
    }
    if (keepsFreeTrial(company, apply)) {
      console.warn(`Stripe event ${eventId}: subscription is ${apply.status}; company keeps its free trial`);
      return;
    }
    let write = admin
      .from('companies')
      .update({ ...subscriptionUpdate(apply), stripe_customer_id: customerId })
      .eq('id', company.id);
    for (const column of GUARDED) {
      const was = company[column];
      write = was === null || was === undefined ? write.is(column, null) : write.eq(column, was);
    }
    const { data, error } = await write.select('id');
    if (error) throw error;
    if (data?.length) return;
  }
  throw new Error(`Company kept changing while event ${eventId} was applied`);
}

// Stripe → subscription state on the company. Signature-verified and safe to run more than once.
export async function POST(request: Request) {
  const signature = request.headers.get('stripe-signature');
  if (!signature || signature.length > MAX_SIGNATURE_CHARS) return NextResponse.json({ error: 'Missing signature' }, { status: 400 });

  // A 500 makes Stripe retry, which is right for our own misconfiguration. A 400 means the sender is wrong.
  let stripe: Stripe;
  let webhookSecret: string;
  let secretKey: string;
  let admin: SupabaseClient;
  try {
    stripe = getStripe();
    // Trimmed: a secret pasted with a trailing newline would otherwise fail every signature
    // check as if Stripe were forging events, with nothing pointing at the real cause.
    webhookSecret = env.stripeWebhookSecret().trim();
    secretKey = env.stripeSecretKey().trim();
    if (!webhookSecret || !secretKey) throw new Error('Stripe webhook secret is blank');
    admin = createSupabaseAdminClient();
  } catch (err) {
    console.error('Stripe webhook is not configured:', safeErrorLabel(err));
    return NextResponse.json({ error: 'Webhook is not configured' }, { status: 500 });
  }

  const body = await readBodyCapped(request);
  if (body === null) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }
  if (!usableId(event.id) || typeof event.type !== 'string' || !event.type) {
    return NextResponse.json({ error: 'Malformed event' }, { status: 400 });
  }
  // A test-mode event must never move a live company, even with a secret pasted across modes.
  if (!livemodeMatchesKey(event.livemode, secretKey)) {
    console.warn(`Stripe event ${event.id}: livemode does not match the configured key; ignoring it`);
    return NextResponse.json({ error: 'Event mode mismatch' }, { status: 400 });
  }
  if (!HANDLED.has(event.type)) return NextResponse.json({ received: true });

  // Only an event with processed_at is finished. A row without it is an attempt that
  // crashed or is still running; handling is idempotent, so running it again is safe.
  const { error: recordError } = await admin.from('stripe_events').insert({ id: event.id, type: event.type });
  if (recordError?.code === '23505') {
    const { data: seen, error: readError } = await admin.from('stripe_events').select('processed_at').eq('id', event.id).maybeSingle();
    if (readError) {
      console.error('Could not read Stripe event:', safeErrorLabel(readError));
      return NextResponse.json({ error: 'Storage error' }, { status: 500 });
    }
    if (seen?.processed_at) return NextResponse.json({ received: true, duplicate: true });
  } else if (recordError) {
    console.error('Could not record Stripe event:', safeErrorLabel(recordError));
    return NextResponse.json({ error: 'Storage error' }, { status: 500 });
  }

  try {
    const { subscriptionId, companyId } = subjectOf(event);
    if (subscriptionId) await syncCompany(admin, stripe, event.id, subscriptionId, companyId);
    const { error: doneError } = await admin.from('stripe_events').update({ processed_at: new Date().toISOString() }).eq('id', event.id);
    if (doneError) throw doneError;
    return NextResponse.json({ received: true });
  } catch (err) {
    console.error(`Stripe webhook ${event.type} failed:`, safeErrorLabel(err));
    return NextResponse.json({ error: 'Handler error' }, { status: 500 });
  }
}

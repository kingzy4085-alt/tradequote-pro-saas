import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { jsonError, requireApi } from '@/lib/api';
import { companyHasLiveSubscription, customerMissing, findLiveSubscription, getStripe, withBillingIds } from '@/lib/billing';
import type { AppContext } from '@/lib/context';
import { env } from '@/lib/env';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const IDEMPOTENCY_WINDOW_MS = 10 * 60_000;

const sendToPortal = (error: string) => NextResponse.json({ error, portal: true }, { status: 409 });

/**
 * Makes the company a Stripe customer and returns the one it ended up with. The webhook finds a company
 * by its customer, so two admins subscribing at once must not pay on two: the first one saved is kept,
 * and the other goes on with that. `gone` is a customer Stripe no longer has, to be replaced.
 */
async function claimCustomer(stripe: Stripe, ctx: AppContext, gone: string | null): Promise<string> {
  const customer = await stripe.customers.create(
    {
      name: ctx.company.name,
      email: ctx.user.email,
      address: { country: 'CA', state: ctx.company.province },
      metadata: { company_id: ctx.company.id },
    },
    { idempotencyKey: `customer:${ctx.company.id}:${ctx.user.id}${gone ? `:${gone}` : ''}` }
  );
  const admin = createSupabaseAdminClient();
  const claim = admin.from('companies').update({ stripe_customer_id: customer.id }).eq('id', ctx.company.id);
  const { data: claimed, error } = await (gone ? claim.eq('stripe_customer_id', gone) : claim.is('stripe_customer_id', null)).select('id');
  if (error) throw error;
  if (claimed?.length) return customer.id;

  const { data: company, error: readError } = await admin.from('companies').select('stripe_customer_id').eq('id', ctx.company.id).maybeSingle();
  if (readError) throw readError;
  if (!company?.stripe_customer_id) throw new Error(`Company ${ctx.company.id} has no Stripe customer after one was made`);
  return company.stripe_customer_id as string;
}

// Starts a Stripe Checkout subscription for the caller's company (owner/admin only).
export async function POST() {
  const ctx = await requireApi({ minRank: 4 });
  if (ctx instanceof Response) return ctx;
  const company = await withBillingIds(ctx);
  if (!company) return jsonError(503, 'Could not load your billing details. Try again in a moment.');
  if (companyHasLiveSubscription(company)) {
    return sendToPortal(
      company.subscription_status === 'past_due'
        ? 'Your payment is past due. Update your card in the billing portal.'
        : 'You already have a subscription. Manage it in the billing portal.'
    );
  }

  try {
    const stripe = getStripe();
    const price = env.stripePriceId();
    const site = env.siteUrl();
    const start = async (customerId: string) => {
      // Our copy can lag behind Stripe if a webhook is delayed; Stripe decides
      if (await findLiveSubscription(stripe, customerId)) return sendToPortal('You already have a subscription. Manage it in the billing portal.');
      // A double click or quick retry gets the same session rather than a second one
      const bucket = Math.floor(Date.now() / IDEMPOTENCY_WINDOW_MS);
      const session = await stripe.checkout.sessions.create(
        {
          mode: 'subscription',
          customer: customerId,
          client_reference_id: ctx.company.id,
          line_items: [{ price, quantity: 1 }],
          subscription_data: { metadata: { company_id: ctx.company.id } },
          // No tax: the business is not registered for GST or PST. Registering means changing this and the price wording.
          automatic_tax: { enabled: false },
          customer_update: { address: 'auto', name: 'auto' },
          allow_promotion_codes: true,
          success_url: `${site}/settings/billing?checkout=success`,
          cancel_url: `${site}/settings/billing?checkout=cancelled`,
        },
        { idempotencyKey: `checkout:${ctx.company.id}:${customerId}:${price}:${bucket}` }
      );
      return NextResponse.json({ url: session.url });
    };

    const customerId = company.stripe_customer_id ?? (await claimCustomer(stripe, ctx, null));
    try {
      return await start(customerId);
    } catch (err) {
      if (!customerMissing(err)) throw err;
      return await start(await claimCustomer(stripe, ctx, customerId));
    }
  } catch (err) {
    console.error('Checkout failed', err);
    return NextResponse.json({ error: 'Could not start checkout. Try again shortly.' }, { status: 502 });
  }
}

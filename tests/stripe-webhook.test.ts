// Route-level tests for the Stripe webhook and checkout, with Stripe and Supabase mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

type Sub = { id: string; customer: string; status: string; current_period_end: number; created: number; metadata?: Record<string, string> };

const mocks = vi.hoisted(() => ({
  stripe: null as unknown,
  admin: null as unknown,
  ctx: null as unknown,
}));

vi.mock('@/lib/billing', async (original) => ({
  ...(await original<typeof import('@/lib/billing')>()),
  getStripe: () => {
    if (!mocks.stripe) throw new Error('Missing environment variable STRIPE_SECRET_KEY.');
    return mocks.stripe;
  },
}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin, createSupabaseServerClient: () => mocks.admin }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), requireApi: async () => mocks.ctx }));

import { POST as checkout } from '@/app/api/billing/checkout/route';
import { POST as webhook } from '@/app/api/stripe/webhook/route';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const PERIOD = 1_900_000_000;

function fakeStripe(subs: Sub[]) {
  const store = new Map(subs.map((s) => [s.id, s]));
  return {
    store,
    webhooks: {
      constructEvent: (body: string, signature: string) => {
        if (signature !== 'good') throw new Error('bad signature');
        return JSON.parse(body);
      },
    },
    subscriptions: {
      retrieve: vi.fn(async (id: string) => {
        const sub = store.get(id);
        if (!sub) throw Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
        return sub;
      }),
      list: vi.fn(async ({ customer }: { customer: string }) => ({ data: [...store.values()].filter((s) => s.customer === customer) })),
    },
    customers: { create: vi.fn(async () => ({ id: 'cus_new' })) },
    checkout: { sessions: { create: vi.fn(async () => ({ url: 'https://checkout.example/s' })) } },
    taxIds: {
      list: vi.fn(async () => ({
        data: [
          { id: 'txi_old', type: 'ca_gst_hst', value: '999999999RT0001' },
          { id: 'txi_gst', type: 'ca_gst_hst', value: '123456789 RT0001' },
          { id: 'txi_pst', type: 'ca_pst_sk', value: '1234567' },
        ],
      })),
    },
  };
}

const sub = (id: string, status: string, extra: Partial<Sub> = {}): Sub => ({ id, customer: 'cus_1', status, current_period_end: PERIOD, created: 1, ...extra });

let eventCounter = 0;
function post(type: string, object: Record<string, unknown>, signature = 'good', id = `evt_${++eventCounter}`) {
  return webhook(
    new Request('https://app.test/api/stripe/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': signature },
      body: JSON.stringify({ id, type, livemode: false, data: { object } }),
    })
  );
}

function setup(company: Record<string, unknown>, subs: Sub[]) {
  const stripe = fakeStripe(subs);
  const admin = fakeSupabase(
    { companies: [{ id: COMPANY, stripe_customer_id: 'cus_1', stripe_subscription_id: null, subscription_status: 'trialing', ...company }], stripe_events: [] },
    { keys: { stripe_events: 'id' } }
  );
  mocks.stripe = stripe;
  mocks.admin = admin;
  return { stripe, admin, company: () => admin.tables.companies[0] };
}

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_fixture';
  process.env.STRIPE_SECRET_KEY = 'sk_test_fixture';
  process.env.STRIPE_PRICE_ID = 'price_test';
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('webhook: signature and configuration', () => {
  it('rejects a missing or bad signature with 400', async () => {
    setup({}, []);
    const noSig = await webhook(new Request('https://app.test/x', { method: 'POST', body: '{}' }));
    expect(noSig.status).toBe(400);
    const bad = await post('customer.subscription.updated', { id: 'sub_1' }, 'forged');
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe('Invalid signature');
  });

  it('reports a missing webhook secret as misconfiguration (500), not a bad signature', async () => {
    setup({}, []);
    delete process.env.STRIPE_WEBHOOK_SECRET;
    const res = await post('customer.subscription.updated', { id: 'sub_1' });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Webhook is not configured');
  });

  it('reports a missing Stripe key as misconfiguration instead of throwing', async () => {
    setup({}, []);
    mocks.stripe = null;
    const res = await post('customer.subscription.updated', { id: 'sub_1' });
    expect(res.status).toBe(500);
  });
});

describe('webhook: a free trial survives a failed first payment', () => {
  const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();

  it.each(['incomplete', 'incomplete_expired', 'canceled', 'unpaid'])('a first subscription that is %s leaves the trial company as it was', async (status) => {
    const { company } = setup({ trial_ends_at: future }, [sub('sub_try', status)]);
    expect((await post('customer.subscription.created', sub('sub_try', status))).status).toBe(200);
    expect(company()).toMatchObject({ subscription_status: 'trialing', stripe_subscription_id: null });
  });

  it('the same subscription activates the company once the payment goes through', async () => {
    const { company, stripe } = setup({ trial_ends_at: future }, [sub('sub_try', 'incomplete')]);
    await post('customer.subscription.created', sub('sub_try', 'incomplete'));
    stripe.store.set('sub_try', sub('sub_try', 'active'));
    await post('customer.subscription.updated', sub('sub_try', 'active'));
    expect(company()).toMatchObject({ subscription_status: 'active', stripe_subscription_id: 'sub_try' });
  });

  it('once the trial is over, an unpaid attempt is recorded as before', async () => {
    const { company } = setup({ trial_ends_at: past }, [sub('sub_try', 'incomplete')]);
    await post('customer.subscription.created', sub('sub_try', 'incomplete'));
    expect(company()).toMatchObject({ subscription_status: 'incomplete', stripe_subscription_id: 'sub_try' });
  });
});

describe('webhook: reordered events', () => {
  it('a late "created" with status incomplete cannot lock a paying customer', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_1', subscription_status: 'active' }, [sub('sub_1', 'active')]);
    const res = await post('customer.subscription.created', sub('sub_1', 'incomplete'));
    expect(res.status).toBe(200);
    expect(company().subscription_status).toBe('active');
  });

  it('a late "updated" cannot reactivate a cancelled company', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_1', subscription_status: 'canceled' }, [sub('sub_1', 'canceled')]);
    await post('customer.subscription.updated', sub('sub_1', 'active'));
    expect(company().subscription_status).toBe('canceled');
  });

  it('checkout completed sets the subscription from Stripe', async () => {
    const { company } = setup({}, [sub('sub_1', 'active')]);
    await post('checkout.session.completed', { mode: 'subscription', subscription: 'sub_1', client_reference_id: COMPANY });
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_1', subscription_status: 'active' });
    expect(company().current_period_end).toBe(new Date(PERIOD * 1000).toISOString());
  });

  it('ignores a one-off payment checkout', async () => {
    const { company, stripe } = setup({}, []);
    expect((await post('checkout.session.completed', { mode: 'payment' })).status).toBe(200);
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(company().subscription_status).toBe('trialing');
  });
});

describe('webhook: events handled at the same moment', () => {
  const past = new Date(Date.now() - 86_400_000).toISOString();

  // A paid checkout sends "created" (incomplete) and "updated" (active) together. The slow one must not undo the other.
  it.each([1, 2])('an old answer from Stripe (read %i) cannot lock out a company that just paid', async (slowRead) => {
    const { company, stripe } = setup({ trial_ends_at: past }, [sub('sub_1', 'incomplete')]);
    let reads = 0;
    const real = stripe.subscriptions.retrieve.getMockImplementation()!;
    stripe.subscriptions.retrieve.mockImplementation(async (id: string) => {
      reads += 1;
      if (reads !== slowRead) return real(id);
      const old = { ...(await real(id)) };
      stripe.store.set('sub_1', sub('sub_1', 'active'));
      expect((await post('customer.subscription.updated', sub('sub_1', 'active'))).status).toBe(200);
      return old;
    });
    expect((await post('customer.subscription.created', sub('sub_1', 'incomplete'))).status).toBe(200);
    expect(company()).toMatchObject({ subscription_status: 'active', stripe_subscription_id: 'sub_1' });
  });

  it('asks Stripe to retry if the company keeps changing underneath it', async () => {
    const { admin, company, stripe } = setup({ trial_ends_at: past }, [sub('sub_1', 'active')]);
    let n = 0;
    const real = stripe.subscriptions.retrieve.getMockImplementation()!;
    stripe.subscriptions.retrieve.mockImplementation(async (id: string) => {
      company().current_period_end = `change ${++n}`;
      return real(id);
    });
    expect((await post('customer.subscription.updated', sub('sub_1', 'active'))).status).toBe(500);
    expect(admin.tables.stripe_events[0].processed_at).toBeUndefined();
  });
});

describe('webhook: two subscriptions', () => {
  it('deleting an old subscription does not cancel a company on a newer live one', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_new', subscription_status: 'active' }, [sub('sub_old', 'canceled'), sub('sub_new', 'active')]);
    await post('customer.subscription.deleted', sub('sub_old', 'canceled'));
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_new', subscription_status: 'active' });
  });

  it('events for another live subscription are ignored while the current one is live', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_1', subscription_status: 'active' }, [sub('sub_1', 'active'), sub('sub_2', 'past_due')]);
    await post('customer.subscription.updated', sub('sub_2', 'past_due'));
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_1', subscription_status: 'active' });
  });

  it('a paid subscription replaces an unfinished first attempt straight away', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_try', subscription_status: 'incomplete' }, [sub('sub_try', 'incomplete'), sub('sub_paid', 'active')]);
    await post('customer.subscription.created', sub('sub_paid', 'active'));
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_paid', subscription_status: 'active' });
  });

  it('an unfinished attempt stays put against another unfinished one', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_try', subscription_status: 'incomplete' }, [sub('sub_try', 'incomplete'), sub('sub_try2', 'incomplete')]);
    await post('customer.subscription.created', sub('sub_try2', 'incomplete'));
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_try', subscription_status: 'incomplete' });
  });

  it('a new subscription takes over once the current one has ended', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_old', subscription_status: 'canceled' }, [sub('sub_old', 'canceled'), sub('sub_new', 'active')]);
    await post('customer.subscription.created', sub('sub_new', 'active'));
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_new', subscription_status: 'active' });
  });

  it('a new one still takes over when the old one is gone from Stripe', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_gone', subscription_status: 'active' }, [sub('sub_new', 'active')]);
    await post('customer.subscription.updated', sub('sub_new', 'active'));
    expect(company().stripe_subscription_id).toBe('sub_new');
  });

  it('when the current one ends and another is live, the company moves to the live one', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_1', subscription_status: 'active' }, [sub('sub_1', 'canceled'), sub('sub_2', 'active')]);
    await post('customer.subscription.deleted', sub('sub_1', 'canceled'));
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_2', subscription_status: 'active' });
  });

  it('an ended subscription never replaces another ended one', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_1', subscription_status: 'canceled' }, [sub('sub_1', 'canceled'), sub('sub_0', 'canceled')]);
    await post('customer.subscription.deleted', sub('sub_0', 'canceled'));
    expect(company().stripe_subscription_id).toBe('sub_1');
  });
});

describe('webhook: finding the company', () => {
  it('falls back to metadata.company_id and links the customer', async () => {
    const { company } = setup({ stripe_customer_id: null }, [sub('sub_1', 'active', { metadata: { company_id: COMPANY } })]);
    await post('customer.subscription.updated', sub('sub_1', 'active'));
    expect(company()).toMatchObject({ stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', subscription_status: 'active' });
  });

  it('metadata cannot move a subscription onto a company billing through another customer', async () => {
    const { company } = setup({ stripe_customer_id: 'cus_other' }, [sub('sub_1', 'active', { metadata: { company_id: COMPANY } })]);
    expect((await post('customer.subscription.updated', sub('sub_1', 'active'))).status).toBe(200);
    expect(company()).toMatchObject({ stripe_customer_id: 'cus_other', stripe_subscription_id: null, subscription_status: 'trialing' });
  });

  it('an unknown customer is acknowledged without changing anything', async () => {
    const { admin, company } = setup({ stripe_customer_id: 'cus_other' }, [sub('sub_1', 'active')]);
    const res = await post('customer.subscription.updated', sub('sub_1', 'active'));
    expect(res.status).toBe(200);
    expect(company().stripe_subscription_id).toBeNull();
    expect(admin.tables.stripe_events[0].processed_at).toBeTruthy();
  });
});

describe('webhook: idempotency', () => {
  it('a finished event is reported as a duplicate and not run again', async () => {
    const { stripe } = setup({}, [sub('sub_1', 'active')]);
    await post('customer.subscription.updated', sub('sub_1', 'active'), 'good', 'evt_same');
    stripe.subscriptions.retrieve.mockClear();
    const res = await post('customer.subscription.updated', sub('sub_1', 'active'), 'good', 'evt_same');
    expect(await res.json()).toEqual({ received: true, duplicate: true });
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it('a recorded event without processed_at runs again when Stripe retries', async () => {
    const { admin, company } = setup({}, [sub('sub_1', 'active')]);
    admin.tables.stripe_events.push({ id: 'evt_crashed', type: 'customer.subscription.updated', processed_at: null });
    const res = await post('customer.subscription.updated', sub('sub_1', 'active'), 'good', 'evt_crashed');
    expect(await res.json()).toEqual({ received: true });
    expect(company().subscription_status).toBe('active');
    expect(admin.tables.stripe_events[0].processed_at).toBeTruthy();
  });

  it('a failure returns 500 and leaves the event retryable', async () => {
    const { stripe, admin, company } = setup({}, [sub('sub_1', 'active')]);
    stripe.subscriptions.retrieve.mockRejectedValueOnce(new Error('Stripe is down'));
    const first = await post('customer.subscription.updated', sub('sub_1', 'active'), 'good', 'evt_retry');
    expect(first.status).toBe(500);
    expect(admin.tables.stripe_events[0].processed_at).toBeUndefined();
    const second = await post('customer.subscription.updated', sub('sub_1', 'active'), 'good', 'evt_retry');
    expect(second.status).toBe(200);
    expect(company().subscription_status).toBe('active');
  });

  it('unhandled event types are acknowledged and not recorded', async () => {
    const { admin } = setup({}, []);
    expect((await post('invoice.paid', {})).status).toBe(200);
    expect(admin.tables.stripe_events).toEqual([]);
  });
});

describe('checkout', () => {
  function company(extra: Record<string, unknown> = {}) {
    return { id: COMPANY, name: 'Alpha', province: 'SK', subscription_status: 'trialing', trial_ends_at: '2030-01-01', current_period_end: null, stripe_customer_id: 'cus_1', stripe_subscription_id: null, ...extra };
  }
  const asOwner = (extra?: Record<string, unknown>) => {
    mocks.ctx = { user: { id: 'u1', email: 'owner@alpha.ca' }, role: 'owner', company: company(extra), canWrite: true };
  };

  it.each([
    ['active', { subscription_status: 'active', stripe_subscription_id: 'sub_1' }],
    ['past_due', { subscription_status: 'past_due', stripe_subscription_id: 'sub_1' }],
    ['a live subscription with any other status', { subscription_status: 'trialing', stripe_subscription_id: 'sub_1' }],
  ])('sends %s to the portal without creating a session', async (_name, extra) => {
    const { stripe } = setup({}, []);
    asOwner(extra);
    const res = await checkout();
    expect(res.status).toBe(409);
    expect((await res.json()).portal).toBe(true);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    expect(stripe.subscriptions.list).not.toHaveBeenCalled();
  });

  it.each(['active', 'past_due', 'unpaid', 'trialing'])('Stripe showing a %s subscription we have not heard about blocks a second one', async (status) => {
    const { stripe } = setup({}, [sub('sub_1', status)]);
    asOwner();
    const res = await checkout();
    expect(res.status).toBe(409);
    expect((await res.json()).portal).toBe(true);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('a cancelled company can subscribe again, with an idempotency key', async () => {
    const { stripe } = setup({}, [sub('sub_old', 'canceled')]);
    asOwner({ subscription_status: 'canceled', stripe_subscription_id: 'sub_old' });
    const res = await checkout();
    expect(await res.json()).toEqual({ url: 'https://checkout.example/s' });
    const [params, opts] = stripe.checkout.sessions.create.mock.calls[0] as unknown as [{ client_reference_id: string }, { idempotencyKey: string }];
    expect(params.client_reference_id).toBe(COMPANY);
    expect(opts.idempotencyKey).toMatch(new RegExp(`^checkout:${COMPANY}:cus_1:price_test:\\d+$`));
  });

  it('a double click uses the same idempotency key', async () => {
    const { stripe } = setup({}, []);
    asOwner();
    await checkout();
    await checkout();
    const keys = stripe.checkout.sessions.create.mock.calls.map((c) => (c as unknown as [unknown, { idempotencyKey: string }])[1].idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
  });

  it('creates the Stripe customer once, with its own idempotency key', async () => {
    const { stripe, admin } = setup({ stripe_customer_id: null }, []);
    asOwner({ stripe_customer_id: null });
    expect((await checkout()).status).toBe(200);
    expect((stripe.customers.create.mock.calls[0] as unknown as [unknown, { idempotencyKey: string }])[1].idempotencyKey).toBe(`customer:${COMPANY}:u1`);
    expect(admin.tables.companies[0].stripe_customer_id).toBe('cus_new');
  });

  it('two admins subscribing at once end up on one customer, the one the webhook will look for', async () => {
    const { stripe, admin } = setup({ stripe_customer_id: null }, []);
    asOwner({ stripe_customer_id: null });
    stripe.customers.create.mockImplementationOnce(async () => {
      admin.tables.companies[0].stripe_customer_id = 'cus_first';
      return { id: 'cus_second' };
    });
    expect((await checkout()).status).toBe(200);
    expect(admin.tables.companies[0].stripe_customer_id).toBe('cus_first');
    expect((stripe.checkout.sessions.create.mock.calls[0] as unknown as [{ customer: string }])[0].customer).toBe('cus_first');
  });

  const noCustomer = () => Object.assign(new Error('No such customer'), { code: 'resource_missing', param: 'customer' });

  it.each(['list', 'create'])('a customer deleted in Stripe (found out on %s) is replaced instead of blocking checkout for good', async (where) => {
    const { stripe, admin } = setup({ stripe_customer_id: 'cus_1' }, []);
    asOwner();
    if (where === 'list') stripe.subscriptions.list.mockRejectedValueOnce(noCustomer());
    else stripe.checkout.sessions.create.mockRejectedValueOnce(noCustomer());
    const res = await checkout();
    expect(await res.json()).toEqual({ url: 'https://checkout.example/s' });
    expect(admin.tables.companies[0].stripe_customer_id).toBe('cus_new');
    const calls = stripe.checkout.sessions.create.mock.calls as unknown as [{ customer: string }, { idempotencyKey: string }][];
    expect(calls.at(-1)![0].customer).toBe('cus_new');
    expect(new Set(calls.map((c) => c[1].idempotencyKey)).size).toBe(calls.length);
  });

  it('a price missing in Stripe does not replace the customer', async () => {
    const { stripe, admin } = setup({}, []);
    asOwner();
    stripe.checkout.sessions.create.mockRejectedValueOnce(Object.assign(new Error('No such price'), { code: 'resource_missing', param: 'line_items[0][price]' }));
    expect((await checkout()).status).toBe(502);
    expect(admin.tables.companies[0].stripe_customer_id).toBe('cus_1');
  });

  it('refuses to start if Stripe cannot confirm there is no live subscription', async () => {
    const { stripe } = setup({}, []);
    asOwner();
    stripe.subscriptions.list.mockRejectedValueOnce(new Error('Stripe is down'));
    expect((await checkout()).status).toBe(502);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  describe('sales tax', () => {
    const GST = '123456789RT0001';
    const PST = '1234567';
    const start = async (env: Record<string, string>) => {
      for (const [name, value] of Object.entries({ SALES_TAX_LIVE: '', GST_HST_NUMBER: '', SK_PST_NUMBER: '', ...env })) vi.stubEnv(name, value);
      const { stripe } = setup({}, []);
      asOwner();
      return { stripe, res: await checkout(), sent: () => stripe.checkout.sessions.create.mock.calls[0] as unknown as [Record<string, unknown>, { idempotencyKey: string }] };
    };
    afterEach(() => vi.unstubAllEnvs());

    it('no numbers: no tax, no address step, and Stripe is not asked about tax numbers', async () => {
      const { stripe, res, sent } = await start({});
      expect(res.status).toBe(200);
      const [params] = sent();
      expect(params.automatic_tax).toEqual({ enabled: false });
      expect(params).not.toHaveProperty('billing_address_collection');
      expect(params.subscription_data).toEqual({ metadata: { company_id: COMPANY } });
      expect(stripe.taxIds.list).not.toHaveBeenCalled();
    });

    it('a number set after the site was built changes nothing until the next deploy', async () => {
      const { sent } = await start({ GST_HST_NUMBER: GST });
      expect(sent()[0].automatic_tax).toEqual({ enabled: false });
    });

    it('both numbers: tax from the address typed at checkout, and both numbers on every invoice', async () => {
      const { res, sent } = await start({ SALES_TAX_LIVE: 'true', GST_HST_NUMBER: GST, SK_PST_NUMBER: PST });
      expect(res.status).toBe(200);
      const [params, opts] = sent();
      expect(params).toMatchObject({
        automatic_tax: { enabled: true },
        billing_address_collection: 'required',
        customer_update: { address: 'auto', name: 'auto' },
        subscription_data: { metadata: { company_id: COMPANY }, invoice_settings: { account_tax_ids: ['txi_gst', 'txi_pst'] } },
      });
      // A session started without tax minutes before the switch must not be handed back with tax on
      expect(opts.idempotencyKey).toMatch(/:\d+:txi_gst,txi_pst$/);
    });

    it('only the GST/HST number so far: only that one is printed', async () => {
      const { sent } = await start({ SALES_TAX_LIVE: 'true', GST_HST_NUMBER: GST });
      expect(sent()[0].subscription_data).toMatchObject({ invoice_settings: { account_tax_ids: ['txi_gst'] } });
    });

    it('a number Stripe does not have stops checkout instead of charging tax without it', async () => {
      const { stripe, res } = await start({ SALES_TAX_LIVE: 'true', GST_HST_NUMBER: GST, SK_PST_NUMBER: '7654321' });
      expect(res.status).toBe(502);
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    });
  });
});

describe('webhook: body cap, mode and malformed events', () => {
  it('rejects an oversized declared body with 413 before any processing', async () => {
    const { admin, stripe } = setup({}, [sub('sub_1', 'active')]);
    const res = await webhook(
      new Request('https://app.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 'good', 'content-length': String(2 * 1024 * 1024) },
        body: '{}',
      })
    );
    expect(res.status).toBe(413);
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(admin.tables.stripe_events).toEqual([]);
  });

  it('rejects an oversized streamed body even when content-length lies', async () => {
    const { admin } = setup({}, []);
    const chunk = new Uint8Array(600 * 1024).fill(97);
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(chunk);
        controller.enqueue(chunk);
        controller.close();
      },
    });
    const res = await webhook(
      new Request('https://app.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 'good', 'content-length': '10' },
        body: stream,
        // Node's fetch requires this for a streamed body
        duplex: 'half',
      } as RequestInit)
    );
    expect(res.status).toBe(413);
    expect(admin.tables.stripe_events).toEqual([]);
  });

  it('accepts a large-but-under-cap unknown event', async () => {
    setup({}, []);
    const padding = 'x'.repeat(500 * 1024);
    const res = await webhook(
      new Request('https://app.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 'good' },
        body: JSON.stringify({ id: 'evt_big', type: 'invoice.paid', livemode: false, data: { object: { padding } } }),
      })
    );
    expect(res.status).toBe(200);
  });

  it('rejects an absurdly long signature header without processing', async () => {
    const { admin } = setup({}, []);
    const res = await post('customer.subscription.updated', { id: 'sub_1' }, 'g'.repeat(5000));
    expect(res.status).toBe(400);
    expect(admin.tables.stripe_events).toEqual([]);
  });

  it('a live-mode event cannot move a company when the key is a test key', async () => {
    const { company, admin } = setup({}, [sub('sub_1', 'active')]);
    const res = await webhook(
      new Request('https://app.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 'good' },
        body: JSON.stringify({ id: 'evt_live', type: 'customer.subscription.updated', livemode: true, data: { object: { id: 'sub_1' } } }),
      })
    );
    expect(res.status).toBe(400);
    expect(company().subscription_status).toBe('trialing');
    expect(admin.tables.stripe_events).toEqual([]);
  });

  it('a signed event with no id is malformed, not a storage error', async () => {
    setup({}, []);
    const res = await webhook(
      new Request('https://app.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 'good' },
        body: JSON.stringify({ type: 'customer.subscription.updated', livemode: false, data: { object: { id: 'sub_1' } } }),
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Malformed event');
  });

  it('a subscription event with no subscription id asks Stripe to retry and stays unprocessed', async () => {
    const { admin } = setup({}, []);
    const res = await post('customer.subscription.updated', {});
    expect(res.status).toBe(500);
    expect(admin.tables.stripe_events[0].processed_at).toBeUndefined();
  });

  it('a subscription with no customer asks Stripe to retry instead of being acknowledged', async () => {
    const { admin, company } = setup({}, [{ ...sub('sub_1', 'active'), customer: '' }]);
    const res = await post('customer.subscription.updated', { id: 'sub_1' });
    expect(res.status).toBe(500);
    expect(company().subscription_status).toBe('trialing');
    expect(admin.tables.stripe_events[0].processed_at).toBeUndefined();
  });
});

describe('webhook: company matching conflicts', () => {
  const OTHER = '22222222-2222-4222-8222-222222222222';

  it('metadata naming another company cannot move the customer-linked company', async () => {
    const { company } = setup({ stripe_subscription_id: null }, [sub('sub_1', 'active', { metadata: { company_id: OTHER } })]);
    expect((await post('customer.subscription.updated', { id: 'sub_1' })).status).toBe(200);
    expect(company()).toMatchObject({ stripe_subscription_id: null, subscription_status: 'trialing' });
  });

  it('conflicting company ids on one event change nothing', async () => {
    const { company } = setup({ stripe_customer_id: null }, [sub('sub_1', 'active', { metadata: { company_id: OTHER } })]);
    const res = await post('checkout.session.completed', { mode: 'subscription', subscription: 'sub_1', client_reference_id: COMPANY });
    expect(res.status).toBe(200);
    expect(company()).toMatchObject({ stripe_customer_id: null, stripe_subscription_id: null, subscription_status: 'trialing' });
  });
});

describe('webhook: a paying subscription replaces one Stripe is not billing', () => {
  it.each(['unpaid', 'paused'])('an active subscription replaces a %s current one', async (status) => {
    const { company } = setup(
      { stripe_subscription_id: 'sub_old', subscription_status: status === 'unpaid' ? 'canceled' : 'incomplete' },
      [sub('sub_old', status), sub('sub_paid', 'active')]
    );
    await post('customer.subscription.created', { id: 'sub_paid' });
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_paid', subscription_status: 'active' });
  });

  it('a past_due current subscription is not replaced while Stripe retries its card', async () => {
    const { company } = setup({ stripe_subscription_id: 'sub_1', subscription_status: 'past_due' }, [sub('sub_1', 'past_due'), sub('sub_2', 'active')]);
    await post('customer.subscription.created', { id: 'sub_2' });
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_1', subscription_status: 'past_due' });
  });
});

describe('webhook: real locally-signed payloads (test secret fixture only)', () => {
  async function signedSetup() {
    const { default: Stripe } = await import('stripe');
    const real = new Stripe('sk_test_fixture', { apiVersion: '2023-10-16' });
    const state = setup({}, [sub('sub_1', 'active')]);
    (mocks.stripe as { webhooks: unknown }).webhooks = real.webhooks;
    return { real, ...state };
  }
  const payload = (id: string) =>
    JSON.stringify({ id, type: 'customer.subscription.updated', livemode: false, data: { object: { id: 'sub_1' } } });

  it('accepts a payload signed with the fixture webhook secret', async () => {
    const { real, company } = await signedSetup();
    const body = payload('evt_signed');
    const signature = real.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_test_fixture' });
    const res = await webhook(
      new Request('https://app.test/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': signature }, body })
    );
    expect(res.status).toBe(200);
    expect(company()).toMatchObject({ stripe_subscription_id: 'sub_1', subscription_status: 'active' });
  });

  it('rejects a tampered body and a stale timestamp', async () => {
    const { real, company } = await signedSetup();
    const body = payload('evt_tampered');
    const signature = real.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_test_fixture' });
    const tampered = await webhook(
      new Request('https://app.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': signature },
        body: body.replace('sub_1', 'sub_9'),
      })
    );
    expect(tampered.status).toBe(400);

    const staleBody = payload('evt_stale');
    const stale = real.webhooks.generateTestHeaderString({
      payload: staleBody,
      secret: 'whsec_test_fixture',
      timestamp: Math.floor(Date.now() / 1000) - 3600,
    });
    const staleRes = await webhook(
      new Request('https://app.test/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': stale }, body: staleBody })
    );
    expect(staleRes.status).toBe(400);
    expect(company().subscription_status).toBe('trialing');
  });
});

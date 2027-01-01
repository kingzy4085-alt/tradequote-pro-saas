// Where the last two trial emails lead: the billing page with ?continue=1. The link only ever shows the charge;
// checkout starts from the button's POST, and a refusal is said in plain words.
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { Role } from '@/lib/roles';

const mocks = vi.hoisted(() => ({ result: null as unknown, useState: null as unknown }));
vi.mock('@/lib/context', () => ({ getContext: async () => mocks.result, getPageContext: async () => mocks.result }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));
// A component can be called like a function once its state lives here (see press below)
vi.mock('react', async (importOriginal) => {
  const real = await importOriginal<typeof import('react')>();
  return { ...real, useState: (first: unknown) => ((mocks.useState as typeof real.useState) ?? real.useState)(first) };
});

import BillingActions from '@/app/(app)/settings/billing/billing-actions';
import BillingPage from '@/app/(app)/settings/billing/page';
import { POST as checkout } from '@/app/api/billing/checkout/route';
import { Button } from '@/components/ui';
import { planPriceLabel } from '@/lib/plan';
import { safeNext } from '@/lib/safe-redirect';
import { TRIAL_STEPS } from '@/lib/trial-emails';
import { middleware } from '@/middleware';

const request = vi.fn();

function signIn(company: Record<string, unknown> = {}, role: Role = 'owner') {
  mocks.result = {
    status: 'ok',
    ctx: {
      supabase: {}, user: { id: 'u1', email: 'owner@prairie.ca' }, role, canWrite: true,
      company: { id: 'c1', name: 'Prairie Electric', province: 'SK', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 20 * 3_600_000).toISOString(), current_period_end: null, stripe_customer_id: null, stripe_subscription_id: null, ...company },
    },
  };
}
const open = async (query: { continue?: string; checkout?: string } = { continue: '1' }) => renderToStaticMarkup(await BillingPage({ searchParams: Promise.resolve(query) }));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  request.mockReset();
  vi.stubGlobal('fetch', request);
  signIn();
});
afterEach(() => {
  mocks.useState = null;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('opening the link', () => {
  it('is the page both emails point at', () => {
    expect(TRIAL_STEPS.filter((s) => s.path.startsWith('/settings/billing')).map((s) => [s.id, s.path])).toEqual([['ending', '/settings/billing?continue=1'], ['last-day', '/settings/billing?continue=1']]);
  });

  it('states the charge, shows one button, and starts nothing', async () => {
    const html = await open();
    expect(html).toContain(`You pay ${planPriceLabel()} CAD today, then ${planPriceLabel()} CAD every month for your whole crew. Unused trial time is not added on. Cancel any time from this page.`);
    expect(buttons(html)).toEqual(['Continue to payment']);
    expect(request).not.toHaveBeenCalled();
  });

  it('names the same last day as the emails, in their own time zone', async () => {
    signIn({ trial_ends_at: '2099-01-06T01:00:00Z' }); // still the 5th in Saskatchewan
    expect(await open()).toContain('(ends January 5, 2099)');
  });

  it('after the trial, says nothing about trial time', async () => {
    signIn({ trial_ends_at: '2020-01-01T00:00:00Z' });
    const html = await open();
    expect(html).toContain('for your whole crew. Cancel any time');
    expect(buttons(html)).toEqual(['Continue to payment']);
  });

  it('leaves the plain billing page as it was', async () => {
    for (const query of [{}, { continue: 'yes' }]) {
      const html = await open(query);
      expect(html).not.toContain('Continue to payment');
      expect(buttons(html)).toEqual(['Subscribe']);
    }
  });

  it.each([
    ['active', 'There is nothing more to pay here.'],
    ['past_due', 'The last payment did not go through.'],
  ])('a company that is already %s is told so, and cannot pay twice', async (subscription_status, says) => {
    signIn({ subscription_status, stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' });
    const html = await open();
    expect(html).toContain('You already have a subscription');
    expect(html).toContain(says);
    expect(buttons(html)).toEqual(['Manage Billing &amp; Invoices']);
  });

  it('someone who is not an owner or admin is told who can, sees no billing details, and has no button', async () => {
    signIn({}, 'foreman');
    const html = await open();
    expect(html).toContain('Only the company owner or an admin can subscribe, and you are signed in as Foreman.');
    expect(html).not.toMatch(/Free trial|\$/);
    expect(buttons(html)).toEqual([]);
    await expect(open({})).rejects.toThrow('NOT_FOUND');
  });

  it('signed out, they come back to the same page after signing in', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abcd.supabase.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    const res = await middleware(new NextRequest('https://app.test/settings/billing?continue=1'));
    const login = new URL(res.headers.get('location')!);
    expect(login.pathname).toBe('/login');
    expect(safeNext(login.searchParams.get('next'))).toBe('/settings/billing?continue=1');
  });
});

describe('pressing the button', () => {
  type El = ReactElement<{ children?: ReactNode; onClick?: () => Promise<void> }>;
  /** Calls the component with its state kept here, so a press can be followed through to what it then shows. */
  function mount() {
    const state: unknown[] = [];
    let slot = 0;
    mocks.useState = (first: unknown) => {
      const i = slot++;
      if (!(i in state)) state[i] = first;
      return [state[i], (next: unknown) => void (state[i] = next)];
    };
    const draw = () => ((slot = 0), BillingActions({ canSubscribe: true, hasCustomer: false, subscribeLabel: 'Continue to payment' }) as El);
    const find = (node: ReactNode): El[] =>
      Array.isArray(node) ? node.flatMap(find) : node && typeof node === 'object' && 'props' in node ? [...((node as El).type === Button ? [node as El] : []), ...find((node as El).props.children)] : [];
    return { press: () => find(draw())[0].props.onClick!(), html: () => { const el = draw(); mocks.useState = null; return renderToStaticMarkup(el); } };
  }

  it('posts to checkout, then goes to Stripe', async () => {
    const location = { href: '' };
    vi.stubGlobal('window', { location });
    request.mockResolvedValue(Response.json({ url: 'https://checkout.stripe.com/c/pay/x' }));
    const actions = mount();
    expect(request).not.toHaveBeenCalled();
    await actions.press();
    expect(request.mock.calls).toEqual([['/api/billing/checkout', { method: 'POST' }]]);
    expect(location.href).toBe('https://checkout.stripe.com/c/pay/x');
  });

  it('already subscribed: says so and offers the portal, with no second way to pay', async () => {
    signIn({ subscription_status: 'active', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' });
    const refusal = await checkout();
    expect(refusal.status).toBe(409);
    request.mockResolvedValue(refusal);
    const actions = mount();
    await actions.press();
    expect(request).toHaveBeenCalledTimes(1);
    const html = actions.html();
    expect(html).toContain('You already have a subscription. Manage it in the billing portal.');
    expect(buttons(html)).toEqual(['Manage Billing &amp; Invoices']);
  });

  it('no longer an admin: says so', async () => {
    signIn({}, 'foreman');
    const refusal = await checkout();
    expect(refusal.status).toBe(403);
    request.mockResolvedValue(refusal);
    const actions = mount();
    await actions.press();
    expect(actions.html()).toContain('Your role does not have access to this');
  });
});

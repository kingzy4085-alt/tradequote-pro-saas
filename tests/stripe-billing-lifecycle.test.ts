// Billing lifecycle mapping and guards in lib/billing.ts. Fixtures only: no Stripe API calls.
import { describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';
import {
  companyStatusFromSubscription,
  findLiveSubscription,
  livemodeMatchesKey,
  safeErrorLabel,
  subscriptionEnded,
  subscriptionLive,
  subscriptionReplaceable,
  subscriptionUpdate,
} from '@/lib/billing';

const sub = (extra: Record<string, unknown>) =>
  ({ id: 'sub_1', status: 'active', current_period_end: 1_900_000_000, created: 1, ...extra }) as unknown as Stripe.Subscription;

describe('subscription state mapping', () => {
  it.each([
    ['active', 'active'],
    ['trialing', 'active'],
    ['past_due', 'past_due'],
    ['canceled', 'canceled'],
    ['unpaid', 'canceled'],
    ['incomplete_expired', 'canceled'],
    ['incomplete', 'incomplete'],
    ['paused', 'incomplete'],
  ])('%s maps to %s', (status, expected) => {
    expect(companyStatusFromSubscription(status as Stripe.Subscription.Status)).toBe(expected);
  });

  it('live, ended and replaceable partition the states without overlap surprises', () => {
    const all = ['active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'] as Stripe.Subscription.Status[];
    for (const status of all) {
      if (subscriptionEnded(status)) expect(subscriptionLive(status)).toBe(false);
      if (subscriptionReplaceable(status)) expect(subscriptionEnded(status)).toBe(false);
    }
    expect(all.filter(subscriptionLive)).toEqual(['active', 'trialing', 'past_due', 'unpaid', 'paused']);
    expect(all.filter(subscriptionReplaceable)).toEqual(['unpaid', 'incomplete', 'paused']);
  });
});

describe('subscriptionUpdate', () => {
  it('writes the period end as an ISO timestamp', () => {
    expect(subscriptionUpdate(sub({}))).toEqual({
      stripe_subscription_id: 'sub_1',
      subscription_status: 'active',
      current_period_end: new Date(1_900_000_000 * 1000).toISOString(),
    });
  });

  it.each([undefined, null, 0, -5, Number.NaN])('a %s period end becomes null instead of throwing', (bad) => {
    expect(subscriptionUpdate(sub({ current_period_end: bad })).current_period_end).toBeNull();
  });

  it('falls back to the item period end newer Stripe API versions carry', () => {
    const update = subscriptionUpdate(sub({ current_period_end: undefined, items: { data: [{ current_period_end: 1_900_000_000 }] } }));
    expect(update.current_period_end).toBe(new Date(1_900_000_000 * 1000).toISOString());
  });
});

describe('findLiveSubscription pagination', () => {
  it('finds a live subscription past the first page of old ones', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => sub({ id: `sub_old_${i}`, status: 'canceled', created: i }));
    const live = sub({ id: 'sub_live', status: 'past_due', created: 500 });
    const list = vi.fn(async ({ starting_after }: { starting_after?: string }) =>
      starting_after ? { data: [live], has_more: false } : { data: page1, has_more: true }
    );
    const client = { subscriptions: { list } } as unknown as Stripe;
    expect((await findLiveSubscription(client, 'cus_1'))?.id).toBe('sub_live');
    expect(list).toHaveBeenCalledTimes(2);
    expect(list.mock.calls[1][0]).toMatchObject({ starting_after: 'sub_old_99' });
  });

  it('returns the newest live subscription and honours exceptId', async () => {
    const list = vi.fn(async () => ({
      data: [sub({ id: 'sub_a', created: 10 }), sub({ id: 'sub_b', created: 20 }), sub({ id: 'sub_c', status: 'canceled', created: 30 })],
      has_more: false,
    }));
    const client = { subscriptions: { list } } as unknown as Stripe;
    expect((await findLiveSubscription(client, 'cus_1'))?.id).toBe('sub_b');
    expect((await findLiveSubscription(client, 'cus_1', 'sub_b'))?.id).toBe('sub_a');
  });
});

describe('livemodeMatchesKey', () => {
  it.each([
    [true, 'sk_live_fixture', true],
    [false, 'sk_live_fixture', false],
    [false, 'sk_test_fixture', true],
    [true, 'sk_test_fixture', false],
    [true, 'rk_live_fixture', true],
    [false, 'rk_test_fixture', true],
    [true, 'not-a-stripe-key', true],
    [undefined, 'sk_live_fixture', true],
  ])('livemode %s with key %s -> %s', (livemode, key, expected) => {
    expect(livemodeMatchesKey(livemode, key as string)).toBe(expected);
  });
});

describe('safeErrorLabel', () => {
  it('redacts keys and webhook secrets wherever they appear', () => {
    const label = safeErrorLabel(new Error('failed with sk_live_abc123 and whsec_def456 and rk_test_ghi789'));
    expect(label).not.toContain('abc123');
    expect(label).not.toContain('def456');
    expect(label).not.toContain('ghi789');
    expect(label).toContain('[redacted]');
  });

  it('keeps a short code and message, truncates the rest', () => {
    expect(safeErrorLabel({ code: '23505', message: 'duplicate key' })).toContain('23505');
    expect(safeErrorLabel(new Error('x'.repeat(500))).length).toBeLessThanOrEqual(200);
    expect(safeErrorLabel(null)).toBe('unknown error');
    expect(safeErrorLabel('a string')).toBe('unknown error');
  });
});

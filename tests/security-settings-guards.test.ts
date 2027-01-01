// Lane J guards: settings/company/team/billing honesty and validation, plus a
// scan that public/legal/settings pages never carry a personal contact or secret.
// Fixtures are invented patterns only; no real personal address appears here.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { billingStatusLabel, checkoutBanner } from '@/lib/billing';
import { isStripeBillingUrl } from '@/lib/billing-url';
import { CompanyProfileSchema } from '@/lib/company';
import { env } from '@/lib/env';
import { isPublicPath } from '@/middleware';

const read = (p: string) => readFileSync(p, 'utf8');

describe('company profile validation', () => {
  it('accepts the form shapes it always did', () => {
    const r = CompanyProfileSchema.parse({
      name: 'Alpha Electric', province: 'SK', phone: '306-555-0100', email: '',
      tax_number: '12345 6789 RT0001', default_markup: '12.5', default_tax: '11',
      default_labour_rate: '95', overtime_multiplier: '1.5', default_holdback_pct: '10',
      default_terms: 'Net 30\nThank you',
    });
    expect(r.default_labour_rate).toBe(95);
    expect(r.email).toBeNull();
    expect(CompanyProfileSchema.parse({ default_markup: '' }).default_markup).toBe(0);
    expect(CompanyProfileSchema.parse({ tax_number: '123456789' }).tax_number).toBe('123456789');
    expect(CompanyProfileSchema.parse({ phone: '+1 (306) 555-0100' }).phone).toContain('306');
  });

  it('refuses malformed numbers that z.coerce would have silently rewritten', () => {
    for (const bad of [true, null, [], {}, '0x10', '1e3', '12,5', 'NaN', 'Infinity', ' 9 5 ']) {
      expect(CompanyProfileSchema.safeParse({ default_labour_rate: bad }).success, JSON.stringify(bad)).toBe(false);
    }
    expect(CompanyProfileSchema.safeParse({ default_labour_rate: 5001 }).success).toBe(false);
    expect(CompanyProfileSchema.safeParse({ default_labour_rate: -1 }).success).toBe(false);
    expect(CompanyProfileSchema.safeParse({ overtime_multiplier: '' }).success).toBe(false);
    expect(CompanyProfileSchema.safeParse({ overtime_multiplier: true }).success).toBe(false);
  });

  it('refuses implausible tax numbers and phone numbers', () => {
    for (const bad of ['yes', '12345', '12345678', '1234567890', 'RT0001', '12345 6789 XX0001', '<b>123456789</b>']) {
      expect(CompanyProfileSchema.safeParse({ tax_number: bad }).success, bad).toBe(false);
    }
    for (const bad of ['call me', '123', '306-555-0100 ext 9', '1'.repeat(20)]) {
      expect(CompanyProfileSchema.safeParse({ phone: bad }).success, bad).toBe(false);
    }
    expect(CompanyProfileSchema.parse({ tax_number: ' ', phone: '' })).toEqual({ tax_number: null, phone: null });
  });

  it('refuses control characters outside multi-line terms, and strips billing fields', () => {
    expect(CompanyProfileSchema.safeParse({ name: 'Alpha\r\nBcc: x' }).success).toBe(false);
    expect(CompanyProfileSchema.safeParse({ contact: 'A\u0007B' }).success).toBe(false);
    const r = CompanyProfileSchema.parse({ name: 'Alpha', subscription_status: 'active', stripe_customer_id: 'cus_x', trial_ends_at: '2999-01-01' });
    expect(r).toEqual({ name: 'Alpha' });
  });
});

describe('billing status honesty', () => {
  it('never labels an unknown status as active or shows it raw', () => {
    expect(billingStatusLabel('active')).toBe('Active');
    expect(billingStatusLabel('trialing')).toBe('Free trial');
    for (const s of ['paused', 'unpaid', '', 'ACTIVE', 'whatever']) expect(billingStatusLabel(s)).toBe('Status unknown');
  });

  it('the ?checkout= flag alone never claims payment', () => {
    expect(checkoutBanner('trialing', 'success')?.text).toMatch(/no active subscription is confirmed/);
    expect(checkoutBanner('canceled', 'success')?.tone).toBe('info');
    expect(checkoutBanner('active', 'success')?.tone).toBe('success');
    expect(checkoutBanner('active', 'cancelled')?.text).toMatch(/existing subscription is unchanged/);
    expect(checkoutBanner('trialing', 'cancelled')?.text).not.toMatch(/nothing was charged/i);
    expect(checkoutBanner('active', undefined)).toBeNull();
    expect(checkoutBanner('active', 'forged')).toBeNull();
  });

  it('only Stripe checkout/portal URLs are navigated to', () => {
    expect(isStripeBillingUrl('https://checkout.stripe.com/c/pay/x')).toBe(true);
    expect(isStripeBillingUrl('https://billing.stripe.com/p/session/x')).toBe(true);
    for (const bad of ['http://checkout.stripe.com/x', 'https://checkout.stripe.com.evil.ca/x', 'https://evil.ca/?checkout.stripe.com', 'javascript:alert(1)', '//checkout.stripe.com/x', '', null, 42]) {
      expect(isStripeBillingUrl(bad), String(bad)).toBe(false);
    }
    expect(read('app/(app)/settings/billing/billing-actions.tsx')).toContain('isStripeBillingUrl(json.url)');
  });
});

describe('public support address', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('a personal free-mail address in env never becomes public support', () => {
    vi.stubEnv('SUPPORT_EMAIL', 'someone@gmail.com');
    vi.stubEnv('EMAIL_REPLY_TO', 'reply@alpha.ca');
    expect(env.supportEmail()).toBe('reply@alpha.ca');
    vi.stubEnv('EMAIL_REPLY_TO', 'someone@hotmail.com');
    expect(env.supportEmail()).toBe('support@scopeiron.ca');
    vi.stubEnv('SUPPORT_EMAIL', 'help@alpha.ca');
    expect(env.supportEmail()).toBe('help@alpha.ca');
  });
});

describe('role gates stay on settings surfaces', () => {
  it('billing and team pages are owner/admin, account tools owner-only, settings is never public', () => {
    expect(read('app/(app)/settings/billing/page.tsx')).toContain('hasRank(ctx.role, 4)');
    expect(read('app/(app)/settings/team/page.tsx')).toContain('hasRank(ctx.role, 4)');
    expect(read('app/(app)/settings/account/page.tsx')).toContain('OWNER_RANK = 5');
    for (const p of ['/settings', '/settings/billing', '/settings/team', '/settings/company', '/settings/account', '/api/company', '/api/team', '/api/billing/checkout', '/api/billing/portal']) {
      expect(isPublicPath(p), p).toBe(false);
    }
    expect(read('app/api/billing/checkout/route.ts')).toContain('requireApi({ minRank: 4 })');
    expect(read('app/api/billing/portal/route.ts')).toContain('requireApi({ minRank: 4 })');
    expect(read('app/api/company/route.ts')).toContain('requireApi({ minRank: 4 })');
  });

  it('team invite/revoke guards: no self-invite, no ambiguous removal, admin invites owner-only', () => {
    const team = read('app/api/team/route.ts');
    expect(team).toContain('inviteRefusal({ role: ctx.role, email: ctx.user.email }, input)');
    expect(team).toContain('input.invitationId && input.userId');
    expect(team).toContain("input.role === 'admin' && ctx.role !== 'owner'");
    expect(team).not.toContain("'owner' as const");
  });
});

describe('public pages carry no personal contact, secret, or plus-tax wording', () => {
  const files = [
    'app/legal/privacy/page.tsx',
    'app/legal/terms/page.tsx',
    'app/(app)/settings/billing/page.tsx',
    'app/(app)/settings/billing/billing-actions.tsx',
    'app/(app)/settings/company/page.tsx',
    'app/(app)/settings/company/company-form.tsx',
    'app/(app)/settings/team/page.tsx',
    'app/(app)/settings/team/team-manager.tsx',
    'app/(app)/settings/account/page.tsx',
    'lib/plan.ts',
  ];
  // scopeiron.ca is the public domain; prairieelectric.ca is the invite-field placeholder.
  const allowedDomains = new Set(['scopeiron.ca', 'prairieelectric.ca']);

  it('every email literal is a public/placeholder domain, with no phone literal', () => {
    for (const f of files) {
      const src = read(f);
      for (const m of src.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)) {
        expect(allowedDomains.has(m[1].toLowerCase()), `${f}: unexpected email domain`).toBe(true);
      }
      expect(src, f).not.toMatch(/(?<!\d)(?:\+?1[-. ]?)?\(?[2-9]\d{2}\)?[-. ]\d{3}[-. ]\d{4}(?!\d)/);
    }
  });

  it('no secret-shaped literal and no "plus tax" pricing', () => {
    for (const f of files) {
      // The one place the words live, behind the switch that tests/sales-tax-wording.test.ts covers
      const src = read(f).replace(/export const plusTax = .*|\/\*\* "\$299 CAD a month".*/g, '');
      expect(src, f).not.toMatch(/sk_(live|test)_[A-Za-z0-9]{8,}|xkeysib-[A-Za-z0-9-]{8,}|eyJ[A-Za-z0-9_-]{40,}/);
      expect(src, f).not.toMatch(/plus tax|\+ tax|plus GST/i);
    }
    expect(read('lib/plan.ts')).toContain('PLAN_PRICE_MONTHLY_CAD = 299');
  });

  it('security headers are present', () => {
    const cfg = read('next.config.js');
    for (const h of ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Strict-Transport-Security', 'Cross-Origin-Opener-Policy', 'X-Permitted-Cross-Domain-Policies']) {
      expect(cfg, h).toContain(h);
    }
    expect(cfg).toContain("frame-ancestors 'none'");
    expect(cfg).toContain("object-src 'none'");
  });
});

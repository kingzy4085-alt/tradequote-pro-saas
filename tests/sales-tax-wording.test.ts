// The subscription's own price wording. "+ tax" appears everywhere at once, and only once the owner's tax
// numbers are set. The switch is fixed at build time by next.config.js, so it is stubbed here.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ownTaxNumbers, salesTaxLive } from '../lib/tax-numbers.mjs';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {},
}));

const GST = { GST_HST_NUMBER: '123456789RT0001' };
const PST = { SK_PST_NUMBER: '1234567' };

describe('the tax numbers', () => {
  it('no number means no tax', () => {
    expect(ownTaxNumbers({})).toEqual({ gstHst: null, skPst: null });
    expect(ownTaxNumbers({ GST_HST_NUMBER: ' ', SK_PST_NUMBER: '' })).toEqual({ gstHst: null, skPst: null });
    expect(salesTaxLive({})).toBe(false);
  });

  it('each number starts its own tax, typed with or without spaces', () => {
    expect(ownTaxNumbers({ GST_HST_NUMBER: '123456789 rt 0001', SK_PST_NUMBER: '012-3456' })).toEqual({ gstHst: '123456789RT0001', skPst: '0123456' });
    expect(salesTaxLive(GST)).toBe(true);
    expect(salesTaxLive(PST)).toBe(true);
  });

  it.each([
    [{ GST_HST_NUMBER: '123456789' }, 'GST_HST_NUMBER'],
    [{ GST_HST_NUMBER: '123456789RP0001' }, 'GST_HST_NUMBER'],
    [{ ...GST, SK_PST_NUMBER: '123456' }, 'SK_PST_NUMBER'],
  ])('a mistyped number stops the build instead of leaving tax off: %o', (env, name) => {
    expect(() => salesTaxLive(env)).toThrow(name);
  });

  it('the build sets the switch from the numbers, and from nothing else', async () => {
    const switchFor = async (env: Record<string, string>) => {
      vi.resetModules();
      for (const name of ['GST_HST_NUMBER', 'SK_PST_NUMBER']) vi.stubEnv(name, env[name] ?? '');
      const config = (await import('../next.config.js')).default as { env: Record<string, string> };
      return config.env.SALES_TAX_LIVE;
    };
    expect(await switchFor({})).toBe('');
    expect(await switchFor({ STRIPE_AUTOMATIC_TAX: 'true' })).toBe('');
    expect(await switchFor(GST)).toBe('true');
  });
});

/** Every public page, email and help answer that states the price, as the reader gets it. */
async function everyPrice(): Promise<Record<string, string>> {
  vi.resetModules();
  const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'");
  const page = async (load: Promise<{ default: unknown }>, props: Record<string, unknown> = {}) => {
    const Page = (await load).default as (p: Record<string, unknown>) => React.ReactElement | Promise<React.ReactElement>;
    return html(await Page(props));
  };
  const { TRIAL_STEPS } = await import('@/lib/trial-emails');
  const { HELP_ARTICLES } = await import('@/lib/help-content');
  const { loadTemplate, renderTemplate } = await import('@/lib/outreach-email');
  const { planPriceMonthly } = await import('@/lib/plan');
  const values = { GREETING: 'Hi,', COMPANY_NAME: 'Test Co', BUSINESS_ADDRESS: 'PO Box 1', UNSUBSCRIBE_URL: 'https://site.test/u', CTA_URL: 'https://site.test/c', JOB: 'a job', PRICE: planPriceMonthly() };
  const step2 = renderTemplate(loadTemplate('step-2-followup'), values);
  const PricingView = (await import('@/app/pricing/pricing-view')).default;
  const LeakCalculator = (await import('@/components/marketing/leak-calculator')).default;
  return {
    terms: await page(import('@/app/legal/terms/page')),
    start: await page(import('@/app/start/page')),
    home: await page(import('@/app/welcome/page')),
    pricing: html(React.createElement(PricingView, { supportEmail: 'support@scopeiron.ca' })),
    electrical: await page(import('@/app/electrical/page')),
    calculators: await page(import('@/app/free-calculators/page')),
    leak: html(React.createElement(LeakCalculator)),
    help: JSON.stringify(HELP_ARTICLES),
    trial: TRIAL_STEPS.map((s) => s.body.join('\n')).join('\n'),
    'cold email 2, text': step2.text,
    'cold email 2, html': step2.html,
  };
}

describe('the price wording', () => {
  beforeEach(() => vi.stubEnv('SALES_TAX_LIVE', ''));
  afterEach(() => vi.unstubAllEnvs());

  it('today: the plain price, and no mention of tax on top', async () => {
    for (const [where, text] of Object.entries(await everyPrice())) {
      expect(text, where).toContain('$299');
      expect(text, where).not.toMatch(/\+ tax|plus tax/i);
    }
    const pages = await everyPrice();
    expect(pages.terms).toContain('We do not currently add GST, PST or other sales tax to the subscription price');
    expect(pages.start).toContain('No sales tax added to the subscription');
    expect(pages.pricing).toContain('no sales tax is added to it');
  });

  it('once tax is added: every price says so, and nothing still says it is not', async () => {
    vi.stubEnv('SALES_TAX_LIVE', 'true');
    for (const [where, text] of Object.entries(await everyPrice())) {
      expect(text, where).toMatch(/\$299[^.]{0,20} \+ tax/);
      expect(text, where).not.toMatch(/no sales tax|do not currently add/i);
      // "$299 CAD a month for the crew" with nothing about tax is the mistake this guards against
      expect(text, where).not.toMatch(/\$299 ?(?:CAD)? ?(?:\/ ?month|a month)(?! \+ tax)/);
    }
  });
});

it('the founder is an electrician, not a journeyman, on the site and in every email', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(tsx?|html|txt|json|md)$/.test(e.name) ? [path.join(dir, e.name)] : []));
  const shipped = [...files('app'), ...files('components'), ...files('outreach/templates'), ...files('supabase/templates'), 'lib/trial-emails.ts', 'lib/help-content.ts'];
  expect(shipped.length).toBeGreaterThan(100);
  for (const f of shipped) expect(readFileSync(f, 'utf8'), f).not.toMatch(/journeyman[ -]electrician/i);
});

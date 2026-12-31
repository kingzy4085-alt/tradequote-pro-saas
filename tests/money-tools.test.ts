// The public money calculators, the shareable quote link, where a visitor came from, and the emailed breakdown.
// Supabase and the network are fakes: nothing is sent or saved anywhere.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JOB_PAGES, MONEY_PAGES, SUPPORTING_TOOLS } from '@/app/free-calculators/jobs';
import FreeCalculatorsPage from '@/app/free-calculators/page';
import JobCalculatorPage from '@/app/free-calculators/[job]/page';
import HoldbackPage from '@/app/free-calculators/holdback/page';
import MarkupPage from '@/app/free-calculators/markup-margin-hourly-rate/page';
import ProgressPage from '@/app/free-calculators/progress-billing-change-order/page';
import { JOB_TEMPLATES } from '@/components/marketing/job-templates';
import { buildQuote } from '@/components/marketing/quote-math';
import { money } from '@/components/marketing/ui';
import { firstTouch } from '@/lib/attribution';
import { invoiceTotals } from '@/lib/billing-math';
import { buildBreakdown } from '@/lib/breakdown';
import { getCalculator } from '@/lib/calc/registry';
import { MARKETING_CONSENT_WORDING } from '@/lib/consent';
import { BILLING_DEFAULTS, billingRate, labourCost, salesTax } from '@/lib/costbook';
import { holdbackBreakdown, hourlyBreakdown, markupBreakdown, markupForMargin, progressClaim } from '@/lib/money-tools';
import { provinceFromParams } from '@/lib/provinces';
import { quoteFromParams, quoteName, quoteOptions, quoteToParams } from '@/lib/quote-link';
import { isPublicPath } from '@/middleware';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin, createSupabaseServerClient: async () => mocks.admin }));

import { POST } from '@/app/api/leads/breakdown/route';

const html = (node: React.ReactElement) => renderToStaticMarkup(node).replace(/<!-- -->/g, '');

describe('money maths', () => {
  it('holdback: the two payments add up to the whole bill, to the cent', () => {
    expect(holdbackBreakdown({ billed: 25_000, holdbackPct: 10, taxPct: 11, taxHoldbackNow: false })).toEqual({ billed: 25_000, holdback: 2_500, net: 22_500, taxNow: 2_475, dueNow: 24_975, taxLater: 275, dueLater: 2_775, total: 27_750 });
    for (const billed of [0.01, 99.99, 1234.57, 88_888.88]) {
      for (const taxHoldbackNow of [true, false]) {
        const r = holdbackBreakdown({ billed, holdbackPct: 10, taxPct: 14.975, taxHoldbackNow });
        expect(Math.round((r.dueNow + r.dueLater) * 100)).toBe(Math.round(r.total * 100));
      }
    }
  });

  it('holdback with tax charged now matches what the app puts on an invoice', () => {
    const app = invoiceTotals([{ amount: 18_250.4 }], 11, 10);
    const r = holdbackBreakdown({ billed: 18_250.4, holdbackPct: 10, taxPct: 11, taxHoldbackNow: true });
    expect([r.holdback, r.dueNow]).toEqual([app.holdback, app.total]);
  });

  it('markup is not margin, and the two convert both ways', () => {
    expect(markupBreakdown(10_000, 20)).toMatchObject({ profit: 2_000, price: 12_000 });
    expect(markupBreakdown(10_000, 20).marginPct).toBeCloseTo(16.667, 2);
    expect(markupForMargin(20)).toBeCloseTo(25);
    for (const m of [5, 18, 33, 50]) expect(markupBreakdown(1_000_000, markupForMargin(m)).marginPct).toBeCloseTo(m, 2);
    expect(markupBreakdown(0, 20).marginPct).toBe(0);
    expect(Number.isFinite(markupForMargin(100))).toBe(true);
  });

  it('the hourly rate at the starting settings is close to the rate quotes use', () => {
    for (const trade of ['electrician', 'plumber', 'hvac_mechanic', 'carpenter'] as const) {
      const c = labourCost(trade, 'SK');
      const r = hourlyBreakdown({ wage: c.wage, burdenPct: c.burdenPct, billablePct: BILLING_DEFAULTS.utilizationPct, overheadPct: BILLING_DEFAULTS.overheadPct, profitPct: BILLING_DEFAULTS.profitPct });
      expect(Math.abs(r.rate - billingRate(trade, 'SK'))).toBeLessThanOrEqual(1);
    }
  });

  it('progress claim: change orders raise the contract, and overbilling claims nothing', () => {
    const base = { contract: 80_000, changeOrders: 4_500, percentComplete: 60, previouslyBilled: 25_000, holdbackPct: 10, taxPct: 11, taxHoldbackNow: false };
    expect(progressClaim(base)).toMatchObject({ contractNow: 84_500, earned: 50_700, billed: 25_700, holdback: 2_570, leftToBill: 33_800, overbilled: false });
    expect(progressClaim({ ...base, previouslyBilled: 60_000 })).toMatchObject({ billed: 0, dueNow: 0, overbilled: true, leftToBill: 24_500 });
  });
});

describe('job templates', () => {
  it('are the four core trades only, and each taxes the way its trade is taxed', () => {
    for (const t of JOB_TEMPLATES) expect(['electrical', 'plumbing', 'hvac', 'carpentry']).toContain(t.trade);
    expect(JSON.stringify(JOB_TEMPLATES)).not.toMatch(/roof/i);
    const heater = buildQuote({ templateId: 'water-heater', region: 'MB', markupPct: 20 });
    expect(heater.taxPct).toBe(salesTax('MB', { trade: 'plumbing' }).total);
  });

  it('a different equipment choice changes the first line and the price', () => {
    for (const t of JOB_TEMPLATES.filter((x) => x.option)) {
      const quotes = t.option!.choices.map((c) => buildQuote({ templateId: t.id, region: 'SK', markupPct: 20, option: c.id }));
      expect(new Set(quotes.map((q) => q.rows[0].line.code)).size).toBe(quotes.length);
      expect(new Set(quotes.map((q) => q.totals.total)).size).toBe(quotes.length);
      for (const q of quotes) expect(q.rows[0].material, t.id).toBeGreaterThan(0);
      // An unknown choice falls back to the starting one
      expect(buildQuote({ templateId: t.id, region: 'SK', markupPct: 20, option: 'nope' }).totals).toEqual(buildQuote({ templateId: t.id, region: 'SK', markupPct: 20 }).totals);
    }
  });

  it('no line in any template is missing a price', () => {
    for (const t of JOB_TEMPLATES) for (const o of t.option?.choices ?? [undefined]) for (const r of buildQuote({ templateId: t.id, region: 'SK', markupPct: 20, option: o?.id }).rows) expect(r.material, `${t.id} ${r.line.code}`).toBeGreaterThan(0);
  });
});

describe('quote links', () => {
  it('reopen the same quote', () => {
    const q = { job: 'heat-pump', region: 'AB', size: 18, option: '3t', markup: 25, rate: 130, qty: { '1': 2, '4': 22.5 } };
    const back = quoteFromParams(quoteToParams(q))!;
    expect(back).toEqual(q);
    expect(buildQuote(quoteOptions(back)).totals).toEqual(buildQuote(quoteOptions(q)).totals);
    expect(quoteName(back)).toBe('heat pump install');
  });

  it('ignore links that are not a usable quote', () => {
    for (const s of ['', 'region=SK', 'job=nope&region=SK', 'job=panel-change&region=zz', 'job=panel-change&size=-4', 'job=panel-change&rate=abc', 'job=panel-change&qty=x:1']) expect(quoteFromParams(new URLSearchParams(s)), s).toBeNull();
  });

  it('can name just the province to open on, and only a real one', () => {
    const from = (s: string) => provinceFromParams(new URLSearchParams(s));
    expect(from('province=AB')).toBe('AB');
    expect(from('utm_source=outreach&province=%20bc%20')).toBe('BC');
    expect(from('province=Alberta')).toBe('AB');
    for (const s of ['', 'province=', 'province=ZZ', 'province=AB-CALGARY', 'province=%3Cb%3E', 'region=AB']) expect(from(s), s).toBeNull();
  });
});

describe('where a visitor came from', () => {
  const page = { search: '?utm_source=brevo&utm_campaign=sk-electrical', pathname: '/free-calculators/panel-change', referrer: 'https://www.google.com/search?q=private', host: 'app.test', now: '2026-12-17T00:00:00.000Z' };

  it('keeps the first page, the tags and only the host of the other site', () => {
    expect(firstTouch({}, page)).toEqual({ utm_source: 'brevo', utm_campaign: 'sk-electrical', landing: '/free-calculators/panel-change', referrer: 'www.google.com', first_seen: page.now });
    expect(firstTouch({}, { ...page, search: '', referrer: 'https://app.test/x' }).referrer).toBeUndefined();
  });

  it('the first campaign wins, but a tagged visit fills in an untagged first one', () => {
    const first = firstTouch({}, page);
    expect(firstTouch(first, { ...page, search: '?utm_source=other' })).toEqual(first);
    const plain = firstTouch({}, { ...page, search: '' });
    expect(firstTouch(plain, page)).toMatchObject({ utm_source: 'brevo', landing: plain.landing });
  });

  it('a page or link for one trade is remembered, until they price something else', () => {
    expect(firstTouch({}, { ...page, search: '', pathname: '/electrical' }).trade).toBe('electrical');
    expect(firstTouch({}, { ...page, search: '?trade=hvac', pathname: '/' }).trade).toBe('hvac');
    expect(firstTouch({}, { ...page, search: '', pathname: '/general-carpenter' }).trade).toBe('carpentry');
    expect(firstTouch({}, { ...page, search: '?trade=roofing', pathname: '/about' })).not.toHaveProperty('trade');
    expect(firstTouch({ trade: 'plumbing', first_seen: page.now }, { ...page, search: '', pathname: '/electrical' }).trade).toBe('plumbing');
  });
});

describe('the pages', () => {
  it('every job page shows the result, the optional email form, trial buttons and true figures', async () => {
    for (const j of JOB_PAGES) {
      const out = html(await JobCalculatorPage({ params: Promise.resolve({ job: j.slug }) }));
      const t = JOB_TEMPLATES.find((x) => x.id === j.templateId)!;
      const sk = buildQuote({ templateId: t.id, region: 'SK', markupPct: t.defaultMarkup });
      expect(out, j.slug).toContain(money(sk.totals.total));
      const main = out.slice(out.indexOf('<main'), out.indexOf('</main>'));
      // The quote builder's trial button, plus the calculator-to-trial section below the result
      expect(main.match(/href="\/signup/g), j.slug).toHaveLength(2);
      expect(main).toContain('7 days free, no credit card');
      expect(main.indexOf('data-testid="qb-totals"')).toBeLessThan(main.indexOf('data-testid="email-breakdown"'));
      expect(main).not.toMatch(/type="checkbox"[^>]*checked/);
      expect(main).toContain(MARKETING_CONSENT_WORDING);
      expect(main).toContain('Confirm them with your supplier');
      for (const id of j.related) expect(getCalculator(id), `${j.slug}: ${id}`).toBeDefined();
      const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(main)![1]);
      expect(data.mainEntity.length).toBeGreaterThanOrEqual(4);
    }
  });

  /** One job page's <main>, with finders that fail loudly instead of comparing a missing position. */
  const jobMain = async (slug: string) => {
    const out = html(await JobCalculatorPage({ params: Promise.resolve({ job: slug }) }));
    const main = out.slice(out.indexOf('<main'), out.indexOf('</main>'));
    const at = (text: string) => {
      expect(main, `${slug}: ${text}`).toContain(text);
      return main.indexOf(text);
    };
    return { main, at, tag: (testId: string) => new RegExp(`<[a-z]+[^>]*data-testid="${testId}"[^>]*>`).exec(main)?.[0] ?? '' };
  };
  const dollars = (part: string) => [...part.replace(/<[^>]+>/g, ' ').matchAll(/\$[\d,]+\.\d\d/g)].map((m) => m[0]);

  it('the price comes before anything to fill in, stays in sight, and is the one the breakdown ends on', async () => {
    for (const j of JOB_PAGES) {
      const { main, at, tag } = await jobMain(j.slug);
      const top = dollars(main.slice(at('data-testid="qb-price"'), at('id="qb-size"')));
      const breakdown = dollars(main.slice(at('data-testid="qb-totals"'), at('data-testid="qb-trial"')));
      expect(top, j.slug).toEqual([breakdown.at(-1)]);
      expect(tag('qb-price'), j.slug).toContain('tq-pin');
      // overflow-hidden would make the card a scroll container, and the price would scroll away with it
      expect(tag('quote-builder'), j.slug).not.toContain('overflow-hidden');
    }
  });

  it('the trial button follows the answer, says what happens to the quote and what it costs, and comes before the email form', async () => {
    for (const j of JOB_PAGES) {
      const { main, at } = await jobMain(j.slug);
      expect(at('data-testid="qb-totals"'), j.slug).toBeLessThan(at('data-testid="qb-trial"'));
      const next = main.slice(at('data-testid="qb-trial"'), at('data-testid="email-breakdown"'));
      expect(next).toContain(`href="/signup?job=${j.templateId}&amp;region=SK`);
      expect(next).toContain('Start free trial with this quote');
      expect(next).toContain('7 days free, no credit card, then $299 CAD a month for the whole crew');
      expect(next).toContain('opens in your account as an estimate');
    }
  });

  it('the money pages show a full answer before the email form, and cite the Acts', () => {
    for (const Page of [HoldbackPage, MarkupPage, ProgressPage]) {
      const out = html(createElement(Page));
      expect(out.indexOf('data-testid="tool-total"')).toBeGreaterThan(0);
      expect(out.indexOf('data-testid="tool-total"')).toBeLessThan(out.indexOf('data-testid="email-breakdown"'));
      const main = out.slice(out.indexOf('<main'), out.indexOf('</main>'));
      expect(main.match(/href="\/signup/g)).toHaveLength(1);
    }
    const holdback = html(createElement(HoldbackPage));
    for (const act of ['The Builders’ Lien Act', 'Prompt Payment and Construction Lien Act', 'Construction Act']) expect(holdback).toContain(act);
    expect(holdback).toContain('Manitoba: 7.5%');
    expect(holdback).toContain('and 7.5% in Manitoba');
    expect(holdback).toContain('not legal or tax advice');
  });

  it('the change order the client signs leaves out cost and markup', () => {
    const out = html(createElement(ProgressPage));
    const form = out.slice(out.indexOf('tq-print'), out.indexOf('Print it or save'));
    expect(form).toContain('Total added to the contract');
    expect(form).not.toMatch(/markup|cost|labour/i);
  });

  it('the main page links every tool, and the long list stays in /tools', () => {
    const out = html(createElement(FreeCalculatorsPage));
    for (const p of [...JOB_PAGES, ...MONEY_PAGES]) expect(out).toContain(`href="/free-calculators/${p.slug}"`);
    for (const id of SUPPORTING_TOOLS) expect(out).toContain(`href="/tools/${id}"`);
    expect(out).not.toMatch(/roof|book a (call|demo)/i);
  });

  it('/calculators goes to the public page before any sign-in check', async () => {
    const config = (await import('../next.config.js')).default as { redirects: () => Promise<{ source: string; destination: string }[]> };
    const rules = await config.redirects();
    expect(rules.filter((r) => r.source.startsWith('/calculators')).map((r) => [r.source, r.destination])).toEqual([['/calculators', '/free-calculators'], ['/calculators/:path*', '/free-calculators']]);
    for (const p of ['/free-calculators', '/free-calculators/holdback', '/api/leads/breakdown']) expect(isPublicPath(p)).toBe(true);
  });

  it('/dashboard goes to the Command Center at / instead of a not-found page', async () => {
    const config = (await import('../next.config.js')).default as { redirects: () => Promise<{ source: string; destination: string; permanent: boolean }[]> };
    const rules = await config.redirects();
    expect(rules.filter((r) => r.source.startsWith('/dashboard'))).toEqual([{ source: '/dashboard', destination: '/', permanent: false }]);
    // / is not public, so a signed-out visitor still lands on the sign-in page
    expect(isPublicPath('/')).toBe(false);
  });
});

describe('email me this breakdown', () => {
  const job = { kind: 'job', quote: { job: 'panel-change', region: 'SK', size: 30 } };
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  let admin: ReturnType<typeof fakeSupabase>;
  const limits: string[] = [];
  const post = (body: object) => POST(new Request('https://app.test/api/leads/breakdown', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify(body) }));
  const to = (host: string) => sent.filter((s) => s.url.includes(host));

  beforeEach(() => {
    sent.length = 0;
    limits.length = 0;
    admin = fakeSupabase({ leads: [] }, { rpc: (_n: string, a: Record<string, unknown>) => (limits.push(String(a.p_key)), { data: true, error: null }) });
    mocks.admin = admin;
    for (const [k, v] of Object.entries({ BREVO_API_KEY: 'test-key', EMAIL_FROM: 'Scope Iron Pro <quotes@app.test>', BUSINESS_NAME: 'Test Business', BUSINESS_MAILING_ADDRESS: 'PO Box 1, Testville SK', UNSUBSCRIBE_SECRET: 'x'.repeat(32), NEXT_PUBLIC_SITE_URL: 'https://app.test', N8N_LEAD_WEBHOOK_URL: 'https://n8n.test/hook' })) vi.stubEnv(k, v);
    vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ messageId: 'm1' }), { status: 201, headers: { 'content-type': 'application/json' } });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('without the box ticked: sends the one email, records no consent, and tells n8n nothing', async () => {
    expect((await post({ email: 'Ann@Shop.ca', breakdown: job, page: '/free-calculators/panel-change' })).status).toBe(200);
    expect(to('brevo')).toHaveLength(1);
    expect(to('n8n')).toHaveLength(0);
    expect(admin.tables.leads).toHaveLength(1);
    expect(admin.tables.leads[0]).toMatchObject({ email: 'ann@shop.ca', data: { source: 'calculator', tool: 'panel-change', trade: 'electrical', province: 'SK', consent: { marketing: false, wording: null, purpose: 'the requested breakdown only' } } });
    const total = money(buildQuote({ templateId: 'panel-change', region: 'SK', markupPct: JOB_TEMPLATES.find((t) => t.id === 'panel-change')!.defaultMarkup, size: 30 }).totals.total);
    const mail = JSON.stringify(to('brevo')[0].body);
    for (const text of [total, 'PO Box 1, Testville SK', '/api/email/unsubscribe', 'https://app.test/free-calculators/panel-change?job=panel-change']) expect(mail).toContain(text);
  });

  it('with the box ticked: saves the wording, the time and the campaign, and tells n8n', async () => {
    const attribution = { utm_source: 'brevo', utm_campaign: 'sk-electrical', landing: '/free-calculators' };
    expect((await post({ email: 'ann@shop.ca', marketing: true, breakdown: job, attribution })).status).toBe(200);
    expect(admin.tables.leads[0]).toMatchObject({ data: { attribution, consent: { marketing: true, wording: MARKETING_CONSENT_WORDING, at: expect.stringMatching(/^\d{4}-/) } } });
    expect(to('n8n')).toHaveLength(1);
  });

  it('can’t be used to send someone else’s words', async () => {
    const evil = 'http://evil.test';
    await post({ email: 'ann@shop.ca', subject: evil, text: evil, breakdown: { ...job, title: evil, quote: { ...job.quote, note: evil } }, attribution: { utm_source: evil } });
    expect(JSON.stringify(to('brevo')[0].body)).not.toContain('evil.test');
    for (const bad of [{ kind: 'job', quote: { job: evil, region: 'SK' } }, { kind: 'note', text: evil }, { kind: 'holdback', billed: 'NaN', holdbackPct: 10, taxPct: 5, taxHoldbackNow: false }]) expect((await post({ email: 'ann@shop.ca', breakdown: bad })).status).toBe(400);
    expect(to('brevo')).toHaveLength(1);
  });

  it('never emails an address that opted out or is suppressed, or when that cannot be checked', async () => {
    admin.tables.email_unsubscribes = [{ email: 'ann@shop.ca', scope: 'marketing' }];
    admin.tables.outreach_suppressions = [{ id: 's1', email: 'bounced@shop.ca', domain: null }];
    expect((await post({ email: 'Ann@Shop.ca', breakdown: job })).status).toBe(409);
    expect((await post({ email: 'bounced@shop.ca', breakdown: job })).status).toBe(409);
    expect(admin.tables.leads ?? []).toHaveLength(0);
    mocks.admin = fakeSupabase({}, { failOn: ({ table }) => (table === 'outreach_suppressions' ? { message: 'down' } : null) });
    expect((await post({ email: 'new@shop.ca', breakdown: job })).status).toBe(503);
    expect(sent).toEqual([]);
  });

  it('every kind of breakdown builds, with figures in it', () => {
    const tax = { holdbackPct: 10, taxPct: 11, taxHoldbackNow: false };
    for (const b of [
      { kind: 'holdback', billed: 100, ...tax },
      { kind: 'markup', cost: 100, markupPct: 20, marginPct: 20 },
      { kind: 'hourly', wage: 40, burdenPct: 25, billablePct: 70, overheadPct: 45, profitPct: 20 },
      { kind: 'progress', contract: 1000, changeOrders: -50, percentComplete: 50, previouslyBilled: 0, ...tax },
      { kind: 'change-order', material_cost: 10, labour_hours: 1, labour_rate: 100, markup_pct: 10, tax_pct: 11 },
    ] as const) {
      const r = buildBreakdown(b);
      expect(r.rows.some(([, v]) => v.startsWith('$'))).toBe(true);
      expect(MONEY_PAGES.some((p) => r.path === `/free-calculators/${p.slug}`)).toBe(true);
    }
  });

  it('limits, the honeypot, a bad address and missing settings all stop before sending', async () => {
    expect((await post({ email: 'ann@shop.ca', website: 'spam', breakdown: job })).status).toBe(200);
    expect((await post({ email: 'not an address', breakdown: job })).status).toBe(400);
    expect(admin.tables.leads).toEqual([]);
    mocks.admin = admin = fakeSupabase({ leads: [] }, { rpc: () => ({ data: false, error: null }) });
    expect((await post({ email: 'ann@shop.ca', breakdown: job })).status).toBe(429);
    vi.stubEnv('BUSINESS_MAILING_ADDRESS', '');
    expect((await post({ email: 'ann@shop.ca', breakdown: job })).status).toBe(503);
    expect(admin.tables.leads).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('limits by hashed address, and sends nothing if consent can’t be saved', async () => {
    await post({ email: 'ann@shop.ca', breakdown: job });
    expect(limits).toHaveLength(2);
    expect(limits.join()).not.toMatch(/ann@|203\.0/);
    sent.length = 0;
    mocks.admin = fakeSupabase({}, { failOn: ({ table }) => (table === 'leads' ? { message: 'down' } : null) });
    expect((await post({ email: 'ann@shop.ca', breakdown: job })).status).toBe(500);
    expect(sent).toEqual([]);
  });
});

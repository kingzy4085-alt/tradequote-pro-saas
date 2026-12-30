// The paid-ad landing page (/start) and the three signup steps a browser may report. Fixtures only:
// nothing here touches a real database or network.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST as visit } from '@/app/api/events/route';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import StartPage, { metadata } from '@/app/start/page';
import { AUXILIARY_STEPS, FUNNEL_STEPS } from '@/lib/funnel';
import { BROWSER_EVENTS, SENT_EVENTS } from '@/lib/growth-events';
import { PLAN_FEATURES, PLAN_PRICE_MONTHLY_CAD } from '@/lib/plan';
import { isMarketingPath, isPublicPath, middleware } from '@/middleware';

const VISIT = '33333333-3333-4333-8333-333333333333';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const SIGNUP_STEPS = ['trial_cta_click', 'signup_started', 'signup_submitted'] as const;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the /start landing page', () => {
  const html = () => renderToStaticMarkup(createElement(StartPage));

  it('says what happens after the 7 days and lists only the plan features lib/plan.ts backs', () => {
    const page = html();
    const after = page.slice(page.indexOf('data-testid="start-after-trial"'));
    expect(after).toContain('What happens after the 7 days');
    expect(after).toContain('Nothing is charged, because no card was taken.');
    expect(after).toContain('Your records can still be read and downloaded.');
    // React escapes the apostrophes in some features, so compare the escaped text
    const esc = (t: string) => renderToStaticMarkup(createElement('span', null, t)).slice(6, -7);
    for (const f of PLAN_FEATURES) expect(page).toContain(esc(f));
    expect(page).not.toMatch(/(calculate|size|price) (every|any) job|every job can be|all jobs/i);
  });

  it('states the verified offer: price in CAD a month, 7 days free, no credit card, whole crew', () => {
    const page = html();
    expect(page).toContain(`$${PLAN_PRICE_MONTHLY_CAD}`);
    expect(page).toContain('CAD a month');
    expect(page).toContain('Start your free 7-day trial');
    expect(page).toContain('No credit card required.');
    expect(page).toContain('for your whole crew');
    expect(page).toContain('No sales tax added to the subscription');
    expect(page).not.toMatch(/plus (applicable )?tax|plus GST|unlimited users/i);
  });

  it('sends every trial button to /signup and has no site menu to wander off into', () => {
    const page = html();
    const trial = [...page.matchAll(/<a[^>]*href="([^"]+)"[^>]*>Start your free 7-day trial/g)].map((m) => m[1]);
    expect(trial.length).toBeGreaterThanOrEqual(3); // hero, final, phone bar
    expect(new Set(trial)).toEqual(new Set(['/signup']));
    // The shared footer keeps its legal and product links; the page above it has no menu and no side routes.
    const body = page.slice(0, page.indexOf('<footer'));
    expect(body).not.toContain('aria-label="Main"');
    expect(body).not.toContain('href="/free-calculators"');
  });

  it('shows no customer words until real ones exist, and only real screenshots', () => {
    const page = html();
    expect(page).not.toContain('data-testid="testimonials"');
    for (const src of [...page.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])) expect(src).toMatch(/^\/screens\//);
  });

  it('does not claim the change order is emailed or sent for the client', () => {
    expect(html()).not.toMatch(/(send|email)[^.]{0,40}change order/i);
  });

  it('is kept out of search results and the sitemap, and the homepage stays the indexed page', () => {
    expect(metadata.robots).toMatchObject({ index: false });
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://site.test');
    expect(sitemap().some((s) => s.url.endsWith('/start'))).toBe(false);
    // Crawlable on purpose: a crawler that is shut out never sees the noindex above
    expect((robots().rules as { allow: string[] }).allow).toContain('/start');
  });

  it('is public, and renders with no Supabase settings like the rest of the marketing site', async () => {
    expect(isPublicPath('/start')).toBe(true);
    expect(isMarketingPath('/start')).toBe(true);
    expect(isMarketingPath('/start/x')).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    const res = await middleware(new NextRequest('https://app.test/start?utm_source=meta&utm_medium=paid_social&utm_campaign=trial-ca'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('the signup steps a browser reports', () => {
  const post = (body: unknown) =>
    visit(new Request('https://app.test/api/events', { method: 'POST', headers: { 'user-agent': UA, 'x-forwarded-for': '203.0.113.20' }, body: JSON.stringify(body) }));

  it('are browser events that are counted but never sent to n8n', () => {
    for (const step of SIGNUP_STEPS) {
      expect(BROWSER_EVENTS).toContain(step);
      expect(SENT_EVENTS as readonly string[]).not.toContain(step);
    }
  });

  it('sit beside the funnel, not inside its rates, so trial_started stays the proof of a trial', () => {
    const funnel = FUNNEL_STEPS.map((s) => s.step) as readonly string[];
    for (const step of SIGNUP_STEPS) {
      expect(AUXILIARY_STEPS).toContain(step);
      expect(funnel).not.toContain(step);
    }
    expect(funnel).toContain('trial_started');
  });

  it('counts a trial button click once per tab and placement, with the ad tags scrubbed', async () => {
    const w = fakeSupabase({ growth_events: [] }, { keys: { growth_events: 'key' } });
    mocks.admin = w;
    const click = (tool: string) => ({
      type: 'trial_cta_click',
      visit: VISIT,
      tool,
      attribution: { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: 'trial-ca-2027q1', utm_content: 'c30-profit-a', landing: '/start?fbclid=abc' },
    });
    await post(click('start-hero'));
    await post(click('start-hero'));
    await post(click('start-final'));
    const saved = w.tables.growth_events as Record<string, unknown>[];
    expect(saved.map((e) => e.key).sort()).toEqual([`trial_cta_click:${VISIT}:start-final`, `trial_cta_click:${VISIT}:start-hero`]);
    expect(saved[0]).toMatchObject({ type: 'trial_cta_click', campaign: 'trial-ca-2027q1', data: { utm_source: 'meta', utm_medium: 'paid_social', utm_content: 'c30-profit-a', landing: '/start' } });
  });

  it('takes signup_started and signup_submitted, and refuses a step it does not know', async () => {
    const w = fakeSupabase({ growth_events: [] }, { keys: { growth_events: 'key' } });
    mocks.admin = w;
    for (const type of ['signup_started', 'signup_submitted', 'trial_activated']) await post({ type, visit: VISIT });
    expect((w.tables.growth_events as Record<string, unknown>[]).map((e) => e.type).sort()).toEqual(['signup_started', 'signup_submitted']);
  });

  it('the signup page reports them without sending the address or password', () => {
    const page = readFileSync('app/(auth)/signup/page.tsx', 'utf8');
    expect(page).toContain("track('signup_started')");
    expect(page).toContain("track('signup_submitted')");
    expect(page).not.toMatch(/track\([^)]*(email|password)/);
  });
});

describe('supabase/queries/ad_funnel_scoreboard.sql', () => {
  const sql = readFileSync('supabase/queries/ad_funnel_scoreboard.sql', 'utf8');
  const code = sql.replace(/--.*$/gm, '').trim();

  it('is one read-only statement: a WITH ... SELECT and nothing that writes', () => {
    expect(code.split(';').filter((s) => s.trim()).length).toBe(1);
    expect(code).toMatch(/^with\s/i);
    expect(code).not.toMatch(/\b(insert|update|delete|merge|truncate|drop|alter|create|grant|revoke|copy|call|do)\b\s/i);
  });

  it('reports by all four first-touch tags and never credits untagged traffic to an ad', () => {
    for (const col of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) expect(code).toContain(`as ${col}`);
    expect(code).toContain("'(none)'");
    // a trial is only ever trial_started; browser steps are counted beside it, not as trials
    expect(code).toMatch(/where s\.type = 'trial_started'/);
  });
});

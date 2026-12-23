// The first estimate a new company gets: the quote carried over from the public site, or the sample job for
// its trade. Through the real API code on the real database rules.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bootDb, type TestDb } from './helpers/db';

const mocks = vi.hoisted(() => ({ result: null as unknown }));
vi.mock('@/lib/context', () => ({ getContext: async () => mocks.result, getPageContext: async () => mocks.result }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => null, createSupabaseServerClient: () => null }));

import ElectricalPage from '@/app/electrical/page';
import PricingView from '@/app/pricing/pricing-view';
import SupportPage from '@/app/support/page';
import WelcomePage from '@/app/welcome/page';
import AboutPage from '@/app/about/page';
import { POST } from '@/app/api/starter-estimate/route';
import { EstimateSpeedVideo } from '@/components/marketing/EstimateSpeedVideo';
import { SCREENS } from '@/components/marketing/screen';
import { buildQuote } from '@/components/marketing/quote-math';
import { estimateTotals } from '@/lib/estimate-math';
import { monthlyLeak } from '@/lib/money-tools';
import { ROLE_RANK, type Role } from '@/lib/roles';
import { TRADES, sampleChoice, starterEstimate } from '@/lib/starter-estimate';

describe('starter estimate', () => {
  it('a carried-over quote comes to the same total the visitor saw', () => {
    const seen = buildQuote({ templateId: 'service-200a', region: 'AB', markupPct: 22, size: 15 });
    const made = starterEstimate({ job: 'service-200a', region: 'AB', markup: 22, size: 15 }, false);
    expect(made.total).toBe(seen.totals.total);
    expect(estimateTotals(made.items, made.estimate.labour_rate, made.estimate.markup_percentage, made.estimate.tax_percentage).total).toBe(seen.totals.total);
    expect(made.estimate.title).not.toMatch(/sample/i);
    expect(made.estimate).not.toHaveProperty('client_name');
  });

  it('every trade has a sample job, priced for its province and labelled as a sample', () => {
    for (const t of TRADES) {
      const s = starterEstimate(sampleChoice(t.id, 'SK'), true);
      expect(s.estimate.title).toMatch(/^Sample: /);
      expect(s.estimate.client_name).toBe('Sample Client');
      expect(s.items.length).toBeGreaterThan(2);
      expect(s.total).toBeGreaterThan(0);
      expect(s.estimate.tax_percentage).toBe(11);
    }
  });
});

describe('POST /api/starter-estimate', () => {
  const USERS = { owner: { id: '00000000-0000-4000-8000-000000000a01', email: 'owner@starter.test' }, crew: { id: '00000000-0000-4000-8000-000000000a02', email: 'crew@starter.test' } };
  type U = keyof typeof USERS;
  let t: TestDb<U>;
  let company: string;

  const settle = (work: Promise<unknown>) => work.then((data) => ({ data, error: null }), (error: unknown) => ({ data: null, error }));
  /** Just the calls the route makes, run as the signed-in user so row security applies. */
  function clientFor(who: U) {
    const insertOne = async (table: string, row: Record<string, unknown>) => {
      const keys = Object.keys(row);
      const marks = keys.map((_, i) => '$' + (i + 1)).join(', ');
      const rows = await t.as(who, 'insert into public.' + table + ' (' + keys.join(', ') + ') values (' + marks + ') returning id', keys.map((k) => row[k]));
      return rows[0];
    };
    return {
      from: (table: string) => ({
        insert: (row: Record<string, unknown>) => ({ select: () => ({ single: () => settle(insertOne(table, row)) }) }),
        delete: () => ({ eq: (_: string, id: string) => settle(t.as(who, `delete from public.${table} where id = $1`, [id])) }),
        // The sample-idempotency lookup: select('id').like('title', 'Sample: %').order(...).limit(1).maybeSingle()
        select: () => {
          let pattern = '%';
          const chain = {
            like: (_: string, value: string) => ((pattern = value), chain),
            order: () => chain,
            limit: () => chain,
            maybeSingle: () =>
              settle(t.as(who, `select id from public.${table} where title like $1 order by created_at asc limit 1`, [pattern])).then(({ data, error }) => ({
                data: Array.isArray(data) ? (data[0] ?? null) : data,
                error,
              })),
          };
          return chain;
        },
      }),
      rpc: (name: string, args: { p_estimate: string; p_items: unknown }) => settle(t.as(who, 'select public.' + name + '(p_estimate => $1, p_items => $2::jsonb)', [args.p_estimate, JSON.stringify(args.p_items)])),
    };
  }
  const signIn = (who: U, role: Role, canWrite = true) =>
    void (mocks.result = { status: 'ok', ctx: { supabase: clientFor(who), user: USERS[who], role, rank: ROLE_RANK[role], canWrite, company: { id: company, name: 'Sample', province: 'SK' } } });
  const post = async (body: unknown) => {
    const res = await POST(new Request('http://app.test/api/starter-estimate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    return { status: res.status, json: (await res.json()) as { data?: { id: string }; error?: string } };
  };
  beforeAll(async () => {
    t = await bootDb(USERS);
    company = await t.createCompany('owner', 'Sample');
    await t.join('owner', 'crew', 'electrician', 'Sample Worker');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('saves the estimate and its lines, with prices worked out on the server', async () => {
    signIn('owner', 'owner');
    const { status, json } = await post({ quote: { job: 'ev-charger', region: 'SK', markup: 20, size: 15, total: 1 } });
    expect(status, JSON.stringify(json)).toBe(201);
    const rows = await t.asSystem<{ n: number }>('select count(*)::int n from public.estimate_items where estimate_id = $1', [json.data!.id]);
    expect(rows[0].n).toBe(starterEstimate({ job: 'ev-charger', region: 'SK', markup: 20, size: 15 }, false).items.length);
  });

  it('leaves no empty estimate behind when its lines cannot be saved', async () => {
    signIn('owner', 'owner');
    const count = async () => (await t.asSystem<{ n: number }>('select count(*)::int n from public.estimates'))[0].n;
    const before = await count();
    const { supabase } = (mocks.result as { ctx: { supabase: ReturnType<typeof clientFor> } }).ctx;
    supabase.rpc = async () => ({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } });
    expect((await post({ trade: 'electrical' })).status).toBeGreaterThanOrEqual(400);
    expect(await count()).toBe(before);
  });

  it('a retried sample returns the same estimate instead of stacking a second one', async () => {
    signIn('owner', 'owner');
    const count = async () => (await t.asSystem<{ n: number }>("select count(*)::int n from public.estimates where title like 'Sample: %'"))[0].n;
    const before = await count();
    const first = await post({ trade: 'electrical' });
    expect(first.status, JSON.stringify(first.json)).toBe(201);
    const again = await post({ trade: 'electrical' });
    expect(again.json.data?.id).toBe(first.json.data?.id);
    expect(await count()).toBe(before + 1);
  });

  it('refuses crew, an ended subscription and a job that does not exist', async () => {
    signIn('crew', 'electrician');
    expect((await post({ trade: 'electrical' })).status).toBe(403);
    signIn('owner', 'owner', false);
    expect((await post({ trade: 'electrical' })).status).toBeGreaterThanOrEqual(402);
    signIn('owner', 'owner');
    expect((await post({ trade: 'roofing' })).status).toBe(400);
    expect((await post({})).status).toBe(400);
  });
});

describe('the savings calculator', () => {
  it('adds up, and never promises a saving it cannot show', () => {
    expect(monthlyLeak({ jobsPerMonth: 8, extrasPerJob: 100, billedPerMonth: 40_000, daysLate: 20, borrowPct: 8 }, 299)).toEqual({ extras: 800, waiting: 175.34, total: 975.34, extrasToCover: 3 });
    expect(monthlyLeak({ jobsPerMonth: 0, extrasPerJob: 0, billedPerMonth: 0, daysLate: 0, borrowPct: 0 }, 299)).toEqual({ extras: 0, waiting: 0, total: 0, extrasToCover: null });
    expect(monthlyLeak({ jobsPerMonth: Number.NaN, extrasPerJob: -5, billedPerMonth: 1, daysLate: 1, borrowPct: 1 }, 299).extras).toBe(0);
  });
});

describe('positioning on the public pages', () => {
  const html = (node: React.ReactElement) => renderToStaticMarkup(node).replace(/<!-- -->/g, '');
  const pages: [string, string][] = [['home', html(createElement(WelcomePage))], ['electrical', html(createElement(ElectricalPage))], ['pricing', html(createElement(PricingView))], ['about', html(createElement(AboutPage))], ['support', html(createElement(SupportPage))]];

  it.each(pages)('%s: four trades, no sales calls, nothing we cannot back up', (_name, page) => {
    // Industrial work is the founder's background, not a trade the app is sold for
    expect(page).not.toMatch(/industrial (maintenance|contractors?|trades?)|roofing|site &(amp;)? maintenance/i);
    expect(page).not.toMatch(/book a|schedule a (call|demo)|tel:|talk to sales/i);
    expect(page).not.toMatch(/backed up|daily backup|SOC ?2|bank-level/i);
  });

  it('the homepage tells the story in order and shows real screenshots that exist', () => {
    const page = pages[0][1];
    const order = ['Price it, small parts', 'Get a signature', 'Get paid for the extras', 'Bill as you go', 'See if the job is paying'].map((s) => page.indexOf(s));
    expect(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1]))).toBe(true);
    for (const s of Object.values(SCREENS)) {
      expect(existsSync(`public${s.src}`), s.src).toBe(true);
      if ('small' in s) expect(existsSync(`public${s.small}`), s.small).toBe(true);
    }
    expect(page).not.toMatch(/tq-rise/); // the hero is readable from the first paint
  });

  it('the video has chapters, a written version and a poster', () => {
    const page = html(createElement(EstimateSpeedVideo));
    expect([...page.matchAll(/0:\d\d/g)]).toHaveLength(7);
    expect(page).toContain('Read what the video shows');
    expect(existsSync('public/scopeiron-walkthrough-poster.jpg')).toBe(true);
    // The whole frame stays on screen: the column can shrink below the video's
    // intrinsic width, and the player is height-capped with contain, never cropped.
    expect(page).toContain('grid-cols-[minmax(0,1fr)]');
    expect(page).toContain('max-h-[80svh]');
    expect(page).toContain('object-contain');
  });
});

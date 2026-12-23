// The biweekly vendor price sync and the outreach endpoint n8n calls: checks, dry runs, table access, saved workflows.
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown, opened: 0 }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => (mocks.opened++, mocks.admin) }));

import { GET as daily } from '@/app/api/cron/daily/route';
import { POST as outreach } from '@/app/api/cron/outreach/route';
import { POST as sync } from '@/app/api/cron/vendor-prices/route';
import { REGIONS, getItem, referenceCost } from '@/lib/costbook';
import { BASELINE_VENDOR, checkVendorPrices } from '@/lib/vendor-prices';

const CRON = 'c'.repeat(40);
const ref = referenceCost('PANEL-200A', 'ON-TORONTO')!;
const price = (extra: Record<string, unknown> = {}) => ({ itemCode: 'PANEL-200A', regionCode: 'ON-TORONTO', vendor: 'Test Supply', unitCost: ref, unit: 'ea', observedAt: '2026-12-16T12:00:00Z', ...extra });
const post = (handler: (r: Request) => Promise<Response>, body: unknown, query = '', auth = `Bearer ${CRON}`) =>
  handler(new Request(`https://site.test/api/cron/x${query}`, { method: 'POST', headers: { authorization: auth }, body: typeof body === 'string' ? body : JSON.stringify(body) }));

let brevo: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mocks.opened = 0;
  // A weekday within sending hours
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-17T18:00:00Z') });
  mocks.admin = fakeSupabase({});
  brevo = vi.fn(async () => Response.json({ messageId: 'm1' }, { status: 201 }));
  vi.stubGlobal('fetch', brevo);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ CRON_SECRET: CRON, BREVO_API_KEY: 'k', UNSUBSCRIBE_SECRET: 'u'.repeat(40), BUSINESS_NAME: 'S', BUSINESS_MAILING_ADDRESS: '1 St', OUTREACH_ENABLED: '' })) vi.stubEnv(k, v);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('price checks', () => {
  it('refuses bad numbers, unknown codes and regions, and the wrong unit', () => {
    const bad = [price({ unitCost: 0 }), price({ unitCost: -1 }), price({ unitCost: NaN }), price({ unitCost: Infinity }), price({ unitCost: '10' }), price({ itemCode: 'NOPE' }), price({ regionCode: 'ON-NOWHERE' }), price({ unit: 'box' }), price({ sourceUrl: 'javascript:alert(1)' }), null];
    const r = checkVendorPrices(bad);
    expect(r.rejected).toHaveLength(bad.length);
    expect(r.accepted).toHaveLength(0);
  });

  it('holds back prices more than 35% either side of the regional reference', () => {
    const at = (f: number) => checkVendorPrices([price({ unitCost: ref * f })]);
    expect(at(1.35).accepted).toHaveLength(1);
    expect(at(0.65).accepted).toHaveLength(1);
    expect(at(1.36).outliers[0]).toMatchObject({ deltaPct: 36 });
    expect(at(0.64).outliers[0]).toMatchObject({ deltaPct: -36 });
  });

  it('keeps the last price for the same item, region and vendor', () => {
    expect(checkVendorPrices([price(), price({ unitCost: ref * 1.1 })]).accepted.map((p) => p.unitCost)).toEqual([ref * 1.1]);
  });

  it('compares before sales tax, so BC is not skewed by PST', () => {
    expect(referenceCost('PANEL-200A', 'BC')).toBeCloseTo(getItem('PANEL-200A')!.unitCost * REGIONS.find((r) => r.code === 'BC')!.materialFactor, 6);
  });
});

describe('POST /api/cron/vendor-prices', () => {
  it('needs the cron secret and a sensible body', async () => {
    expect((await post(sync, { prices: [price()] }, '', 'Bearer no')).status).toBe(401);
    for (const body of ['not json', {}, { prices: [] }, { prices: Array(501).fill(price()) }]) expect((await post(sync, body)).status).toBe(400);
    expect(mocks.opened).toBe(0);
  });

  it('is a dry run unless dryRun is exactly false, and a dry run never opens the database', async () => {
    for (const [value, query] of [[undefined, ''], [true, ''], ['no', ''], [0, ''], [null, ''], [false, '?dryRun=true'], [true, '?dryRun=false']] as const) {
      const res = await post(sync, { dryRun: value, prices: [price()] }, query);
      expect(await res.json()).toMatchObject({ ok: true, dryRun: true, accepted: 1, written: 0 });
    }
    expect(mocks.opened).toBe(0);
  });

  it('a live run saves the good prices and logs the outliers', async () => {
    const admin = fakeSupabase({});
    mocks.admin = admin;
    const res = await post(sync, { dryRun: false, prices: [price(), price({ itemCode: 'PANEL-100A', unitCost: 99_999 })] });
    expect(await res.json()).toMatchObject({ ok: true, dryRun: false, written: 1, outliers: [{ itemCode: 'PANEL-100A' }] });
    expect(admin.tables.regional_vendor_prices).toMatchObject([{ item_code: 'PANEL-200A', region_code: 'ON-TORONTO', unit_cost: ref }]);
    expect(admin.tables.regional_vendor_price_runs).toMatchObject([{ received: 2, accepted: 1, outliers: [{ itemCode: 'PANEL-100A' }] }]);
  });

  it('never saves our own reference figures as vendor prices', async () => {
    expect((await post(sync, { dryRun: false, prices: [price({ vendor: BASELINE_VENDOR })] })).status).toBe(400);
    expect(mocks.opened).toBe(0);
  });

  it('reports a failed save', async () => {
    mocks.admin = fakeSupabase({}, { failOn: ({ table }) => (table === 'regional_vendor_prices' ? { message: 'down' } : null) });
    expect((await post(sync, { dryRun: false, prices: [price()] })).status).toBe(500);
  });
});

describe('POST /api/cron/outreach', () => {
  const queue = (enabled: boolean) =>
    fakeSupabase({ outreach_settings: [{ sending_enabled: enabled, daily_cap: 50 }], outreach_leads: [{ id: 'l1', email: 'a@b.ca', province: 'SK', status: 'pending', created_at: '1', sent_at: '', consent_basis: 'express_consent', consent_source: 'Asked by email', consent_found_on: '2026-12-01', relevance_note: 'They quote service upgrades', refusal_checked: true }], outreach_suppressions: [], email_unsubscribes: [] });

  it('previews by default, even with sending on', async () => {
    const admin = queue(true);
    mocks.admin = admin;
    for (const body of ['', 'not json', {}, { dryRun: true }]) expect(await (await post(outreach, body)).json()).toMatchObject({ outreach: { dryRun: true, wouldSend: 1, sent: 0 } });
    expect(brevo).not.toHaveBeenCalled();
    expect(admin.log.every((c) => c.op === 'select')).toBe(true);
  });

  it('a live call still sends nothing while either switch is off', async () => {
    mocks.admin = queue(false);
    expect(await (await post(outreach, { dryRun: false })).json()).toMatchObject({ outreach: { sent: 0, reason: expect.stringMatching(/switched off/) } });
    mocks.admin = queue(true);
    vi.stubEnv('OUTREACH_ENABLED', 'false');
    expect(await (await post(outreach, { dryRun: false })).json()).toMatchObject({ outreach: { sent: 0, reason: expect.stringMatching(/OUTREACH_ENABLED/) } });
    expect(brevo).not.toHaveBeenCalled();
  });

  it('the daily job treats dryRun=true as a preview too', async () => {
    mocks.admin = queue(true);
    const res = await daily(new Request('https://site.test/api/cron/daily?dryRun=true', { headers: { authorization: `Bearer ${CRON}` } }));
    expect(Object.keys(await res.json())).toEqual(['ok', 'outreach']);
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe('the regional price tables', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    const sql = readFileSync('supabase/migrations/20261217090000_regional_vendor_prices.sql', 'utf8');
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; alter default privileges in schema public grant all on tables to anon, authenticated, service_role;');
    await db.exec(sql);
    await db.exec(sql);
  }, 60_000);
  afterAll(() => db.close());

  const as = async (role: string, sql: string) => {
    await db.exec(`set role ${role}`);
    try {
      return (await db.query(sql)).rows;
    } catch (e) {
      return (e as Error).message;
    } finally {
      await db.exec('reset role');
    }
  };
  const insert = (cost: number) => `insert into public.regional_vendor_prices (item_code, region_code, vendor, unit_cost, unit, observed_at) values ('X', 'ON', 'V', ${cost}, 'ea', now())`;

  it('only the server can use them', async () => {
    for (const role of ['anon', 'authenticated']) {
      for (const sql of ['select * from public.regional_vendor_prices', insert(1), 'select * from public.regional_vendor_price_runs', 'insert into public.regional_vendor_price_runs (received, accepted) values (1, 1)']) {
        expect(await as(role, sql), `${role}: ${sql}`).toMatch(/permission denied/);
      }
    }
    expect(await as('service_role', insert(0))).toMatch(/check constraint/);
    expect(await as('service_role', insert(5))).toEqual([]);
    expect(await as('service_role', 'insert into public.regional_vendor_price_runs (received, accepted) values (1, 1)')).toEqual([]);
    const { rows } = await db.query(`select relrowsecurity from pg_class where relname in ('regional_vendor_prices', 'regional_vendor_price_runs')`);
    expect(rows).toEqual([{ relrowsecurity: true }, { relrowsecurity: true }]);
  });
});

describe('the saved n8n workflows', () => {
  type Node = { name: string; parameters: Record<string, unknown> };
  const load = (file: string) => {
    const raw = readFileSync(`n8n/${file}`, 'utf8');
    return { raw, nodes: (JSON.parse(raw) as { nodes: Node[] }).nodes };
  };
  const setting = (nodes: Node[], name: string) => (nodes.find((n) => n.name === 'Settings')!.parameters.assignments as { assignments: { name: string; value: unknown }[] }).assignments.find((a) => a.name === name)?.value;

  it('ship as dry runs with no secret in them', () => {
    for (const file of ['biweekly-regional-vendor-price-sync.json', 'scopeiron-outreach-engine.json']) {
      const { raw, nodes } = load(file);
      expect(setting(nodes, 'dryRun'), file).toBe(true);
      expect(raw).not.toMatch(/eyJ[A-Za-z0-9_-]{10}|Bearer [A-Za-z0-9]/);
    }
  });

  it('the price workflow names only real cost codes, and every pricing region', () => {
    const code = load('biweekly-regional-vendor-price-sync.json').nodes.find((n) => n.name === 'Build region and trade batches')!.parameters.jsCode as string;
    const items = JSON.parse(code.match(/const ITEMS = (\[.*\]);/)![1]) as [string, string, string, number][];
    const regions = JSON.parse(code.match(/const REGIONS = (\[.*\]);/)![1]) as [string, number][];
    for (const [itemCode, trade, unit, cost] of items) expect(getItem(itemCode), itemCode).toMatchObject({ trade, unit, unitCost: cost });
    expect(new Set(items.map((i) => i[1]))).toEqual(new Set(['electrical', 'plumbing', 'hvac', 'carpentry']));
    expect(regions).toEqual(REGIONS.map((r) => [r.code, r.materialFactor]));
  });
});

describe('vendor price provenance guards', () => {
  it('refuses future-dated and stale observations', () => {
    expect(checkVendorPrices([price({ observedAt: '2026-12-25T12:00:00Z' })]).rejected[0].reason).toMatch(/in the future/);
    expect(checkVendorPrices([price({ observedAt: '2026-10-01T12:00:00Z' })]).rejected[0].reason).toMatch(/stale limit/);
    expect(checkVendorPrices([price({ observedAt: '2026-11-20T12:00:00Z' })]).warnings.map((w) => w.message).join(' ')).toMatch(/days old/);
  });

  it('holds electrical distributors to electrical, and checks the source page host', () => {
    const plumbing = price({ itemCode: 'PEX-1/2', unit: 'ft', unitCost: referenceCost('PEX-1/2', 'ON-TORONTO')!, vendor: 'EECOL Electric' });
    expect(checkVendorPrices([plumbing]).rejected[0].reason).toMatch(/does not sell plumbing/);
    expect(checkVendorPrices([price({ vendor: 'Westburne' })]).accepted).toHaveLength(1);
    expect(checkVendorPrices([price({ vendor: 'RONA', sourceUrl: 'https://www.rona.ca/en/product' })]).accepted).toHaveLength(1);
    expect(checkVendorPrices([price({ vendor: 'RONA', sourceUrl: 'https://rona.example.com/x' })]).rejected[0].reason).toMatch(/does not prove/);
    expect(checkVendorPrices([price({ sourceUrl: 'http://example.com/x' })]).rejected).toHaveLength(1);
    expect(checkVendorPrices([price()]).warnings[0].message).toMatch(/No sourceUrl/);
    expect(checkVendorPrices([price({ extra: 1 })]).rejected).toHaveLength(1);
  });

  it('keeps the newest duplicate, not the last one in the batch', () => {
    const r = checkVendorPrices([
      price({ unitCost: ref * 1.1, observedAt: '2026-12-16T12:00:00Z' }),
      price({ unitCost: ref, observedAt: '2026-12-10T12:00:00Z' }),
    ]);
    expect(r.accepted.map((p) => p.unitCost)).toEqual([ref * 1.1]);
    expect(r.duplicates).toHaveLength(1);
  });

  it('never saves the baseline under another capitalisation, and strict runs write nothing on a bad row', async () => {
    expect((await post(sync, { dryRun: false, prices: [price({ vendor: 'ScopeIron Reference Baseline' })] })).status).toBe(400);
    expect(mocks.opened).toBe(0);
    const admin = fakeSupabase({});
    mocks.admin = admin;
    const res = await post(sync, { dryRun: false, strict: true, prices: [price(), price({ itemCode: 'NOPE' })] });
    expect(res.status).toBe(422);
    expect(admin.tables.regional_vendor_prices ?? []).toEqual([]);
  });

  it('does not write an older observation over a fresher saved price', async () => {
    const admin = fakeSupabase({
      regional_vendor_prices: [
        { item_code: 'PANEL-200A', region_code: 'ON-TORONTO', vendor: 'Test Supply', unit_cost: ref, unit: 'ea', observed_at: '2026-12-16T12:00:00Z' },
      ],
    });
    mocks.admin = admin;
    const res = await post(sync, { dryRun: false, prices: [price({ unitCost: ref * 1.1, observedAt: '2026-12-10T12:00:00Z' })] });
    const json = await res.json();
    expect(json).toMatchObject({ ok: true, written: 0 });
    expect(json.skipped).toHaveLength(1);
    expect(admin.tables.regional_vendor_prices).toHaveLength(1);
    expect(admin.tables.regional_vendor_prices[0].unit_cost).toBe(ref);
  });
});

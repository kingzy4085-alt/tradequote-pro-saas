// Closing a company account: the database function that deletes everything the company owns,
// tested as the real roles on PGlite; the steps before it (Stripe, stored files); and the route
// on the account page that runs them in order.
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';
import { bootDb, type TestDb } from './helpers/db';
import { rowCounts, seedCompany } from './helpers/seed-company';

const mocks = vi.hoisted(() => ({ server: null as unknown, stripe: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => null, createSupabaseServerClient: () => mocks.server }));
vi.mock('@/lib/billing', async (original) => ({ ...(await original<typeof import('@/lib/billing')>()), getStripe: () => mocks.stripe }));

import { POST as closeAccount } from '@/app/api/account/close/route';
import {
  BillingCancelError,
  COMPANY_FILE_BUCKETS,
  cancelCompanySubscriptions,
  knownAttachmentPaths,
  mayBillWithoutStripeIds,
  mayStillBill,
  needsStripeToClose,
  removeCompanyFiles,
} from '@/lib/company-closure';
import { JOB_PHOTO_LINK_SECONDS, jobPhotoProblem, sniffJobPhotoType } from '@/lib/daily-log';

const uid = (n: number) => `00000000-0000-4000-8000-0000000014${String(n).padStart(2, '0')}`;
const users = {
  ownerA: { id: uid(1), email: 'owner@alpha.ca' },
  adminA: { id: uid(2), email: 'admin@alpha.ca' },
  pmA: { id: uid(3), email: 'pm@alpha.ca' },
  foremanA: { id: uid(4), email: 'foreman@alpha.ca' },
  elecA: { id: uid(5), email: 'elec@alpha.ca' },
  ownerB: { id: uid(6), email: 'owner@bravo.ca' },
  pmB: { id: uid(7), email: 'pm@bravo.ca' },
  ownerC: { id: uid(8), email: 'owner@lapsed.ca' },
};
type U = keyof typeof users;

const CLOSE = 'select public.close_company($1)';

describe('close_company in the database', () => {
  let t: TestDb<U>;
  let alpha: string;
  let bravo: string;
  let lapsed: string;
  let bravoBefore: Record<string, number>;

  beforeAll(async () => {
    t = await bootDb(users);
    alpha = await t.createCompany('ownerA', 'Alpha Electric');
    bravo = await t.createCompany('ownerB', 'Bravo Power');
    lapsed = await t.createCompany('ownerC', 'Lapsed Co');
    await t.join('ownerA', 'adminA', 'admin');
    await t.join('ownerA', 'pmA', 'project_manager');
    await t.join('ownerA', 'foremanA', 'foreman');
    await t.join('ownerA', 'elecA', 'electrician');
    await t.join('ownerB', 'pmB', 'project_manager');
    await t.as('ownerA', `update public.companies set default_labour_rate = 100 where id = $1`, [alpha]);
    await seedCompany(t, { owner: 'ownerA', pm: 'pmA', foreman: 'foremanA', elec: 'elecA' });
    await seedCompany(t, { owner: 'ownerB', pm: 'pmB', foreman: 'pmB', elec: 'pmB' });
    bravoBefore = await rowCounts(t, bravo);
  }, 240_000);

  it('the seeded company really has rows in the tables that guard their own deletes', async () => {
    const counts = await rowCounts(t, alpha);
    for (const table of ['daily_logs', 'loto_permits', 'tailgate_logs', 'timecards', 'change_orders', 'invoices', 'receivables', 'proposal_shares', 'estimate_items', 'job_costing', 'job_cost_entries', 'assemblies', 'assembly_lines', 'alerts', 'invitations', 'company_users', 'ai_usage']) {
      expect(counts[table], table).toBeGreaterThan(0);
    }
    // A signed-in user cannot delete those records one by one
    expect(await t.fails('ownerA', `delete from public.daily_logs where signed_at is not null`)).toMatch(/signed/);
    expect(await t.fails('ownerA', `delete from public.loto_permits where status = 'Released'`)).toMatch(/signed/);
  });

  it('only the owner may close it: admins, project managers and crew are refused and nothing changes', async () => {
    for (const who of ['adminA', 'pmA', 'foremanA', 'elecA'] as const) {
      expect(await t.fails(who, CLOSE, ['Alpha Electric']), who).toMatch(/Only the owner/);
    }
    expect((await rowCounts(t, alpha)).companies).toBe(1);
  });

  it('visitors who are not signed in cannot call it at all', async () => {
    expect(await t.fails(null, CLOSE, ['Alpha Electric'])).toMatch(/permission denied/);
  });

  it('the owner has to type the exact company name: a wrong name, other capitals, extra spaces or nothing are refused', async () => {
    for (const typed of ['Alpha', 'alpha electric', 'ALPHA ELECTRIC', ' Alpha Electric', 'Alpha Electric ', 'Alpha  Electric', '', null]) {
      expect(await t.fails('ownerA', CLOSE, [typed]), String(typed)).toMatch(/exactly/);
    }
    expect((await rowCounts(t, alpha)).companies).toBe(1);
  });

  it("another company's owner cannot close this one by typing its name", async () => {
    expect(await t.fails('ownerB', CLOSE, ['Alpha Electric'])).toMatch(/exactly/);
    expect((await rowCounts(t, alpha)).companies).toBe(1);
    expect(await rowCounts(t, bravo)).toEqual(bravoBefore);
  });

  it('with the right name it deletes the company and every row it owned, signed and approved records included', async () => {
    const before = await rowCounts(t, alpha);
    await t.as('ownerA', CLOSE, ['Alpha Electric']);
    const after = await rowCounts(t, alpha);
    expect(Object.entries(after).filter(([, n]) => n > 0)).toEqual([]);
    // Rows that hang off company rows without a company_id of their own go too
    expect(await t.asSystem(`select 1 from public.alert_member_state s where not exists (select 1 from public.alerts a where a.id = s.alert_id)`)).toEqual([]);
    expect(Object.keys(before).length).toBeGreaterThan(50);
  });

  it('another company is untouched, row for row', async () => {
    expect(await rowCounts(t, bravo)).toEqual(bravoBefore);
    expect((await t.as<{ name: string }>('ownerB', 'select name from public.companies'))[0].name).toBe('Bravo Power');
  });

  it('the people stay as logins but no longer belong to a company, so they can start again', async () => {
    expect(await t.asSystem('select user_id from public.company_users where user_id = any($1)', [[users.ownerA.id, users.pmA.id, users.elecA.id]])).toEqual([]);
    expect((await t.asSystem('select id from auth.users where id = any($1)', [[users.ownerA.id, users.pmA.id]])).length).toBe(2);
    expect(await t.as('ownerA', 'select public.user_company_id() as id')).toEqual([{ id: null }]);
    expect(await t.fails('ownerA', CLOSE, ['Alpha Electric'])).toMatch(/Only the owner/);
    const [{ id }] = await t.as<{ id: string }>('ownerA', `select public.create_company('Alpha Electric 2', 'SK', 'Owner') as id`);
    expect(id).not.toBe(alpha);
  });

  it('a company whose trial has ended can still close its account', async () => {
    await t.setLapsed(lapsed, true);
    await t.as('ownerC', CLOSE, ['Lapsed Co']);
    expect((await rowCounts(t, lapsed)).companies).toBe(0);
  });

  it('runs as its definer with an empty search path, and only signed-in users may call it', async () => {
    const [fn] = await t.asSystem<{ secdef: boolean; config: string[]; anon: boolean; auth: boolean }>(
      `select p.prosecdef as secdef, p.proconfig as config, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth
       from pg_proc p where p.oid = 'public.close_company(text)'::regprocedure`
    );
    expect(fn).toEqual({ secdef: true, config: ['search_path=""'], anon: false, auth: true });
  });
});

// The steps before the delete --------------------------------------------------------------------

type Sub = { id: string; status: string; customer: string };

/** Just enough of Stripe's subscriptions API, paging like the real one. */
function fakeStripe(subs: Sub[], log: string[] = [], options: { failList?: boolean; failCancel?: boolean; failCancelId?: string; pageSize?: number } = {}) {
  const cancelled: { id: string; key?: string }[] = [];
  const stripe = {
    subscriptions: {
      list: async (params: { customer: string; limit: number; starting_after?: string }) => {
        log.push('stripe:list');
        if (options.failList) throw Object.assign(new Error('Stripe is down'), { type: 'StripeConnectionError' });
        if (!subs.some((s) => s.customer === params.customer) && params.customer === 'cus_deleted') throw Object.assign(new Error('No such customer'), { code: 'resource_missing' });
        const mine = subs.filter((s) => s.customer === params.customer);
        const start = params.starting_after ? mine.findIndex((s) => s.id === params.starting_after) + 1 : 0;
        const size = Math.min(params.limit, options.pageSize ?? params.limit);
        return { data: mine.slice(start, start + size), has_more: start + size < mine.length };
      },
      retrieve: async (id: string) => {
        log.push(`stripe:retrieve:${id}`);
        const sub = subs.find((s) => s.id === id);
        if (!sub) throw Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
        return sub;
      },
      cancel: async (id: string, _params: unknown, opts?: { idempotencyKey?: string }) => {
        log.push(`stripe:cancel:${id}`);
        if (options.failCancel || options.failCancelId === id) throw Object.assign(new Error('Stripe is down'), { type: 'StripeConnectionError' });
        cancelled.push({ id, key: opts?.idempotencyKey });
        const sub = subs.find((s) => s.id === id)!;
        sub.status = 'canceled';
        return sub;
      },
    },
  };
  return { stripe, cancelled };
}

/** Storage with folders, as Supabase lists them: a folder is an entry with no id. `protect` files can't be removed. */
function fakeStorage(files: Record<string, string[]>, log: string[] = [], options: { protect?: string[]; failList?: boolean } = {}) {
  const buckets = new Map(Object.entries(files).map(([bucket, paths]) => [bucket, new Set(paths)]));
  const listed: string[] = [];
  const storage = {
    from: (bucket: string) => {
      const objects = buckets.get(bucket) ?? buckets.set(bucket, new Set()).get(bucket)!;
      return {
        list: async (folder: string, opts: { limit: number; offset: number }) => {
          listed.push(`${bucket}:${folder}`);
          if (options.failList) return { data: null, error: { message: 'storage is down' } };
          const entries = new Map<string, { name: string; id: string | null }>();
          for (const path of objects) {
            if (!path.startsWith(`${folder}/`)) continue;
            const [name, ...rest] = path.slice(folder.length + 1).split('/');
            entries.set(name, { name, id: rest.length ? null : `id-${name}` });
          }
          const sorted = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
          return { data: sorted.slice(opts.offset, opts.offset + opts.limit), error: null };
        },
        remove: async (paths: string[]) => {
          log.push(`storage:remove:${bucket}`);
          const gone = paths.filter((p) => objects.has(p) && !options.protect?.includes(p));
          for (const p of gone) objects.delete(p);
          return { data: gone.map((name) => ({ name })), error: null };
        },
      };
    },
  };
  return { storage, buckets, listed };
}

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const billing = (over: Partial<{ subscription_status: string; stripe_customer_id: string | null; stripe_subscription_id: string | null }> = {}) => ({
  id: COMPANY_ID,
  subscription_status: 'active',
  stripe_customer_id: 'cus_1',
  stripe_subscription_id: 'sub_1',
  ...over,
});

describe('which companies Stripe may still charge', () => {
  it.each([
    ['active', null, true],
    ['past_due', null, true],
    ['trialing', null, false],
    ['trialing', 'sub_1', true],
    ['incomplete', 'sub_1', true],
    ['incomplete', null, false],
    ['canceled', 'sub_1', false],
    ['canceled', null, false],
  ])('%s with subscription %s: %s', (status, sub, expected) => {
    expect(mayStillBill({ subscription_status: status, stripe_subscription_id: sub })).toBe(expected);
  });
});

describe('cancelling the subscriptions', () => {
  it("cancels every subscription of the company's customer that has not ended, page by page, with an idempotency key", async () => {
    const subs = [
      { id: 'sub_1', status: 'active', customer: 'cus_1' },
      { id: 'sub_2', status: 'past_due', customer: 'cus_1' },
      { id: 'sub_3', status: 'canceled', customer: 'cus_1' },
      { id: 'sub_4', status: 'incomplete', customer: 'cus_1' },
      { id: 'sub_5', status: 'incomplete_expired', customer: 'cus_1' },
      { id: 'sub_9', status: 'active', customer: 'cus_other' },
    ];
    const { stripe, cancelled } = fakeStripe(subs, [], { pageSize: 2 });
    expect(await cancelCompanySubscriptions(stripe as never, billing())).toEqual(['sub_1', 'sub_2', 'sub_4']);
    expect(cancelled).toEqual([
      { id: 'sub_1', key: `close-company:${COMPANY_ID}:sub_1` },
      { id: 'sub_2', key: `close-company:${COMPANY_ID}:sub_2` },
      { id: 'sub_4', key: `close-company:${COMPANY_ID}:sub_4` },
    ]);
    expect(subs.find((s) => s.id === 'sub_9')!.status).toBe('active');
  });

  it('also cancels the subscription on the company row, but never one that belongs to another customer', async () => {
    const mine = fakeStripe([{ id: 'sub_1', status: 'active', customer: 'cus_1' }]);
    expect(await cancelCompanySubscriptions(mine.stripe as never, billing({ stripe_customer_id: null }))).toEqual(['sub_1']);
    const theirs = fakeStripe([{ id: 'sub_1', status: 'active', customer: 'cus_other' }]);
    expect(await cancelCompanySubscriptions(theirs.stripe as never, billing())).toEqual([]);
    expect(theirs.cancelled).toEqual([]);
  });

  it('a subscription or customer Stripe no longer has is nothing to cancel', async () => {
    const { stripe, cancelled } = fakeStripe([]);
    expect(await cancelCompanySubscriptions(stripe as never, billing({ stripe_customer_id: 'cus_deleted', stripe_subscription_id: 'sub_gone' }))).toEqual([]);
    expect(cancelled).toEqual([]);
  });

  it('an outage is thrown, so closing stops before anything is deleted', async () => {
    await expect(cancelCompanySubscriptions(fakeStripe([], [], { failList: true }).stripe as never, billing())).rejects.toThrow(/down/);
    await expect(cancelCompanySubscriptions(fakeStripe([{ id: 'sub_1', status: 'active', customer: 'cus_1' }], [], { failCancel: true }).stripe as never, billing())).rejects.toThrow(/down/);
  });
});

describe('removing the stored files', () => {
  const photos = [`${COMPANY_ID}/daily-logs/log-1/a.jpg`, `${COMPANY_ID}/daily-logs/log-1/b.jpg`, `${COMPANY_ID}/daily-logs/log-2/c.jpg`, `${COMPANY_ID}/loto-permits/permit-1/d.jpg`];
  const theirs = [`${OTHER_ID}/daily-logs/log-9/z.jpg`];

  it('finds every file in every folder of all three buckets, removes what storage allows and reports the rest', async () => {
    const attachment = `${COMPANY_ID}/documents/doc-1/spec.pdf`;
    const { storage, buckets } = fakeStorage(
      {
        'job-photos': [...photos, ...theirs],
        attachments: [attachment, `${OTHER_ID}/documents/doc-9/theirs.pdf`],
        'company-logos': [`${COMPANY_ID}/logo-1.png`, `${OTHER_ID}/logo-2.png`],
      },
      [],
      { protect: [`${COMPANY_ID}/daily-logs/log-2/c.jpg`] }
    );
    const result = await removeCompanyFiles({ storage } as never, COMPANY_ID);
    expect(result).toEqual({
      removed: 5,
      left: [`${COMPANY_ID}/daily-logs/log-2/c.jpg`],
      leftByBucket: { 'job-photos': [`${COMPANY_ID}/daily-logs/log-2/c.jpg`] },
      complete: true,
    });
    expect([...buckets.get('job-photos')!].sort()).toEqual([`${COMPANY_ID}/daily-logs/log-2/c.jpg`, ...theirs].sort());
    expect([...buckets.get('attachments')!]).toEqual([`${OTHER_ID}/documents/doc-9/theirs.pdf`]);
    expect([...buckets.get('company-logos')!]).toEqual([`${OTHER_ID}/logo-2.png`]);
    expect(COMPANY_FILE_BUCKETS).toEqual(['job-photos', 'attachments', 'company-logos']);
  });

  it('covers every storage bucket the migrations create, so a new bucket cannot be silently left behind', () => {
    const created = new Set<string>();
    for (const file of readdirSync('supabase/migrations')) {
      const sql = readFileSync(`supabase/migrations/${file}`, 'utf8');
      for (const match of sql.matchAll(/insert into storage\.buckets[\s\S]{0,300}?values \('([^']+)'/g)) created.add(match[1]);
    }
    expect([...created].sort()).toEqual([...COMPANY_FILE_BUCKETS].sort());
  });

  it('reads past the first thousand files in a folder and removes them in batches', async () => {
    const many = Array.from({ length: 1201 }, (_, i) => `${COMPANY_ID}/daily-logs/log-1/${String(i).padStart(5, '0')}.jpg`);
    const log: string[] = [];
    const { storage, buckets } = fakeStorage({ 'job-photos': many }, log);
    expect(await removeCompanyFiles({ storage } as never, COMPANY_ID)).toEqual({ removed: 1201, left: [], leftByBucket: {}, complete: true });
    expect(buckets.get('job-photos')!.size).toBe(0);
    expect(log.filter((l) => l === 'storage:remove:job-photos')).toHaveLength(3);
  });

  it('says so when a folder could not be listed or time ran out, instead of claiming it is clean', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = fakeStorage({ 'job-photos': photos }, [], { failList: true });
    expect(await removeCompanyFiles({ storage: down.storage } as never, COMPANY_ID)).toEqual({ removed: 0, left: [], leftByBucket: {}, complete: false });
    const slow = fakeStorage({ 'job-photos': photos });
    expect((await removeCompanyFiles({ storage: slow.storage } as never, COMPANY_ID, { timeLimitMs: -1 })).complete).toBe(false);
    vi.restoreAllMocks();
  });
});

// The route on the account page ------------------------------------------------------------------

const USER = { id: 'user-1', email: 'owner@alpha.ca' };
const ACTIVE = { id: COMPANY_ID, name: 'Alpha Electric', province: 'SK', subscription_status: 'active', trial_ends_at: '2020-01-01T00:00:00Z', current_period_end: null };

function signedIn(
  options: {
    role?: string;
    company?: typeof ACTIVE;
    ids?: { stripe_customer_id: string | null; stripe_subscription_id: string | null };
    closeError?: { code?: string; message: string };
    files?: Record<string, string[]>;
    protect?: string[];
    attachmentPaths?: string[];
    failAttachmentRead?: boolean;
    failStorageList?: boolean;
  } = {}
) {
  const log: string[] = [];
  const company = options.company ?? ACTIVE;
  const fake = fakeSupabase(
    {
      company_users: [{ user_id: USER.id, role: options.role ?? 'owner', company }],
      companies: [{ id: company.id, name: company.name }],
      record_attachments: (options.attachmentPaths ?? []).map((path) => ({ company_id: company.id, path })),
    },
    {
      failOn: ({ table }) => (options.failAttachmentRead && table === 'record_attachments' ? { message: 'db is down' } : null),
      rpc: (name, args) => {
        log.push(`rpc:${name}`);
        if (name === 'company_billing_ids') return { data: options.ids ?? { stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' }, error: null };
        if (name === 'close_company') return { data: null, error: options.closeError ?? (args.p_confirm_name === company.name ? null : { code: '22023', message: 'Type the company name exactly as it is shown to confirm.' }) };
        return { data: null, error: null };
      },
    }
  );
  const { storage, buckets } = fakeStorage(options.files ?? {}, log, { protect: options.protect, failList: options.failStorageList });
  const signOut = vi.fn(async () => {
    log.push('auth:signOut');
    return { error: null };
  });
  mocks.server = Object.assign(fake, { storage, auth: { getUser: async () => ({ data: { user: USER }, error: null }), signOut } });
  return { log, buckets, signOut };
}

const close = (confirm_name: unknown = 'Alpha Electric') => closeAccount(new Request('https://app.test/api/account/close', { method: 'POST', body: JSON.stringify({ confirm_name }) }));

describe('POST /api/account/close', () => {
  let subs: Sub[];
  let log: string[];

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_value');
    subs = [
      { id: 'sub_1', status: 'active', customer: 'cus_1' },
      { id: 'sub_2', status: 'canceled', customer: 'cus_1' },
    ];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const useStripe = (options: Parameters<typeof fakeStripe>[2] = {}) => {
    const fake = fakeStripe(subs, log, options);
    mocks.stripe = fake.stripe;
    return fake;
  };

  it('is for the owner alone: an admin and crew are refused before anything happens', async () => {
    for (const role of ['admin', 'project_manager', 'electrician']) {
      ({ log } = signedIn({ role }));
      const { cancelled } = useStripe();
      expect((await close()).status, role).toBe(403);
      expect(cancelled).toEqual([]);
      expect(log).toEqual([]);
    }
  });

  it('a name that is not exactly the company name stops it before Stripe, storage or the database', async () => {
    for (const typed of ['alpha electric', 'Alpha Electric ', 'Alpha', '', 42, null]) {
      ({ log } = signedIn({ files: { 'job-photos': [`${COMPANY_ID}/daily-logs/l/a.jpg`] } }));
      const { cancelled } = useStripe();
      const res = await close(typed);
      expect(res.status, String(typed)).toBe(400);
      expect((await res.json()).error).toMatch(/exactly/);
      expect(cancelled).toEqual([]);
      expect(log.filter((l) => !l.startsWith('rpc:company_billing_ids'))).toEqual([]);
    }
  });

  it('cancels the subscription first, then removes the files, then deletes the company, then signs the owner out', async () => {
    let buckets: Map<string, Set<string>>;
    const attachment = `${COMPANY_ID}/documents/doc-1/spec.pdf`;
    ({ log, buckets } = signedIn({
      files: {
        'job-photos': [`${COMPANY_ID}/daily-logs/l/a.jpg`, `${OTHER_ID}/daily-logs/x/b.jpg`],
        attachments: [attachment, `${OTHER_ID}/documents/doc-9/theirs.pdf`],
        'company-logos': [`${COMPANY_ID}/logo-1.png`],
      },
      attachmentPaths: [attachment],
    }));
    const { cancelled } = useStripe();
    const res = await close();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ closed: true, subscriptions_cancelled: 1, files_removed: 3, files_left: 0, files_left_by_bucket: {}, files_checked: true });
    expect(cancelled.map((c) => c.id)).toEqual(['sub_1']);
    const steps = log.filter((l) => /^(stripe:cancel|storage:remove|rpc:close_company|auth:signOut)/.test(l));
    expect(steps).toEqual(['stripe:cancel:sub_1', 'storage:remove:job-photos', 'storage:remove:attachments', 'storage:remove:company-logos', 'rpc:close_company', 'auth:signOut']);
    // Another company's files are never touched
    expect([...buckets.get('job-photos')!]).toEqual([`${OTHER_ID}/daily-logs/x/b.jpg`]);
    expect([...buckets.get('attachments')!]).toEqual([`${OTHER_ID}/documents/doc-9/theirs.pdf`]);
  });

  it('when Stripe cannot cancel, nothing is deleted and the owner is told to try again', async () => {
    ({ log } = signedIn({ files: { 'job-photos': [`${COMPANY_ID}/daily-logs/l/a.jpg`] } }));
    useStripe({ failCancel: true });
    const res = await close();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/nothing was deleted/);
    expect(log.some((l) => l.startsWith('storage:remove') || l === 'rpc:close_company' || l === 'auth:signOut')).toBe(false);
  });

  it('refuses, with a clear message, to leave a paying subscription behind when Stripe is not set up here', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    ({ log } = signedIn());
    const res = await close();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/still has a subscription[\s\S]*Nothing was deleted/);
    expect(log).not.toContain('rpc:close_company');
  });

  it('a company on its free trial, with no subscription, closes without Stripe', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    ({ log } = signedIn({ company: { ...ACTIVE, subscription_status: 'trialing', trial_ends_at: '2099-01-01T00:00:00Z' }, ids: { stripe_customer_id: null, stripe_subscription_id: null } }));
    const res = await close();
    expect(res.status).toBe(200);
    expect((await res.json()).data.subscriptions_cancelled).toBe(0);
    expect(log).toContain('rpc:close_company');
  });

  it('a company whose trial has ended can still close its account', async () => {
    ({ log } = signedIn({ company: { ...ACTIVE, subscription_status: 'trialing', trial_ends_at: '2020-01-01T00:00:00Z' }, ids: { stripe_customer_id: null, stripe_subscription_id: null } }));
    useStripe();
    expect((await close()).status).toBe(200);
    expect(log).toContain('rpc:close_company');
  });

  it('reports the files the storage rules kept, and still closes', async () => {
    const kept = `${COMPANY_ID}/daily-logs/signed-log/a.jpg`;
    ({ log } = signedIn({ files: { 'job-photos': [kept, `${COMPANY_ID}/daily-logs/open-log/b.jpg`] }, protect: [kept] }));
    useStripe();
    const res = await close();
    expect((await res.json()).data).toMatchObject({ files_removed: 1, files_left: 1, files_checked: true });
    expect(log).toContain('rpc:close_company');
  });

  it('if the database cannot delete the company the owner hears that billing has stopped, and stays signed in', async () => {
    ({ log } = signedIn({ closeError: { code: 'XX000', message: 'internal' } }));
    useStripe();
    const res = await close();
    expect(res.status).toBe(500);
    const { error } = await res.json();
    expect(error).toMatch(/subscription was cancelled/);
    expect(error).not.toMatch(/internal/);
    expect(log).not.toContain('auth:signOut');
  });

  it('a refusal from the database is passed on in plain words', async () => {
    ({ log } = signedIn({ closeError: { code: '42501', message: 'Only the owner can close the company account.' } }));
    useStripe();
    expect((await close()).status).toBe(403);
  });
});

// Fail-closed billing, partial failure and retry --------------------------------------------------

describe('when closure must not proceed without Stripe', () => {
  it.each([
    // status, customer, subscription, needsStripe, mayBillWithoutIds
    ['active', 'cus_1', 'sub_1', true, false],
    ['active', null, null, true, true],
    ['past_due', null, null, true, true],
    ['canceled', 'cus_1', 'sub_1', true, false], // another live subscription may sit on the customer
    ['canceled', null, 'sub_1', false, false],
    ['trialing', null, null, false, false],
    ['trialing', 'cus_1', null, true, false],
    ['incomplete', null, 'sub_1', true, false],
  ])('%s customer=%s subscription=%s: needsStripe=%s noIds=%s', (status, customer, sub, needs, noIds) => {
    const company = billing({ subscription_status: status, stripe_customer_id: customer, stripe_subscription_id: sub });
    expect(needsStripeToClose(company)).toBe(needs);
    expect(mayBillWithoutStripeIds(company)).toBe(noIds);
  });

  it('a partial cancellation reports what already ended, and a retry only cancels the rest', async () => {
    const subs = [
      { id: 'sub_1', status: 'active', customer: 'cus_1' },
      { id: 'sub_2', status: 'active', customer: 'cus_1' },
    ];
    const first = fakeStripe(subs, [], { failCancelId: 'sub_2' });
    const err = await cancelCompanySubscriptions(first.stripe as never, billing()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BillingCancelError);
    expect((err as BillingCancelError).cancelled).toEqual(['sub_1']);
    // Retry with Stripe back: sub_1 has ended, so only sub_2 is asked again
    const second = fakeStripe(subs);
    expect(await cancelCompanySubscriptions(second.stripe as never, billing())).toEqual(['sub_2']);
    expect(second.cancelled.map((c) => c.id)).toEqual(['sub_2']);
  });
});

describe('attachment paths from the database', () => {
  const stub = (pages: ({ data: { path: string }[] | null; error: { message: string } | null })[]) => {
    let call = 0;
    return {
      from: () => {
        const builder = {
          select: () => builder,
          eq: () => builder,
          order: () => builder,
          range: async () => pages[Math.min(call++, pages.length - 1)],
        };
        return builder;
      },
    };
  };

  it('pages through every recorded path and drops any outside the company folder', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ path: `${COMPANY_ID}/documents/d/${i}.pdf` }));
    const paths = await knownAttachmentPaths(
      stub([
        { data: full, error: null },
        { data: [{ path: `${COMPANY_ID}/documents/d/last.pdf` }, { path: `${OTHER_ID}/documents/d/theirs.pdf` }], error: null },
      ]) as never,
      COMPANY_ID
    );
    expect(paths).toHaveLength(1001);
    expect(paths).not.toContain(`${OTHER_ID}/documents/d/theirs.pdf`);
  });

  it('throws on a read failure, so closure stops before Stripe', async () => {
    await expect(knownAttachmentPaths(stub([{ data: null, error: { message: 'down' } }]) as never, COMPANY_ID)).rejects.toThrow(/down/);
  });

  it('removes a recorded attachment the storage listing cannot see, and never verifies an attachment away', async () => {
    const hidden = `${COMPANY_ID}/documents/gone-record/spec.pdf`;
    const stuck = `${COMPANY_ID}/site-vault/vault-1/keys.pdf`;
    // The attachments read policy hides both from listing; remove works for one, not the other.
    const storage = {
      from: (bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async (paths: string[]) => ({ data: bucket === 'attachments' ? paths.filter((p) => p === hidden).map((name) => ({ name })) : [], error: null }),
      }),
    };
    const result = await removeCompanyFiles({ storage } as never, COMPANY_ID, { knownPaths: { attachments: [hidden, stuck, `${OTHER_ID}/documents/x/theirs.pdf`] } });
    expect(result.removed).toBe(1);
    // Not listed and not removed still counts as left: listing cannot prove an attachment is gone
    expect(result.left).toEqual([stuck]);
    expect(result.leftByBucket).toEqual({ attachments: [stuck] });
    expect(result.complete).toBe(true);
  });

  it('a job photo another tab already removed is verified gone, not reported left', async () => {
    const photo = `${COMPANY_ID}/daily-logs/log-1/a.jpg`;
    let lists = 0;
    const storage = {
      from: (bucket: string) => ({
        list: async (folder: string) => {
          lists += 1;
          // First listing finds the folder tree; the verification listing finds it empty
          if (bucket !== 'job-photos') return { data: [], error: null };
          if (folder === COMPANY_ID) return { data: [{ name: 'daily-logs', id: null }], error: null };
          if (folder === `${COMPANY_ID}/daily-logs`) return { data: [{ name: 'log-1', id: null }], error: null };
          return { data: lists <= 3 ? [{ name: 'a.jpg', id: 'id-a' }] : [], error: null };
        },
        remove: async () => ({ data: [], error: null }),
      }),
    };
    const result = await removeCompanyFiles({ storage } as never, COMPANY_ID);
    expect(photo).toContain('a.jpg');
    expect(result).toEqual({ removed: 0, left: [], leftByBucket: {}, complete: true });
  });
});

describe('job photo bytes and signed links', () => {
  const head = (...bytes: number[]) => new Uint8Array([...bytes, ...Array(16).fill(0)].slice(0, 16));
  const ftyp = (brand: string) => new Uint8Array([0, 0, 0, 24, ...[...'ftyp'].map((c) => c.charCodeAt(0)), ...[...brand].map((c) => c.charCodeAt(0)), 0, 0, 0, 0]);

  it('recognises the four bucket types from their first bytes', () => {
    expect(sniffJobPhotoType(head(0xff, 0xd8, 0xff, 0xe0))).toEqual({ contentType: 'image/jpeg', ext: 'jpg' });
    expect(sniffJobPhotoType(head(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toEqual({ contentType: 'image/png', ext: 'png' });
    expect(sniffJobPhotoType(new Uint8Array([...'RIFF\x24\x00\x00\x00WEBP'].map((c) => c.charCodeAt(0))))).toEqual({ contentType: 'image/webp', ext: 'webp' });
    expect(sniffJobPhotoType(ftyp('heic'))).toEqual({ contentType: 'image/heic', ext: 'heic' });
    expect(sniffJobPhotoType(ftyp('mif1'))).toEqual({ contentType: 'image/heic', ext: 'heic' });
  });

  it('refuses mislabelled files: HTML or a video named .jpg, an empty file, and anything over 10 MB', () => {
    expect(sniffJobPhotoType(new Uint8Array([...'<!DOCTYPE html>'].map((c) => c.charCodeAt(0))))).toBeNull();
    expect(sniffJobPhotoType(ftyp('isom'))).toBeNull(); // an MP4, not a photo
    expect(jobPhotoProblem(0, head(0xff, 0xd8, 0xff))).toEqual({ problem: expect.stringMatching(/empty/) });
    expect(jobPhotoProblem(10 * 1024 * 1024 + 1, head(0xff, 0xd8, 0xff))).toEqual({ problem: expect.stringMatching(/10 MB/) });
    expect(jobPhotoProblem(1234, head(0xff, 0xd8, 0xff))).toEqual({ type: { contentType: 'image/jpeg', ext: 'jpg' } });
  });

  it('signed photo links live ten minutes at every call site, never an hour', () => {
    expect(JOB_PHOTO_LINK_SECONDS).toBe(600);
    for (const file of ['app/(app)/daily-logs/[id]/daily-log-editor.tsx', 'components/record-editor.tsx', 'app/print/record/[module]/[id]/page.tsx']) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).toContain('createSignedUrls(');
      expect(source, file).toContain('JOB_PHOTO_LINK_SECONDS');
      expect(source, file).not.toMatch(/createSignedUrls\([^)]*3600/);
    }
  });
});

describe('POST /api/account/close: fail-closed paths', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_value');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('a canceled row with a Stripe customer still needs Stripe: another subscription may be live on it', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    const { log } = signedIn({ company: { ...ACTIVE, subscription_status: 'canceled' }, ids: { stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' } });
    const res = await close();
    expect(res.status).toBe(409);
    expect(log).not.toContain('rpc:close_company');
  });

  it('an active subscription with no Stripe ids to cancel by is refused, even with Stripe connected', async () => {
    const { log } = signedIn({ ids: { stripe_customer_id: null, stripe_subscription_id: null } });
    mocks.stripe = fakeStripe([]).stripe;
    const res = await close();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/no billing details[\s\S]*Nothing was deleted/);
    expect(log).not.toContain('rpc:close_company');
  });

  it('if the attachment list cannot be read, nothing is cancelled or deleted', async () => {
    const { log } = signedIn({ failAttachmentRead: true, files: { 'job-photos': [`${COMPANY_ID}/daily-logs/l/a.jpg`] } });
    const fake = fakeStripe([{ id: 'sub_1', status: 'active', customer: 'cus_1' }], log);
    mocks.stripe = fake.stripe;
    const res = await close();
    expect(res.status).toBe(503);
    expect(fake.cancelled).toEqual([]);
    expect(log.some((l) => l.startsWith('storage:remove') || l === 'rpc:close_company')).toBe(false);
  });

  it('if stored files cannot all be checked, closure stops for a retry instead of orphaning them', async () => {
    const { log } = signedIn({ failStorageList: true, files: { 'job-photos': [`${COMPANY_ID}/daily-logs/l/a.jpg`] } });
    const fake = fakeStripe([{ id: 'sub_1', status: 'active', customer: 'cus_1' }], log);
    mocks.stripe = fake.stripe;
    const res = await close();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/subscription was cancelled[\s\S]*not closed[\s\S]*Try again/);
    expect(log).not.toContain('rpc:close_company');
    expect(log).not.toContain('auth:signOut');
  });

  it('a partial Stripe cancellation says what already ended and that nothing was deleted', async () => {
    const { log } = signedIn();
    const fake = fakeStripe(
      [
        { id: 'sub_1', status: 'active', customer: 'cus_1' },
        { id: 'sub_2', status: 'active', customer: 'cus_1' },
      ],
      log,
      { failCancelId: 'sub_2' }
    );
    mocks.stripe = fake.stripe;
    const res = await close();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/1 subscription was cancelled[\s\S]*nothing was deleted/);
    expect(log).not.toContain('rpc:close_company');
  });
});

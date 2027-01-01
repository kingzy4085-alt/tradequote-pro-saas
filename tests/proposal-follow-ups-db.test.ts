// What the database itself enforces for proposal reminders, and one proposal followed from the Email
// button to the stop link with the real tables underneath. The rules about dates are in
// tests/proposal-follow-ups.test.ts.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootDb, type TestDb } from './helpers/db';

const mocks = vi.hoisted(() => ({ admin: null as unknown, send: vi.fn(), require: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin, createSupabaseServerClient: () => null }));
vi.mock('@/lib/email', async (original) => ({ ...(await original<typeof import('@/lib/email')>()), sendEmail: mocks.send }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), requireApi: mocks.require }));

import { GET as runJob } from '@/app/api/cron/proposal-follow-ups/route';
import { POST as stop } from '@/app/api/email/stop-reminders/route';
import { POST as emailProposal } from '@/app/api/proposals/[id]/email/route';
import { PATCH as pause } from '@/app/api/proposals/[id]/follow-up/route';
import { GET as shareState } from '@/app/api/proposals/[id]/share/route';
import { hashPortalToken, newPortalToken } from '@/lib/portal';

const uid = (n: number) => `00000000-0000-4000-8000-0000000027${String(n).padStart(2, '0')}`;
const users = {
  ownerA: { id: uid(1), email: 'owner@alpha.ca' },
  pmA: { id: uid(2), email: 'pm@alpha.ca' },
  foremanA: { id: uid(3), email: 'foreman@alpha.ca' },
  ownerB: { id: uid(4), email: 'owner@bravo.ca' },
};
type U = keyof typeof users;
type Row = Record<string, unknown>;

const SETTINGS = { CRON_SECRET: 'c'.repeat(40), UNSUBSCRIBE_SECRET: 'u'.repeat(40), BREVO_API_KEY: 'test_key', EMAIL_FROM: 'Scope Iron <no-reply@example.ca>', EMAIL_REPLY_TO: 'help@example.ca', BUSINESS_NAME: 'Scope Iron', BUSINESS_MAILING_ADDRESS: 'PO Box 1, Regina SK', NEXT_PUBLIC_SITE_URL: 'https://app.example.ca' };

let t: TestDb<U>;
let alpha: string;
let bravo: string;

/** The supabase-js calls these routes make, answered by the real database as a signed-in user, or as the server when `who` is null. */
function clientAs(who: U | null) {
  const query = (sql: string, params: unknown[]) => (who ? t.as<Row>(who, sql, params) : t.asService<Row>(sql, params));
  const answer = async (work: () => Promise<unknown>) => {
    try {
      return { data: await work(), error: null };
    } catch (e) {
      return { data: null, error: { code: (e as { code?: string }).code, message: (e as Error).message } };
    }
  };
  const plain = (rows: Row[]) => JSON.parse(JSON.stringify(rows)) as Row[];
  return {
    from(table: string) {
      const params: unknown[] = [];
      const where: string[] = [];
      let order = '';
      let limit = '';
      let columns = '*';
      let write = '';
      let returning = false;
      let single = false;
      const bind = (v: unknown) => `$${params.push(v)}`;
      const filter = (sql: string) => (where.push(sql), builder);
      const builder = {
        select(c: string) {
          columns = c;
          returning = !!write;
          return builder;
        },
        update(v: Row) {
          write = `update public.${table} set ${Object.entries(v).map(([k, value]) => `${k} = ${bind(value)}`).join(', ')}`;
          return builder;
        },
        insert(v: Row) {
          write = `insert into public.${table} (${Object.keys(v).join(', ')}) values (${Object.values(v).map(bind).join(', ')})`;
          return builder;
        },
        eq: (c: string, v: unknown) => filter(`${c} = ${bind(v)}`),
        gt: (c: string, v: unknown) => filter(`${c} > ${bind(v)}`),
        is: (c: string) => filter(`${c} is null`),
        ilike: (c: string, v: unknown) => filter(`${c} ilike ${bind(v)}`),
        in: (c: string, v: unknown[]) => filter(`${c}::text = any(${bind(v)}::text[])`),
        order(c: string, o?: { ascending?: boolean }) {
          order = ` order by ${c}${o?.ascending === false ? ' desc' : ''}`;
          return builder;
        },
        limit(n: number) {
          limit = ` limit ${n}`;
          return builder;
        },
        maybeSingle() {
          single = true;
          return builder;
        },
        then<T>(resolve: (r: unknown) => T) {
          const conditions = where.length ? ` where ${where.join(' and ')}` : '';
          const sql = write ? `${write}${conditions}${returning ? ` returning ${columns}` : ''}` : `select ${columns} from public.${table}${conditions}${order}${limit}`;
          return answer(async () => {
            const rows = plain(await query(sql, params));
            return single ? (rows[0] ?? null) : rows;
          }).then(resolve);
        },
      };
      return builder;
    },
    rpc: (name: string, args: Row = {}) =>
      answer(async () => {
        const keys = Object.keys(args);
        const [found] = await query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`, Object.values(args));
        return found?.v ?? null;
      }),
  };
}

const signIn = (who: U) => mocks.require.mockResolvedValue({ supabase: clientAs(who), user: users[who], company: { id: alpha, name: 'Alpha Electric', province: 'SK' }, role: 'project_manager', canWrite: true });

async function newProposal(owner: U, title = 'Panel upgrade'): Promise<string> {
  const [p] = await t.as<{ id: string }>(owner, `insert into public.proposals (company_id, title, client_name, status) values (public.user_company_id(), $1, 'Dana', 'Sent') returning id`, [title]);
  return p.id;
}
/** Makes a live link and plans its reminders, as the routes do. Returns the link's hash. */
async function emailed(who: U, proposal: string, recipient = 'dana@client.ca'): Promise<string> {
  const hash = hashPortalToken(newPortalToken());
  await t.as(who, 'select public.create_proposal_share($1, $2)', [proposal, hash]);
  await t.as(who, 'select public.start_proposal_follow_up($1, $2, $3, $4)', [hash, recipient, newPortalToken(), 'office@alpha.ca']);
  return hash;
}
const planned = (proposal: string) => t.asSystem<Row>('select * from public.proposal_follow_ups where proposal_id = $1 order by started_at', [proposal]);

beforeAll(async () => {
  t = await bootDb(users);
  alpha = await t.createCompany('ownerA', 'Alpha Electric');
  bravo = await t.createCompany('ownerB', 'Bravo Power');
  await t.join('ownerA', 'pmA', 'project_manager');
  await t.join('ownerA', 'foremanA', 'foreman');
}, 120_000);

describe('the database rules', () => {
  it('reminders are on for every company, and only an owner or admin of that company can turn them off', async () => {
    const setting = async () => (await t.asSystem<Row>('select proposal_reminders as v from public.companies where id = $1', [alpha]))[0].v;
    expect(await setting()).toBe(true);
    for (const who of ['pmA', 'foremanA', 'ownerB'] as const) {
      await t.as(who, 'update public.companies set proposal_reminders = false where id = $1', [alpha]).catch(() => {});
      expect(await setting(), who).toBe(true);
    }
    await t.as('ownerA', 'update public.companies set proposal_reminders = false where id = $1', [alpha]);
    expect(await setting()).toBe(false);
    await t.as('ownerA', 'update public.companies set proposal_reminders = true where id = $1', [alpha]);
    expect(await t.as('foremanA', 'select proposal_reminders from public.companies')).toEqual([{ proposal_reminders: true }]);
  });

  it('another company and lower ranks see none of it, and nobody signed in can read the seed', async () => {
    const proposal = await newProposal('pmA');
    await emailed('pmA', proposal);
    const see = 'select share_id, recipient, paused_at from public.proposal_follow_ups where proposal_id = $1';
    expect(await t.as('pmA', see, [proposal])).toHaveLength(1);
    expect(await t.as('ownerB', see, [proposal])).toEqual([]);
    expect(await t.as('foremanA', see, [proposal])).toEqual([]);
    expect(await t.fails('ownerA', 'select link_seed from public.proposal_follow_ups')).toMatch(/permission denied/);
    expect(await t.fails(null, 'select share_id from public.proposal_follow_ups')).toMatch(/permission denied/);
    for (const who of ['ownerA', null] as const) expect(await t.fails(who, 'select email from public.proposal_reminder_opt_outs')).toMatch(/permission denied/);
  });

  it('a person can pause their own company’s reminders and change nothing else', async () => {
    const proposal = await newProposal('pmA');
    await emailed('pmA', proposal);
    const pauseIt = 'update public.proposal_follow_ups set paused_at = now() where proposal_id = $1 returning share_id';
    for (const who of ['ownerB', 'foremanA'] as const) expect(await t.as(who, pauseIt, [proposal]), who).toEqual([]);
    for (const set of [`recipient = 'x@y.ca'`, `started_at = now()`, `company_id = '${bravo}'`, `stopped_reason = null`, `day2_claimed_at = null`]) expect(await t.fails('ownerA', `update public.proposal_follow_ups set ${set} where proposal_id = $1`, [proposal]), set).toMatch(/permission denied/);
    expect(await t.fails('ownerA', 'delete from public.proposal_follow_ups where proposal_id = $1', [proposal])).toMatch(/permission denied/);
    await t.setLapsed(alpha, true);
    expect(await t.as('pmA', pauseIt, [proposal])).toEqual([]);
    await t.setLapsed(alpha, false);
    expect(await t.as('pmA', pauseIt, [proposal])).toHaveLength(1);
  });

  it('reminders can be planned only by someone who may send the proposal, for a live link of their own company', async () => {
    const proposal = await newProposal('pmA');
    const hash = hashPortalToken(newPortalToken());
    await t.as('pmA', 'select public.create_proposal_share($1, $2)', [proposal, hash]);
    const plan = 'select public.start_proposal_follow_up($1, $2, $3)';
    const args = [hash, 'dana@client.ca', newPortalToken()];
    expect(await t.fails('ownerB', plan, args)).toMatch(/Link not found/);
    expect(await t.fails('foremanA', plan, args)).toMatch(/permission/);
    expect(await t.fails(null, plan, args)).toMatch(/permission denied/);
    await t.setLapsed(alpha, true);
    expect(await t.fails('pmA', plan, args)).toMatch(/permission/);
    await t.setLapsed(alpha, false);
    await t.as('pmA', 'select public.revoke_proposal_share($1)', [proposal]);
    expect(await t.fails('pmA', plan, args)).toMatch(/Link not found/);
    expect(await planned(proposal)).toEqual([]);
  });

  it('a pause carries over when the proposal is emailed again, and deleting the proposal deletes its rows', async () => {
    const proposal = await newProposal('pmA');
    await emailed('pmA', proposal);
    await t.as('pmA', 'update public.proposal_follow_ups set paused_at = now() where proposal_id = $1', [proposal]);
    await emailed('pmA', proposal);
    const rows = await planned(proposal);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.paused_at)).toBe(true);
    await t.asSystem('delete from public.proposals where id = $1', [proposal]);
    expect(await planned(proposal)).toEqual([]);
  });
});

describe('one proposal, start to finish', () => {
  beforeEach(() => {
    for (const [key, value] of Object.entries(SETTINGS)) vi.stubEnv(key, value);
    mocks.send.mockReset().mockResolvedValue({ ok: true });
    mocks.admin = clientAs(null);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const email = async (proposal: string) => {
    const res = await emailProposal(new Request('https://app.example.ca/x', { method: 'POST', body: JSON.stringify({ email: 'dana@client.ca' }) }), params(proposal));
    expect(res.status).toBe(201);
    return (await res.json()).data.url as string;
  };
  const panel = async (proposal: string) => (await (await shareState(new Request('https://app.example.ca/x'), params(proposal))).json()).data.follow_up;
  const run = async () => (await runJob(new Request('https://app.example.ca/x', { headers: { authorization: `Bearer ${SETTINGS.CRON_SECRET}` } }))).json();
  /** Noon in Saskatchewan, so many days from today. */
  const noonIn = (days: number) => {
    const regina = new Date(Date.now() - 6 * 3_600_000);
    return new Date(Date.UTC(regina.getUTCFullYear(), regina.getUTCMonth(), regina.getUTCDate() + days, 18));
  };
  /** Only these proposals are still waiting, whatever the tests above left behind. */
  const only = (proposal: string) => t.asSystem('delete from public.proposal_follow_ups where proposal_id <> $1', [proposal]);

  it('emailed, paused, resumed, reminded with the same link, then stopped by the client for that company only', async () => {
    signIn('pmA');
    await t.as('ownerA', `update public.companies set email = null where id = $1`, [alpha]);
    const proposal = await newProposal('pmA');
    const url = await email(proposal);
    await only(proposal);
    expect((await planned(proposal))[0]).toMatchObject({ recipient: 'dana@client.ca', reply_to: 'pm@alpha.ca', company_id: alpha });
    expect(await panel(proposal)).toMatchObject({ line: expect.stringMatching(/^Emailed .* · Next reminder /), action: 'pause' });

    const change = (paused: boolean) => pause(new Request('https://app.example.ca/x', { method: 'PATCH', body: JSON.stringify({ paused }) }), params(proposal));
    expect((await change(true)).status).toBe(200);
    expect(await panel(proposal)).toMatchObject({ action: 'resume' });
    const [day2, day5] = [noonIn(2), noonIn(5)];
    vi.useFakeTimers({ toFake: ['Date'], now: day2 });
    expect((await run()).sent).toBe(0);
    expect((await change(false)).status).toBe(200);

    mocks.send.mockClear();
    expect(await run()).toMatchObject({ sent: 1, ok: true });
    expect(await run()).toMatchObject({ sent: 0, ok: true });
    const [config, reminder] = mocks.send.mock.calls[0];
    expect(config.replyTo).toBe('pm@alpha.ca');
    expect(reminder.text).toContain(url);
    expect((await panel(proposal)).line).toContain('Reminder sent');

    expect((await stop(new Request(reminder.unsubscribeUrl, { method: 'POST' }))).status).toBe(200);
    expect((await panel(proposal)).note).toContain('asked for no more reminders');
    vi.setSystemTime(day5);
    expect((await run()).sent).toBe(0);

    // Emailed again after that, the proposal itself still goes, and the reminders stay off
    vi.useRealTimers();
    await email(proposal);
    const again = await planned(proposal);
    expect(again).toHaveLength(2);
    expect(again.every((f: { stopped_reason: string | null }) => f.stopped_reason === 'opted_out')).toBe(true);
    expect((await panel(proposal)).note).toContain('asked for no more reminders');
    vi.useFakeTimers({ toFake: ['Date'], now: day2 });
    mocks.send.mockClear();
    expect(await run()).toMatchObject({ sent: 0, held: 0, ok: true });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(await t.asSystem('select * from public.email_unsubscribes')).toEqual([]);
  });

  it('a proposal the client answered through the link gets no reminder', async () => {
    signIn('pmA');
    await t.asSystem('delete from public.proposal_reminder_opt_outs');
    const proposal = await newProposal('pmA', 'Yard lights');
    await email(proposal);
    await only(proposal);
    await t.asSystem(`update public.proposal_shares set decided_at = now(), decision = 'declined' where proposal_id = $1`, [proposal]);
    vi.useFakeTimers({ toFake: ['Date'], now: noonIn(2) });
    mocks.send.mockClear();
    expect(await run()).toMatchObject({ sent: 0, held: 1, ok: true });
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe('before the database file is applied', () => {
  it('emailing a proposal, its panel and the job all work, with no reminders', async () => {
    const before = await bootDb(users, { include: (file) => file !== '20270101010000_proposal_follow_ups.sql' });
    const [live, liveAlpha] = [t, alpha];
    try {
      t = before;
      alpha = await t.createCompany('ownerA', 'Alpha Electric');
      for (const [key, value] of Object.entries(SETTINGS)) vi.stubEnv(key, value);
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      mocks.send.mockReset().mockResolvedValue({ ok: true });
      mocks.admin = clientAs(null);
      signIn('ownerA');
      const proposal = await newProposal('ownerA');
      const res = await emailProposal(new Request('https://app.example.ca/x', { method: 'POST', body: JSON.stringify({ email: 'dana@client.ca' }) }), { params: Promise.resolve({ id: proposal }) });
      expect(res.status).toBe(201);
      expect((await res.json()).data.sent).toBe(true);
      const state = await (await shareState(new Request('https://app.example.ca/x'), { params: Promise.resolve({ id: proposal }) })).json();
      expect(state.data).toMatchObject({ status: 'live', follow_up: null });
      const job = await runJob(new Request('https://app.example.ca/x', { headers: { authorization: `Bearer ${SETTINGS.CRON_SECRET}` } }));
      expect([job.status, await job.json()]).toEqual([200, { ok: true, ready: false }]);
      expect(logged).not.toHaveBeenCalled();
    } finally {
      [t, alpha] = [live, liveAlpha];
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    }
  }, 120_000);
});

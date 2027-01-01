// Where each trial came from: the channel rules, what signup and onboarding send and keep, that keeping it can never
// stop a setup, and the operator page. Row security on the table is in tests/signup-source.db.test.ts.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type FakeOptions } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown, server: null as unknown, context: null as unknown, send: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseAdminClient: () => {
    if (mocks.admin instanceof Error) throw mocks.admin;
    return mocks.admin;
  },
  createSupabaseServerClient: () => mocks.server,
}));
vi.mock('@/lib/context', async (original) => ({ ...(await original<typeof import('@/lib/context')>()), getContext: async () => mocks.context, getPageContext: async () => mocks.context }));
vi.mock('@/lib/email', async (original) => ({ ...(await original<typeof import('@/lib/email')>()), sendEmail: (...args: unknown[]) => (mocks.send as (...a: unknown[]) => unknown)(...args) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

import AccountPage from '@/app/(app)/settings/account/page';
import OnboardingForm from '@/app/(setup)/onboarding/onboarding-form';
import { POST as onboarding } from '@/app/api/onboarding/route';
import { PATCH as mark } from '@/app/api/operator/signups/route';
import PrivacyPage from '@/app/legal/privacy/page';
import SignupsPage from '@/app/operator/signups/page';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { AttributionSchema, firstTouch, lastTouch, noteAttribution, readAttribution, type Attribution } from '@/lib/attribution';
import { isOperator } from '@/lib/operator';
import { SOURCE_SAVE_WAIT_MS } from '@/lib/signup-record';
import { readSignups } from '@/lib/signup-report';
import { CHANNELS, describeSource, HEARD_FROM, lastLink, signupChannel, type Channel } from '@/lib/signup-source';
import { arrival } from '@/lib/track';
import { utmTagsOf } from '@/lib/utm';
import { isPublicPath } from '@/middleware';

const NEW_COMPANY = '11111111-1111-4111-8111-111111111111';
const OPERATOR = { id: 'op', email: 'Boss@scopeiron.ca', email_confirmed_at: '2026-01-01T00:00:00Z' };
const CONTRACTOR = { id: 'u1', email: 'pat@sparks.example', email_confirmed_at: '2027-01-01T00:00:00Z' };
const COMPANY = { id: NEW_COMPANY, name: 'Sparks Electric', province: 'AB', subscription_status: 'trialing', trial_ends_at: '2030-01-01T00:00:00Z', current_period_end: null };
const NO_TABLE = { code: 'PGRST205', message: "Could not find the table 'public.company_signup_sources' in the schema cache" };
const withoutTable: FakeOptions = { failOn: ({ table }) => (table === 'company_signup_sources' ? NO_TABLE : null) };
const clean = (v: unknown) => JSON.parse(JSON.stringify(v));

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv('OPERATOR_EMAIL', 'boss@scopeiron.ca');
  vi.stubEnv('OPERATOR_LOGIN_EMAIL', '');
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the channel rules', () => {
  const tag = (utm_source?: string, utm_medium?: string): Attribution => ({ utm_source, utm_medium, landing: '/' });
  const site = (referrer: string, landing = '/'): Attribution => ({ referrer, landing });

  it.each<[string, Attribution, Channel]>([
    ['outreach email', tag('outreach', 'email'), 'outreach_email'],
    ['brevo email', tag('brevo', 'email'), 'outreach_email'],
    ['an outreach link somewhere else', tag('outreach', 'organic-social'), 'other_site'],
    ['a paid ad on Facebook', tag('facebook', 'paid_social'), 'paid_ad'],
    ['a paid search ad', tag('google', 'cpc'), 'paid_ad'],
    ['medium ads', tag('meta', 'ads'), 'paid_ad'],
    ['a Facebook message', tag('facebook', 'dm'), 'facebook_dm'],
    ['a Facebook group', tag('fb', 'community'), 'facebook_group'],
    ['the Facebook Page', tag('facebook', 'organic-social'), 'facebook_page'],
    ['Facebook with another medium', tag('messenger', 'social'), 'facebook'],
    ['Facebook with no medium', tag('facebook'), 'facebook'],
    ['LinkedIn', tag('linkedin', 'organic-social'), 'linkedin'],
    ['Instagram', tag('instagram', 'organic-social'), 'instagram'],
    ["Instagram's own tag", tag('ig', 'social'), 'instagram'],
    ['Google, tagged', tag('google', 'organic'), 'google'],
    ['a directory', tag('g2', 'directory'), 'directory'],
    ['any other tag', tag('reddit', 'community'), 'other_site'],
    ['a campaign with no source', { utm_campaign: 'step1-hvac' }, 'other_site'],
    ['a tag named like a built-in', tag('facebook', 'constructor'), 'facebook'],
  ])('reads the link first: %s', (_name, a, channel) => {
    expect(signupChannel(a)).toMatchObject({ channel, basis: 'link' });
  });

  it.each<[string, Attribution, Channel]>([
    ['Messenger', site('l.messenger.com'), 'facebook_dm'],
    ['the Messenger app', site('com.facebook.orca'), 'facebook_dm'],
    ['Facebook', site('l.facebook.com'), 'facebook'],
    ['Facebook on a phone', site('m.facebook.com'), 'facebook'],
    ['LinkedIn', site('www.linkedin.com'), 'linkedin'],
    ['Instagram', site('l.instagram.com'), 'instagram'],
    ['a directory', site('www.capterra.ca'), 'directory'],
    ['Google', site('www.google.ca'), 'google'],
    ['Google in another country', site('www.google.co.uk'), 'google'],
    ['Bing', site('www.bing.com', '/pricing'), 'google'],
    ['a search that found a calculator', site('www.google.com', '/free-calculators/panel-change'), 'calculators'],
    ['a search that found a tool', site('duckduckgo.com', '/tools'), 'calculators'],
    ['Gmail is not a search', site('mail.google.com'), 'other_site'],
    ['a lookalike is not Facebook', site('notfacebook.com'), 'other_site'],
    ['any other site', site('trades.example.ca'), 'other_site'],
  ])('then the site they came from: %s', (_name, a, channel) => {
    expect(signupChannel(a)).toMatchObject({ channel, basis: 'site' });
  });

  it('webmail gives way to a calculator opened first, a link tagged later and their answer', () => {
    expect(signupChannel(site('mail.google.com', '/free-calculators/panel-change'))).toMatchObject({ channel: 'calculators', basis: 'landing' });
    expect(signupChannel(site('outlook.live.com'), 'scope_iron_email')).toEqual({ channel: 'outreach_email', basis: 'answer', differs: false });
    expect(signupChannel({ ...site('mail.yahoo.com'), ...tag('facebook', 'dm'), first_tagged_at: '2027-01-02T00:00:00.000Z' })).toMatchObject({ channel: 'facebook_dm', basis: 'link' });
    expect(signupChannel(site('mail.google.com')).site).toBe('mail.google.com');
  });

  it('names the other site, the directory and the search engine', () => {
    expect(signupChannel(site('trades.example.ca')).site).toBe('trades.example.ca');
    expect(signupChannel(tag('g2', 'directory')).site).toBe('g2');
    expect(signupChannel(site('www.bing.com')).site).toBe('www.bing.com');
    expect(signupChannel(tag('facebook', 'dm')).site).toBeUndefined();
  });

  it('then a calculator opened first, then their answer, then nothing known', () => {
    expect(signupChannel({ landing: '/tools/holdback' })).toMatchObject({ channel: 'calculators', basis: 'landing' });
    expect(signupChannel({ landing: '/toolshed' }).channel).toBe('direct');
    expect(signupChannel({ landing: '/signup' }, 'facebook_group')).toEqual({ channel: 'facebook_group', basis: 'answer', differs: false });
    expect(signupChannel({ landing: '/signup' })).toEqual({ channel: 'direct', basis: 'none', differs: false });
    expect(signupChannel({}, 'somewhere_else').channel).toBe('direct');
    expect(signupChannel({}).channel).toBe('not_recorded');
    expect(signupChannel({}, 'an_answer_we_dropped').channel).toBe('direct');
  });

  it('our own address is not another site', () => {
    for (const host of ['www.scopeiron.ca', 'tradequotepro.vercel.app']) expect(signupChannel(site(host)).channel).toBe('direct');
  });

  it('the first visit decides: a site beats a later tagged link, a plain first visit does not', () => {
    const later = { utm_source: 'outreach', utm_medium: 'email', first_tagged_at: '2027-01-05T00:00:00Z', landing: '/' };
    expect(signupChannel({ ...later, referrer: 'www.google.com' })).toMatchObject({ channel: 'google', basis: 'site' });
    expect(signupChannel(later)).toMatchObject({ channel: 'outreach_email', basis: 'link' });
    // Tags and a site on the same first visit: the tags say more
    expect(signupChannel({ ...later, first_tagged_at: undefined, referrer: 'mail.google.com' }).channel).toBe('outreach_email');
  });

  it('every answer leads to its own channel when nothing else says, and never overrides a link', () => {
    for (const { value, channel } of HEARD_FROM) {
      expect(signupChannel({}, value).channel, value).toBe(channel ?? 'direct');
      expect(signupChannel({ utm_source: 'linkedin' }, value).channel, value).toBe('linkedin');
      expect(value).toMatch(/^[a-z_]{2,40}$/);
    }
    expect(new Set(HEARD_FROM.map((h) => h.value)).size).toBe(HEARD_FROM.length);
  });

  it('marks an answer that differs, and not one that only says the same more or less exactly', () => {
    const differs = (a: Attribution, answer: string) => signupChannel(a, answer).differs;
    expect(differs(tag('facebook', 'dm'), 'facebook_group')).toBe(true);
    expect(differs(tag('outreach', 'email'), 'google_search')).toBe(true);
    expect(differs(tag('linkedin'), 'someone_told_me')).toBe(true);
    expect(differs(tag('facebook', 'dm'), 'facebook_message')).toBe(false);
    expect(differs(site('l.facebook.com'), 'facebook_group')).toBe(false);
    expect(differs(site('www.google.com', '/tools'), 'google_search')).toBe(false);
    expect(differs(tag('facebook', 'paid_social'), 'facebook_page')).toBe(false);
    expect(differs(site('trades.example.ca'), 'software_directory')).toBe(false);
    expect(differs(tag('linkedin'), 'somewhere_else')).toBe(false);
    expect(differs({ landing: '/' }, 'linkedin')).toBe(false);
  });

  it('shows the last link, or the only one', () => {
    expect(lastLink({ utm_source: 'outreach', utm_campaign: 'step1-hvac', last_utm_source: 'facebook', last_utm_medium: 'dm' })).toBe('facebook / dm');
    expect(lastLink({ utm_source: 'outreach', utm_medium: 'email', utm_campaign: 'step1-hvac' })).toBe('outreach / email / step1-hvac');
    expect(lastLink({ landing: '/' })).toBeNull();
  });

  it('every link in docs/signup-sources.md survives the app and lands on the channel it is listed for', () => {
    const rows = [...readFileSync('docs/signup-sources.md', 'utf8').matchAll(/^\| (.+?) \| `(https:[^`]+)` \|$/gm)];
    const wanted: [string, Channel][] = [['Facebook message', 'facebook_dm'], ['Facebook group', 'facebook_group'], ['Facebook Page', 'facebook_page'], ['LinkedIn', 'linkedin'], ['Instagram', 'instagram'], ['Directory', 'directory'], ['Any other directory', 'directory']];
    for (const [where] of wanted) expect(rows.some(([, label]) => label.startsWith(where)), where).toBe(true);
    for (const [, label, link] of rows) {
      const url = new URL(link);
      expect(url.origin + url.pathname, label).toBe('https://scopeiron.ca/');
      expect([...url.searchParams.keys()], label).toEqual(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']);
      const kept = firstTouch({}, { search: url.search, pathname: '/', referrer: '', host: url.host, now: '2027-01-01T00:00:00Z' });
      expect(Object.keys(utmTagsOf(link)), label).toHaveLength(4);
      expect(signupChannel(kept).channel, label).toBe(wanted.find(([where]) => label.startsWith(where))?.[1]);
    }
    expect(rows.find(([, label]) => label.startsWith('Facebook message'))![1]).toMatch(/replies only, never a cold message/);
  });
});

describe('what the browser keeps and sends', () => {
  function browser({ search = '', nav = {} }: { search?: string; nav?: object } = {}) {
    const stored = new Map<string, string>();
    const localStorage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) };
    vi.stubGlobal('window', { localStorage, location: { search, pathname: '/signup', host: 'scopeiron.ca' } });
    vi.stubGlobal('navigator', { doNotTrack: null, webdriver: false, ...nav });
  }
  const saved: Attribution = { utm_source: 'facebook', utm_medium: 'community', referrer: 'l.facebook.com', landing: '/tools', first_seen: new Date().toISOString(), trade: 'hvac', quote: 'job=furnace' };

  it('a new link with fewer tags does not keep the old link’s', () => {
    browser();
    const visit = (search: string) => noteAttribution(lastTouch({ search, pathname: '/', now: new Date().toISOString() }));
    visit('?utm_source=outreach&utm_medium=email&utm_campaign=step1-hvac&utm_content=subject-a');
    visit('?utm_source=facebook&utm_medium=dm');
    expect(readAttribution()).toMatchObject({ last_utm_source: 'facebook', last_utm_medium: 'dm' });
    expect(lastLink(readAttribution())).toBe('facebook / dm');
    // An untagged page still leaves the last link standing
    visit('');
    expect(lastLink(readAttribution())).toBe('facebook / dm');
  });

  it('an ordinary browser sends where it came from', () => {
    browser();
    noteAttribution(saved);
    expect(clean(arrival())).toEqual({ attribution: clean(saved) });
  });

  it.each([['Do Not Track', { doNotTrack: '1' }], ['Global Privacy Control', { globalPrivacyControl: true }]])('%s: only the quote they were building goes', (_name, nav) => {
    browser({ nav });
    noteAttribution(saved);
    expect(clean(arrival())).toEqual({ attribution: { trade: 'hvac', quote: 'job=furnace' } });
  });

  it('our own browser and an automated one are marked', () => {
    browser({ search: '?sip_self=1' });
    expect(arrival().sip_self).toBe(true);
    browser({ nav: { webdriver: true } });
    expect(arrival().sip_self).toBe(true);
  });

  it('still answers with storage switched off', () => {
    vi.stubGlobal('window', { get localStorage() { throw new Error('denied'); }, location: { search: '', pathname: '/signup', host: 'scopeiron.ca' } });
    vi.stubGlobal('navigator', {});
    expect(arrival()).toEqual({ attribution: {} });
  });
});

describe('onboarding keeps one copy', () => {
  const LINK = { utm_source: 'facebook', utm_medium: 'community', utm_campaign: 'launch-sk-ab', landing: '/', first_seen: '2027-01-01T00:00:00.000Z' };
  /** Signs someone in who is about to create a company. */
  function ready(metadata: object = {}, options: FakeOptions = {}, user: object = CONTRACTOR) {
    const admin = fakeSupabase({}, options);
    mocks.admin = admin;
    const rpc = vi.fn(async (name: string) => ({ data: name === 'create_company' ? NEW_COMPANY : name === 'consume_user_rate_limit', error: null }));
    mocks.server = { rpc, from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }), auth: { getUser: async () => ({ data: { user: { ...user, user_metadata: metadata } } }) } };
    return admin;
  }
  const create = (source?: unknown, headers: Record<string, string> = {}) =>
    onboarding(new Request('https://app.test/api/onboarding', { method: 'POST', headers, body: JSON.stringify({ action: 'create', fullName: 'Pat', companyName: 'Sparks Electric', province: 'AB', ...(source === undefined ? {} : { source }) }) }));
  const row = (admin: ReturnType<typeof ready>) => clean(admin.tables.company_signup_sources);

  it('takes what came with the login, scrubbed, without the quote, and the answer', async () => {
    const admin = ready({ attribution: { ...LINK, utm_content: 'pat@sparks.example', trade: 'hvac', quote: 'job=furnace' } });
    expect((await create({ attribution: { utm_source: 'linkedin' }, heard_from: 'facebook_group' })).status).toBe(200);
    expect(row(admin)).toEqual([{ company_id: NEW_COMPANY, attribution: LINK, heard_from: 'facebook_group', is_test: false }]);
  });

  it('falls back to this browser when the login kept nothing, or this browser was sent here first', async () => {
    for (const metadata of [{}, { attribution: { landing: '/signup', first_seen: '2027-01-02T00:00:00.000Z' } }]) {
      const admin = ready(metadata);
      await create({ attribution: LINK });
      expect(row(admin)).toEqual([{ company_id: NEW_COMPANY, attribution: LINK, heard_from: null, is_test: false }]);
    }
  });

  it('a later visit, on another device or through a later link, never replaces the first one', async () => {
    const first = { landing: '/free-calculators/panel-change', first_seen: '2027-01-01T00:00:00.000Z' };
    for (const later of [{ referrer: 'www.google.ca', landing: '/', first_seen: '2027-01-02T00:00:00.000Z' }, { ...first, utm_source: 'facebook', utm_medium: 'dm', first_tagged_at: '2027-01-02T00:00:00.000Z' }]) {
      const admin = ready({ attribution: first });
      await create({ attribution: later });
      expect(row(admin)).toEqual([{ company_id: NEW_COMPANY, attribution: first, heard_from: null, is_test: false }]);
    }
  });

  it.each([['dnt'], ['sec-gpc']])('a browser that sends %s leaves only its answer', async (header) => {
    const admin = ready({ attribution: LINK });
    await create({ attribution: LINK, heard_from: 'linkedin' }, { [header]: '1' });
    expect(row(admin)).toEqual([{ company_id: NEW_COMPANY, attribution: {}, heard_from: 'linkedin', is_test: false }]);
  });

  it('our own tests are marked: by the login, by this browser, or by the operator’s address', async () => {
    for (const [metadata, source, user] of [[{ sip_self: true }, undefined, CONTRACTOR], [{}, { sip_self: true }, CONTRACTOR], [{}, undefined, OPERATOR]] as const) {
      const admin = ready(metadata, {}, user);
      await create(source);
      expect(row(admin)[0].is_test).toBe(true);
    }
  });

  it('junk is dropped, never refused', async () => {
    for (const source of ['x', 7, null, [], { attribution: 'x', heard_from: 'Robert Tables', sip_self: 'yes' }, { heard_from: { a: 1 }, attribution: { utm_source: 'pat@sparks.example', referrer: 9 } }]) {
      const admin = ready();
      expect((await create(source)).status, JSON.stringify(source)).toBe(200);
      expect(row(admin)).toEqual([{ company_id: NEW_COMPANY, attribution: {}, heard_from: null, is_test: false }]);
    }
  });

  it('junk kept with the login never stops setup', async () => {
    for (const attribution of ['x', 7, [], { utm_source: { a: 1 } }]) {
      const admin = ready({ attribution });
      expect((await create({ heard_from: 'linkedin' })).status, JSON.stringify(attribution)).toBe(200);
      expect(row(admin)).toEqual([{ company_id: NEW_COMPANY, attribution: {}, heard_from: 'linkedin', is_test: false }]);
    }
  });

  it('a form from before this shipped still works', async () => {
    ready();
    expect((await create()).status).toBe(200);
  });

  it('nothing is kept for someone joining by invite, or when the company was not created', async () => {
    const admin = ready({ attribution: LINK });
    const join = await onboarding(new Request('https://app.test/api/onboarding', { method: 'POST', body: JSON.stringify({ action: 'accept', fullName: 'Pat', token: 'a'.repeat(64) }) }));
    expect(join.status).toBe(200);
    (mocks.server as { rpc: unknown }).rpc = async (name: string) => (name === 'create_company' ? { data: null, error: { code: '23505', message: 'x' } } : { data: true, error: null });
    expect((await create()).status).toBe(409);
    expect(admin.tables.company_signup_sources).toBeUndefined();
  });

  it('setup finishes, without a word, before the table exists', async () => {
    ready({ attribution: LINK }, withoutTable);
    expect((await create()).status).toBe(200);
    expect(warn.mock.calls.flat().join(' ')).not.toMatch(/was not saved/);
  });

  it('setup finishes when the save is refused, and when the server key is missing', async () => {
    ready({}, { failOn: () => ({ code: '42501', message: 'permission denied' }) });
    expect((await create()).status).toBe(200);
    ready();
    mocks.admin = new Error('Missing environment variable SUPABASE_SERVICE_ROLE_KEY');
    expect((await create()).status).toBe(200);
    expect(warn.mock.calls.filter((c: unknown[]) => String(c[0]).includes('was not saved'))).toHaveLength(2);
  });

  it('a database that hangs holds setup up for no longer than its limit', async () => {
    ready();
    mocks.admin = { from: () => ({ insert: () => new Promise(() => {}) }) };
    vi.useFakeTimers();
    try {
      let status = 0;
      const waiting = create().then((res) => (status = res.status));
      await vi.advanceTimersByTimeAsync(SOURCE_SAVE_WAIT_MS - 1);
      expect(status).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      await waiting;
      expect(status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the new-company email gives the channel and the answer', async () => {
    vi.stubEnv('BREVO_API_KEY', 'test-key');
    vi.stubEnv('EMAIL_FROM', 'hello@scopeiron.ca');
    const send = vi.fn(async () => ({ ok: true }));
    mocks.send = send;
    ready({ attribution: LINK });
    await create({ heard_from: 'google_search' });
    const [, email] = send.mock.calls[0] as unknown as [unknown, { text: string }];
    expect(email.text).toContain('Came from: Facebook group, from the link. Their answer: Google search (differs).');
    expect(describeSource({ attribution: {}, heard_from: null })).toBe('Came from: Not recorded. Their answer: none given.');
  });

  it('the question is optional, and offers every answer', () => {
    const html = renderToStaticMarkup(createElement(OnboardingForm, { email: 'pat@sparks.example', invitations: [] }));
    const select = html.match(/<select[^>]*id="heardFrom"[^>]*>[\s\S]*?<\/select>/)?.[0] ?? '';
    expect(html).toContain('How did you hear about us? (optional)');
    expect(select).not.toMatch(/<select[^>]*required/);
    expect(select).toMatch(/<option value="" selected="">/);
    for (const { value, label } of HEARD_FROM) expect(select).toContain(`<option value="${value}">${label}</option>`);
  });

  it('the privacy page says what is kept', () => {
    const html = renderToStaticMarkup(createElement(PrivacyPage));
    expect(html).toContain('When you create a company we keep with it how you reached us');
    expect(html).toContain('we keep only your answer');
  });
});

describe('who is the operator', () => {
  it('needs the exact, confirmed sign-in address', () => {
    expect(isOperator(OPERATOR)).toBe(true);
    expect(isOperator({ ...OPERATOR, email_confirmed_at: undefined })).toBe(false);
    for (const email of ['boss@scopeiron.ca.example', 'xboss@scopeiron.ca', 'boss+1@scopeiron.ca', '', undefined]) expect(isOperator({ ...OPERATOR, email })).toBe(false);
    expect(isOperator(null)).toBe(false);
  });

  it('also takes the addresses in OPERATOR_LOGIN_EMAIL', () => {
    vi.stubEnv('OPERATOR_LOGIN_EMAIL', ' Me@one.example, two@two.example ,, not an address');
    for (const email of ['me@one.example', 'two@two.example', 'boss@scopeiron.ca']) expect(isOperator({ ...OPERATOR, email }), email).toBe(true);
    expect(isOperator({ ...OPERATOR, email: 'not an address' })).toBe(false);
  });

  it('nobody, when neither is set. A reply address is never enough', () => {
    vi.stubEnv('OPERATOR_EMAIL', '');
    vi.stubEnv('EMAIL_REPLY_TO', 'support@scopeiron.ca');
    for (const email of ['boss@scopeiron.ca', 'support@scopeiron.ca', '']) expect(isOperator({ ...OPERATOR, email })).toBe(false);
  });
});

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

/** Six companies in the last month, and one older: a group trial that subscribed, two messages, an old one, a test and a silent one. */
function market(options: FakeOptions = {}) {
  const company = (n: number, name: string, days: number, more: object = {}) => ({ id: id(n), name, province: 'SK', created_at: ago(days), subscription_status: 'trialing', stripe_subscription_id: null, ...more });
  const source = (n: number, attribution: Attribution, heard_from: string | null = null, is_test = false) => ({ company_id: id(n), attribution, heard_from, is_test });
  const dm = { utm_source: 'facebook', utm_medium: 'dm', landing: '/' };
  const admin = fakeSupabase(
    {
      companies: [
        company(1, 'Alpha Electric', 2, { subscription_status: 'active', stripe_subscription_id: 'sub_secret' }),
        company(2, 'Bravo Plumbing bravo@shop.example', 3),
        company(3, '102345678 Saskatchewan Ltd. 306-555-0142', 4),
        company(4, 'Delta HVAC', 20),
        company(5, 'Our Own Test', 1),
        company(6, 'Foxtrot Carpentry', 5),
        company(7, 'Too Old Ltd.', 60),
      ],
      company_signup_sources: [
        source(1, { utm_source: 'facebook', utm_medium: 'community', last_utm_source: 'outreach', last_utm_medium: 'email', landing: '/' }, 'google_search'),
        source(2, dm),
        source(3, dm, 'facebook_message'),
        source(5, { utm_source: 'linkedin' }, null, true),
        source(6, {}),
      ],
      growth_events: [
        { key: `trial_started:${id(4)}`, company_id: id(4), data: { trial_ends_at: ago(0), utm_source: 'outreach', utm_medium: 'email', utm_campaign: 'step1-hvac' } },
        // Its own row wins over the event
        { key: `trial_started:${id(2)}`, company_id: id(2), data: { utm_source: 'linkedin' } },
      ],
      estimates: [
        { id: 'e1', company_id: id(1), title: 'Panel change', created_at: ago(1.5) },
        { id: 'e2', company_id: id(2), title: 'Sample: kitchen', created_at: ago(2) },
        { id: 'e3', company_id: id(3), title: 'Water heater', created_at: ago(3) },
      ],
      proposal_shares: [{ id: 's1', company_id: id(1), proposal_id: 'p1', created_at: ago(1), decision: null, decided_at: null }],
    },
    options
  );
  mocks.admin = admin;
  return admin;
}

describe('the numbers', () => {
  const month = () => ({ since: ago(30), until: new Date(Date.now() + 60_000).toISOString() });
  const read = (options?: FakeOptions) => readSignups(market(options) as never, month());

  it('counts trials and steps by channel, without our own tests', async () => {
    const report = await read();
    const of = (channel: Channel) => report.channels.find((c) => c.channel === channel);
    expect(of('facebook_group')).toEqual({ channel: 'facebook_group', trials: 1, estimate: 1, proposal: 1, subscribed: 1 });
    // The sample estimate does not count
    expect(of('facebook_dm')).toEqual({ channel: 'facebook_dm', trials: 2, estimate: 1, proposal: 0, subscribed: 0 });
    expect(of('not_recorded')?.trials).toBe(1);
    expect(of('linkedin')).toBeUndefined();
    expect(report.total).toEqual({ trials: 5, estimate: 2, proposal: 1, subscribed: 1 });
    expect(report.channels[0].channel).toBe('facebook_dm');
    expect(report.tests).toBe(1);
    expect(report.channels.reduce((n, c) => n + c.trials, 0)).toBe(report.total.trials);
  });

  it('lists the newest first, and reads an older company from its signup event', async () => {
    const report = await read();
    expect(report.signups.map((s) => s.id)).toEqual([5, 1, 2, 3, 6, 4].map(id));
    expect(report.signups.find((s) => s.id === id(4))).toMatchObject({ from: { channel: 'outreach_email' }, last_link: 'outreach / email / step1-hvac', answer: null });
    expect(report.signups.find((s) => s.id === id(1))).toMatchObject({ last_link: 'outreach / email', answer: 'Google search', from: { differs: true } });
  });

  it('works before the table exists: the signup events still say', async () => {
    const report = await read(withoutTable);
    expect(report.table_missing).toBe(true);
    expect(report.signups).toHaveLength(6);
    expect(report.signups.find((s) => s.id === id(4))?.from.channel).toBe('outreach_email');
  });

  it('any other failed read is an error, never a smaller number', async () => {
    for (const broken of ['companies', 'company_signup_sources', 'growth_events', 'estimates', 'proposal_shares']) {
      await expect(read({ failOn: ({ table }) => (table === broken ? { code: '57014', message: 'timeout' } : null) }), broken).rejects.toThrow('timeout');
    }
  });

  it('no address or phone number comes out, even in a company’s name, and a numbered company keeps its number', async () => {
    const text = JSON.stringify(await read());
    expect(text).not.toMatch(/@|555-0142|sub_secret/);
    expect(text).toContain('102345678 Saskatchewan Ltd.');
  });
});

describe('the operator page', () => {
  const as = (user: object | null) => {
    mocks.context = user ? { status: 'ok', ctx: { supabase: fakeSupabase({}), role: 'owner', canWrite: true, user, company: COMPANY } } : { status: 'signed-out' };
    mocks.server = { auth: { getUser: async () => ({ data: { user } }) } };
  };
  const page = (params: Record<string, string> = {}) => SignupsPage({ searchParams: Promise.resolve(params) }).then((el) => renderToStaticMarkup(el));

  it('is "not found" for every contractor, an unconfirmed operator, and everyone when nothing is set', async () => {
    const admin = market();
    as(CONTRACTOR);
    await expect(page()).rejects.toThrow('NOT_FOUND');
    as({ ...OPERATOR, email_confirmed_at: null });
    await expect(page()).rejects.toThrow('NOT_FOUND');
    mocks.context = { status: 'no-company', user: CONTRACTOR };
    await expect(page()).rejects.toThrow('NOT_FOUND');
    as(OPERATOR);
    vi.stubEnv('OPERATOR_EMAIL', '');
    await expect(page()).rejects.toThrow('NOT_FOUND');
    expect(admin.log).toEqual([]);
  });

  it('sends a signed-out visitor to the login page, and opens for an operator with no company', async () => {
    market();
    as(null);
    await expect(page()).rejects.toThrow('REDIRECT /login');
    mocks.context = { status: 'no-company', user: OPERATOR };
    expect(await page()).toContain('By channel');
  });

  it('shows the channels, the steps, and each signup’s channel, last link and answer', async () => {
    market();
    as(OPERATOR);
    const html = await page();
    for (const text of [CHANNELS.facebook_group, CHANNELS.facebook_dm, 'All channels', 'Trials', 'Estimate', 'Proposal', 'Subscribed', 'Alpha Electric', 'outreach / email', 'Google search', '(differs)', 'from the link', 'Made an estimate, Sent a proposal, Subscribed', 'nothing yet']) {
      expect(html, text).toContain(text);
    }
    expect(html).not.toContain('Our Own Test');
    expect(html).toContain('1 of our own tests is left out');
    expect(html).not.toContain('Too Old');
    expect(html).not.toMatch(/@|555-0142/);
    expect(await page({ tests: '1' })).toContain('Our Own Test');
  });

  it('takes a range of dates, and says so when they are not one', async () => {
    market();
    as(OPERATOR);
    expect(await page({ days: '90' })).toContain('Too Old');
    expect(await page({ from: '2020-01-01', to: '2020-01-31' })).toContain('No trials in these dates.');
    for (const bad of [{ from: '2027-02-30', to: '2027-03-01' }, { from: '2027-02-02', to: '2027-02-01' }, { from: 'x' }] as Record<string, string>[]) {
      const html = await page(bad);
      expect(html).toContain('Those dates are not a range');
      expect(html).toContain('Alpha Electric');
    }
  });

  it('says the database update is still to be applied, and hides the buttons that need it', async () => {
    market(withoutTable);
    as(OPERATOR);
    const html = await page();
    expect(html).toContain('The database update for this page is still to be applied.');
    expect(html).toContain('Alpha Electric');
    expect(html).not.toContain('Mark as our test');
  });

  it('a failed read is said, not shown as no trials', async () => {
    market({ failOn: () => ({ code: '57014', message: 'timeout' }) });
    as(OPERATOR);
    const html = await page();
    expect(html).toContain('The signups could not be read.');
    expect(html).not.toContain('No trials');
  });

  it('is linked only from the operator’s own account page', async () => {
    const account = () => AccountPage().then((el) => renderToStaticMarkup(el));
    as(OPERATOR);
    expect(await account()).toContain('/operator/signups');
    as(CONTRACTOR);
    expect(await account()).not.toContain('/operator');
    expect(JSON.stringify([robots(), sitemap()])).not.toContain('operator');
    expect(isPublicPath('/operator/signups')).toBe(false);
    expect(isPublicPath('/api/operator/signups')).toBe(false);
  });

  describe('marking a test', () => {
    const call = (body: unknown) => mark(new Request('https://app.test/api/operator/signups', { method: 'PATCH', body: JSON.stringify(body) }));

    it('is refused to anyone else, and changes nothing', async () => {
      const admin = market();
      as(CONTRACTOR);
      expect((await call({ company_id: id(1), is_test: true })).status).toBe(404);
      as({ ...OPERATOR, email_confirmed_at: null });
      expect((await call({ company_id: id(1), is_test: true })).status).toBe(404);
      as(null);
      expect((await call({ company_id: id(1), is_test: true })).status).toBe(401);
      expect(admin.log).toEqual([]);
    });

    it('takes a company out of the counts and puts it back', async () => {
      const admin = market();
      as(OPERATOR);
      const rowOf = (n: number) => admin.tables.company_signup_sources.find((r) => r.company_id === id(n));
      expect((await call({ company_id: id(1), is_test: true })).status).toBe(200);
      expect(rowOf(1)).toMatchObject({ is_test: true, heard_from: 'google_search' });
      expect(await page()).not.toContain('Alpha Electric');
      expect((await call({ company_id: id(1), is_test: false })).status).toBe(200);
      expect(await page()).toContain('Alpha Electric');
    });

    it('a company from before this keeps the link its signup event had', async () => {
      const admin = market();
      as(OPERATOR);
      await call({ company_id: id(4), is_test: true });
      expect(clean(admin.tables.company_signup_sources.find((r) => r.company_id === id(4)))).toEqual({ company_id: id(4), is_test: true, attribution: { utm_source: 'outreach', utm_medium: 'email', utm_campaign: 'step1-hvac' } });
    });

    it('a signup event that cannot be read stops the mark, so its link is not lost', async () => {
      const admin = market({ failOn: ({ table }) => (table === 'growth_events' ? { code: '57014', message: 'timeout' } : null) });
      as(OPERATOR);
      expect((await call({ company_id: id(4), is_test: true })).status).toBe(500);
      expect(admin.tables.company_signup_sources.some((r) => r.company_id === id(4))).toBe(false);
    });

    it('answers plainly for a bad request, a closed company and a missing table', async () => {
      market({ failOn: ({ table, op }) => (table === 'company_signup_sources' && op === 'insert' ? { code: '23503', message: 'violates foreign key' } : null) });
      as(OPERATOR);
      for (const body of [{}, { company_id: 'x', is_test: true }, { company_id: id(1), is_test: 'yes' }, null]) expect((await call(body)).status).toBe(400);
      expect((await call({ company_id: id(99), is_test: true })).status).toBe(404);
      market(withoutTable);
      const res = await call({ company_id: id(1), is_test: true });
      expect(res.status).toBe(409);
      expect((await res.json()).error).toContain('still to be applied');
    });
  });
});

it('a stored record reads back as it was kept', () => {
  const kept = { utm_source: 'facebook', utm_medium: 'dm', landing: '/', first_seen: '2027-01-01T00:00:00.000Z' };
  expect(clean(AttributionSchema.parse(kept))).toEqual(kept);
});

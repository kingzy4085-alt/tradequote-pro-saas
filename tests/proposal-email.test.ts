// Emailing a proposal's private link to the client: the words, who may send it, that the browser
// chooses only the address, and that a mail problem never strands the link.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ require: vi.fn(), send: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => { throw new Error('the service role is not for this route'); }, createSupabaseServerClient: () => null }));
vi.mock('@/lib/email', () => ({ sendEmail: mocks.send }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), requireApi: mocks.require }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

import ShareWithClient from '@/app/(app)/proposals/[id]/share-with-client';
import { POST } from '@/app/api/proposals/[id]/email/route';
import { hashPortalToken, portalTokenFromSeed } from '@/lib/portal';
import { proposalSender, renderProposalEmail } from '@/lib/proposal-email';

const ID = '7b0e7a52-6c5e-4d0e-9a55-0f6f3d2b9d11';
const SETTINGS = { BREVO_API_KEY: 'test_key', EMAIL_FROM: 'ScopeIron <no-reply@example.ca>', EMAIL_REPLY_TO: 'help@example.ca', BUSINESS_NAME: 'ScopeIron', BUSINESS_MAILING_ADDRESS: '1 Main St, Regina SK', UNSUBSCRIBE_SECRET: 'u'.repeat(40), NEXT_PUBLIC_SITE_URL: 'https://app.example.ca' };

describe('the words', () => {
  const input = { company: { name: 'Alpha Electric', phone: '306-555-0100', email: 'office@alpha.ca', address: '9 Pole Rd' }, proposal: { title: 'Panel upgrade', client_name: 'Dana', valid_until: '2027-01-18' }, url: 'https://app.example.ca/portal/abc', business: 'ScopeIron' };

  it('name the contractor and the job, carry the link and say how to reach them', () => {
    const email = renderProposalEmail(input);
    expect(email.subject).toBe('Proposal from Alpha Electric: Panel upgrade');
    for (const part of [email.text, email.html]) for (const want of ['Hello Dana', input.url, '306-555-0100', '9 Pole Rd', 'Reply to this email to reach Alpha Electric']) expect(part).toContain(want);
    expect(email.text).toMatch(/valid until .*2027/);
  });

  it('cannot be given a header line or markup by a title or a name', () => {
    const email = renderProposalEmail({ ...input, proposal: { title: 'Job\r\nBcc: evil@x.ca', client_name: '<img src=x onerror=alert(1)>', valid_until: null } });
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.html).not.toContain('<img');
    expect(email.text).not.toContain('valid until');
  });

  it('come from our address under the company name, whatever that name holds', () => {
    expect(proposalSender('Alpha Electric', SETTINGS.EMAIL_FROM, 'ScopeIron')).toBe('Alpha Electric via ScopeIron <no-reply@example.ca>');
    expect(proposalSender('Bank <ceo@bank.ca>\r\n', 'no-reply@example.ca', 'ScopeIron')).toBe('Bank ceo bank.ca via ScopeIron <no-reply@example.ca>');
  });
});

describe('sending it', () => {
  let shares: Record<string, unknown>[];
  let plans: Record<string, unknown>[];
  let planError: { code: string; message: string } | null;
  let limited: boolean;
  let shareError: { code: string; message: string } | null;
  const company = { id: 'c1', name: 'Alpha Electric', phone: null, email: 'office@alpha.ca' as string | null, address: null };

  beforeEach(() => {
    for (const [key, value] of Object.entries(SETTINGS)) vi.stubEnv(key, value);
    shares = [];
    plans = [];
    planError = null;
    limited = false;
    shareError = null;
    company.email = 'office@alpha.ca';
    mocks.send.mockReset().mockResolvedValue({ ok: true });
    const supabase = fakeSupabase(
      { proposals: [{ id: ID, title: 'Panel upgrade', client_name: 'Dana', valid_until: null }], companies: [company] },
      { rpc: (name, args) => {
        if (name === 'consume_user_rate_limit') return { data: !limited, error: null };
        if (name === 'start_proposal_follow_up') {
          plans.push(args);
          return { data: null, error: planError };
        }
        if (shareError) return { data: null, error: shareError };
        shares.push({ name, ...args });
        return { data: '2027-01-19T06:00:00Z', error: null };
      } },
    );
    mocks.require.mockReset().mockResolvedValue({ supabase: (supabase as { client?: unknown }).client ?? supabase, user: { id: 'u1', email: 'pm@alpha.ca' }, company: { id: 'c1', name: 'Alpha Electric' }, role: 'project_manager', canWrite: true });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const post = (body: unknown, id = ID) => POST(new Request('https://app.example.ca/x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

  it('emails the client a link that matches the one stored, and returns it', async () => {
    const res = await post({ email: ' Dana@Client.ca ' });
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data.sent).toBe(true);
    expect(shares).toEqual([{ name: 'create_proposal_share', p_proposal: ID, p_token_hash: hashPortalToken(data.url.split('/portal/')[1]) }]);
    const [config, email] = mocks.send.mock.calls[0];
    expect(config).toMatchObject({ from: 'Alpha Electric via ScopeIron <no-reply@example.ca>', replyTo: 'office@alpha.ca' });
    expect(email.to).toBe('dana@client.ca');
    expect(email.text).toContain(data.url);
  });

  it('takes nothing but the address from the request', async () => {
    await post({ email: 'dana@client.ca', title: 'You won', url: 'https://evil.example', clientName: 'Mallory' });
    expect(JSON.stringify(mocks.send.mock.calls[0][1])).not.toMatch(/You won|evil|Mallory/);
  });

  // The share panel says so before it is sent: "Replies go to pm@alpha.ca"
  it('sends replies to whoever pressed Email when the company has no address, and never prints that address in the email', async () => {
    for (const none of [null, '  ', 'not an address']) {
      company.email = none;
      mocks.send.mockClear();
      await post({ email: 'dana@client.ca' });
      expect(mocks.send.mock.calls[0][0].replyTo).toBe('pm@alpha.ca');
      expect(JSON.stringify(mocks.send.mock.calls[0][1])).not.toContain('pm@alpha.ca');
    }
    expect(plans.at(-1)).toMatchObject({ p_reply_to: 'pm@alpha.ca' });
  });

  it('plans the reminders once the email is out, with the seed of that same link', async () => {
    const { data } = await (await post({ email: ' Dana@Client.ca ' })).json();
    const token = data.url.split('/portal/')[1];
    expect(plans).toEqual([{ p_token_hash: hashPortalToken(token), p_recipient: 'dana@client.ca', p_link_seed: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), p_reply_to: 'office@alpha.ca' }]);
    expect(plans[0].p_link_seed).not.toBe(token);
    expect(portalTokenFromSeed(plans[0].p_link_seed as string, SETTINGS.UNSUBSCRIBE_SECRET)).toBe(token);
  });

  it('plans none when the email did not go out, or may not have', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const uncertain of [false, true]) {
      mocks.send.mockResolvedValue({ ok: false, error: 'Brevo 500', uncertain });
      expect((await post({ email: 'dana@client.ca' })).status).toBe(201);
    }
    expect(plans).toEqual([]);
  });

  it('without its own secret, sends an ordinary random link and plans none, never leaning on the cron secret', async () => {
    vi.stubEnv('UNSUBSCRIBE_SECRET', '');
    vi.stubEnv('CRON_SECRET', 'c'.repeat(40));
    const res = await post({ email: 'dana@client.ca' });
    expect((await res.json()).data).toMatchObject({ sent: true, url: expect.stringMatching(/\/portal\/[A-Za-z0-9_-]{43}$/) });
    expect(plans).toEqual([]);
  });

  it('works exactly as before when the database has no such function yet, or it fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    planError = { code: 'PGRST202', message: 'Could not find the function' };
    const res = await post({ email: 'dana@client.ca' });
    expect(res.status).toBe(201);
    expect((await res.json()).data).toEqual({ url: expect.stringContaining('/portal/'), expires_at: '2027-01-19T06:00:00Z', sent: true, uncertain: false });
    expect(logged).not.toHaveBeenCalled();
    planError = { code: 'XX000', message: 'boom for dana@client.ca' };
    expect((await (await post({ email: 'dana@client.ca' })).json()).data.sent).toBe(true);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain('dana@client.ca');
  });

  it('asks for the same rank and a paid-up account as editing a proposal', async () => {
    mocks.require.mockResolvedValue(new Response('{}', { status: 402 }));
    expect((await post({ email: 'dana@client.ca' })).status).toBe(402);
    expect(mocks.require).toHaveBeenCalledWith({ minRank: 3, write: true });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('refuses before touching the old link: bad address, no email set up, unknown proposal, over the limit', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const email of ['', 'dana', 'a@b.ca, c@d.ca', undefined]) expect((await post({ email })).status).toBe(400);
    expect((await post({ email: 'dana@client.ca' }, 'nope')).status).toBe(404);
    expect((await post({ email: 'dana@client.ca' }, '00000000-0000-4000-8000-000000000001')).status).toBe(404);
    limited = true;
    expect((await post({ email: 'dana@client.ca' })).status).toBe(429);
    limited = false;
    vi.stubEnv('BREVO_API_KEY', '');
    expect((await post({ email: 'dana@client.ca' })).status).toBe(503);
    expect(shares).toEqual([]);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('sends nothing when the database refuses the link, and passes on its reason', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    shareError = { code: 'P0001', message: 'The prices on this proposal have expired.' };
    const res = await post({ email: 'dana@client.ca' });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('expired');
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('hands back the working link when the mail server refuses, without its error', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.send.mockResolvedValue({ ok: false, error: 'Brevo 401: Key not found' });
    const res = await post({ email: 'dana@client.ca' });
    const body = await res.text();
    expect(res.status).toBe(201);
    expect(JSON.parse(body).data).toMatchObject({ sent: false, url: expect.stringContaining('/portal/') });
    expect(body).not.toContain('Brevo');
    expect(logged).toHaveBeenCalled();
  });
});

describe('the panel', () => {
  const panel = (status: string, canWrite = true, reminders: boolean | null = true, replyTo: string | null = 'office@alpha.ca') => renderToStaticMarkup(createElement(ShareWithClient, { proposalId: ID, status, clientEmail: 'dana@client.ca', replyTo, reminders, canWrite, markSent: async () => {} }));

  it('offers to email a draft or sent proposal, with the client’s address filled in', () => {
    for (const status of ['Draft', 'Sent']) {
      expect(panel(status)).toContain('Email the client');
      expect(panel(status)).toContain('value="dana@client.ca"');
    }
  });

  it('offers nothing on an answered proposal or to someone who cannot edit', () => {
    for (const html of [panel('Accepted'), panel('Declined'), panel('Sent', false)]) expect(html).not.toContain('Email the client');
  });

  const words = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&#x27;/g, "'").replace(/&gt;/g, '>');

  it('says where replies go before anything is sent, and where to change it', () => {
    const html = panel('Draft');
    expect(words(html)).toContain('Replies go to office@alpha.ca. Change it in Settings > Company.');
    expect(html).toContain('href="/settings/company"');
    expect(words(panel('Draft', true, true, null))).toContain('Check your email in Settings > Company so replies reach you.');
  });

  it('says reminders go out on day 2 and day 5, or that they are off, or nothing when there are none here', () => {
    expect(words(panel('Sent'))).toContain("If they don't answer, we remind them on day 2 and day 5, unless you turn reminders off.");
    expect(words(panel('Sent', true, false))).toContain('Reminders are off for your company. Turn them on in Settings > Company.');
    expect(words(panel('Sent', true, null))).not.toMatch(/remind/i);
  });
});

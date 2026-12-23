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
import { hashPortalToken } from '@/lib/portal';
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
  let limited: boolean;
  let shareError: { code: string; message: string } | null;
  const company = { id: 'c1', name: 'Alpha Electric', phone: null, email: 'office@alpha.ca' as string | null, address: null };

  beforeEach(() => {
    for (const [key, value] of Object.entries(SETTINGS)) vi.stubEnv(key, value);
    shares = [];
    limited = false;
    shareError = null;
    company.email = 'office@alpha.ca';
    mocks.send.mockReset().mockResolvedValue({ ok: true });
    const supabase = fakeSupabase(
      { proposals: [{ id: ID, title: 'Panel upgrade', client_name: 'Dana', valid_until: null }], companies: [company] },
      { rpc: (name, args) => {
        if (name === 'consume_user_rate_limit') return { data: !limited, error: null };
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

  it('never exposes the sender\'s own address when the company has none', async () => {
    company.email = null;
    await post({ email: 'dana@client.ca' });
    expect(mocks.send.mock.calls[0][0].replyTo).toBe('help@example.ca');
    expect(JSON.stringify(mocks.send.mock.calls[0])).not.toContain('pm@alpha.ca');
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
  const panel = (status: string, canWrite = true) => renderToStaticMarkup(createElement(ShareWithClient, { proposalId: ID, status, clientEmail: 'dana@client.ca', canWrite, markSent: async () => {} }));

  it('offers to email a draft or sent proposal, with the client’s address filled in', () => {
    for (const status of ['Draft', 'Sent']) {
      expect(panel(status)).toContain('Email the client');
      expect(panel(status)).toContain('value="dana@client.ca"');
    }
  });

  it('offers nothing on an answered proposal or to someone who cannot edit', () => {
    for (const html of [panel('Accepted'), panel('Declined'), panel('Sent', false)]) expect(html).not.toContain('Email the client');
  });
});

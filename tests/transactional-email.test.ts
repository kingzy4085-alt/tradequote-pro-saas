// Transactional email hardening. The transport is always a stub: nothing here sends mail.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderDigest, renderImmediate } from '@/lib/automation';
import { claimReleasable, sendEmail } from '@/lib/email';
import { renderProposalEmail } from '@/lib/proposal-email';
import { TRIAL_STEPS, dueStep, renderTrialEmail } from '@/lib/trial-emails';

const CONFIG = { apiKey: 'test-key', from: 'Scope Iron Pro <no-reply@scopeiron.ca>', replyTo: 'support@scopeiron.ca' };
const EMAIL = { to: 'Dana@Client.ca', subject: 'Proposal from Alpha: Panel', text: 'Hello', html: '<p>Hello</p>' };

function stubFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}
afterEach(() => vi.unstubAllGlobals());

describe('sendEmail fails closed before any request', () => {
  it.each([
    [{ ...CONFIG, apiKey: '  ' }, EMAIL, 'config'],
    [{ ...CONFIG, from: 'not-an-address' }, EMAIL, 'config'],
    [{ ...CONFIG, from: 'Evil <a@b.ca>\r\nBcc: x@y.ca' }, EMAIL, 'config'],
    [{ ...CONFIG, replyTo: 'a@b.ca, c@d.ca' }, EMAIL, 'config'],
    [CONFIG, { ...EMAIL, to: 'a@b.ca, c@d.ca' }, 'recipient'],
    [CONFIG, { ...EMAIL, to: 'dana' }, 'recipient'],
    [CONFIG, { ...EMAIL, subject: ' \r\n ' }, 'recipient'],
    [CONFIG, { ...EMAIL, text: '' }, 'recipient'],
    [CONFIG, { ...EMAIL, html: ' ' }, 'recipient'],
    [CONFIG, { ...EMAIL, unsubscribeUrl: 'javascript:alert(1)' }, 'config'],
    [CONFIG, { ...EMAIL, unsubscribeUrl: 'https://x.ca/u>\r\nBcc: a@b.ca' }, 'config'],
  ] as const)('refuses %o / %o as %s without calling Brevo', async (config, email, kind) => {
    const fetchFn = stubFetch(async () => new Response('{}', { status: 201 }));
    const result = await sendEmail(config, email);
    expect(result).toMatchObject({ ok: false, kind, uncertain: false });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('sendEmail over a fake transport', () => {
  it('sends one flattened subject, both bodies, and List-Unsubscribe only when given', async () => {
    const fetchFn = stubFetch(async () => new Response(JSON.stringify({ messageId: '<m1@brevo>' }), { status: 201 }));
    const result = await sendEmail(CONFIG, { ...EMAIL, subject: 'Hi\r\nBcc: evil@x.ca', unsubscribeUrl: 'https://scopeiron.ca/api/email/unsubscribe?e=a&t=b' });
    expect(result).toEqual({ ok: true, messageId: '<m1@brevo>' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    const payload = JSON.parse(String(init.body));
    expect(payload.subject).toBe('Hi Bcc: evil@x.ca');
    expect(payload.to).toEqual([{ email: 'dana@client.ca' }]);
    expect(payload.sender).toEqual({ name: 'Scope Iron Pro', email: 'no-reply@scopeiron.ca' });
    expect(payload.replyTo).toEqual({ email: 'support@scopeiron.ca' });
    expect(payload.textContent).toBe('Hello');
    expect(payload.htmlContent).toBe('<p>Hello</p>');
    expect(payload.headers['List-Unsubscribe']).toBe('<https://scopeiron.ca/api/email/unsubscribe?e=a&t=b>');
  });

  it('carries no unsubscribe header on purely transactional mail', async () => {
    const fetchFn = stubFetch(async () => new Response('{}', { status: 201 }));
    await sendEmail(CONFIG, EMAIL);
    expect(JSON.parse(String(fetchFn.mock.calls[0][1].body)).headers).toBeUndefined();
  });

  it.each([
    [401, 'config', true],
    [403, 'config', true],
    [429, 'transient', true],
    [402, 'transient', true],
    [400, 'recipient', false],
    [422, 'recipient', false],
    [500, 'uncertain', false],
    [503, 'uncertain', false],
  ] as const)('classifies Brevo %s as %s (claim releasable: %s)', async (status, kind, releasable) => {
    stubFetch(async () => new Response('nope', { status }));
    const result = await sendEmail(CONFIG, EMAIL);
    expect(result).toMatchObject({ ok: false, kind, uncertain: kind === 'uncertain' });
    expect(claimReleasable(result)).toBe(releasable);
  });

  it('treats a timeout as uncertain, so the claim is kept and nobody is emailed twice', async () => {
    stubFetch(async () => { throw new DOMException('timed out', 'TimeoutError'); });
    const result = await sendEmail(CONFIG, EMAIL);
    expect(result).toMatchObject({ ok: false, kind: 'uncertain', uncertain: true });
    expect(claimReleasable(result)).toBe(false);
  });
});

describe('proposal email honesty', () => {
  const base = { company: { name: 'Alpha Electric' }, proposal: { title: 'Panel', client_name: 'Dana', valid_until: '2027-01-18' }, url: 'https://scopeiron.ca/portal/abc', business: 'Scope Iron Pro' };

  it('states when the link stops working, in the company time zone', () => {
    const email = renderProposalEmail({ ...base, expiresAt: '2027-01-19T06:00:00Z', province: 'SK' });
    // 06:00 UTC is midnight in Regina (CST, UTC-6)
    for (const part of [email.text, email.html]) {
      expect(part).toContain('This link works until Jan 19, 2027');
      expect(part).toContain('12:00 a.m. CST');
      expect(part).toContain('use the newest link');
    }
  });

  it('invents no expiry when none is known, and labels UTC when the province is unknown', () => {
    expect(renderProposalEmail(base).text).not.toContain('This link works until');
    expect(renderProposalEmail({ ...base, expiresAt: 'not-a-date' }).text).not.toContain('This link works until');
    expect(renderProposalEmail({ ...base, expiresAt: '2027-01-19T06:00:00Z' }).text).toContain('UTC');
  });
});

describe('trial lifecycle copy', () => {
  const render = (id: string, name = 'Alex', company = 'Alpha Electric') =>
    renderTrialEmail({ step: TRIAL_STEPS.find((s) => s.id === id)!, name, company, province: 'SK', trialEndsAt: new Date('2026-11-08T18:00:00Z'), siteUrl: 'https://scopeiron.ca', unsubscribeUrl: 'https://scopeiron.ca/api/email/unsubscribe?e=x&t=y', sender: { business: 'Scope Iron Pro', address: 'Moose Jaw SK' } });

  it('states the real price and terms, with async support and no phone or demo push', () => {
    for (const id of ['welcome', 'ending', 'last-day']) {
      const email = render(id);
      for (const part of [email.text, email.html]) {
        expect(part).toContain(id === 'last-day' ? 'You pay $299 CAD today, then monthly' : '$299 CAD/month');
        expect(part).toContain('support@scopeiron.ca');
        expect(part).not.toMatch(/plus tax|book a (call|demo)|call us|phone/i);
      }
    }
    expect(render('welcome').text).toMatch(/7 days.*no card/i);
    expect(render('ending').text).toMatch(/nothing is charged unless you subscribe/i);
  });

  it('keeps names literal: no replacement-pattern or placeholder injection, no newlines', () => {
    const email = render('welcome', '$& {company}\r\nBcc: evil@x.ca', 'A $` B <Electric>');
    expect(email.text).toContain('Hi $& {company} Bcc: evil@x.ca,');
    expect(email.html).toContain('A $` B &lt;Electric&gt;');
    expect(email.text).not.toMatch(/\r/);
  });

  it('does not say an extended trial is ending, and does not burn the notice', () => {
    const created = new Date('2026-11-01T18:00:00Z');
    const at = (d: number) => new Date(created.getTime() + d * 86_400_000);
    const extendedEnd = new Date(created.getTime() + 30 * 86_400_000);
    expect(dueStep(created, extendedEnd, new Set(['welcome']), at(5.5))).toBeNull();
    expect(dueStep(created, new Date(created.getTime() + 7 * 86_400_000), new Set(), at(5.5))?.id).toBe('ending');
    expect(dueStep(created, extendedEnd, new Set(['welcome']), at(28.5))?.id).toBe('ending');
  });
});

describe('notification subjects', () => {
  const alert = { id: 'a1', company_id: 'c1', rule_key: 'k', module: 'safety', record_id: 'r1', title: 'Fall\r\nBcc: evil@x.ca', message: 'Check it', severity: 'critical', min_rank: 3, bucket: 'b', due_on: null, bucket_changed_at: '', resolved_at: null } as never;
  const sender = { business: 'Scope Iron Pro', address: 'Moose Jaw SK' };

  it('flattens company and alert titles in subjects', () => {
    const immediate = renderImmediate({ company: 'Alpha\r\nElectric', alert, siteUrl: 'https://scopeiron.ca', unsubscribeUrl: 'https://scopeiron.ca/u', sender });
    expect(immediate.subject).toBe('Safety alert at Alpha Electric: Fall Bcc: evil@x.ca');
    const digest = renderDigest({ company: 'Alpha\nElectric', name: 'Al\r\nex', alerts: [alert], siteUrl: 'https://scopeiron.ca', unsubscribeUrl: 'https://scopeiron.ca/u', sender });
    expect(digest.subject).not.toMatch(/[\r\n]/);
    expect(digest.text).toContain('Hi Al ex,');
    for (const email of [immediate, digest]) {
      expect(email.text.trim()).not.toBe('');
      expect(email.html).toContain('Stop alert emails');
    }
  });
});

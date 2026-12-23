// Observability guardrails: Sentry scrubbing, the client-error log, the health check and the
// per-route-group error boundaries. Fixtures carry the shapes that must never leave: emails, phone
// numbers, portal tokens, keys and record ids.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import AuthError from '@/app/(auth)/error';
import SetupError from '@/app/(setup)/error';
import PortalError from '@/app/portal/error';
import PrintError from '@/app/print/error';
import { SupportEmailProvider } from '@/components/support-contact';
import { clientErrorLogLine } from '@/lib/client-errors';
import { buildErrorReport, reportPath } from '@/lib/error-report';
import { HEALTH_CACHE_MS, checkHealth, resetHealthCache } from '@/lib/health';
import {
  scrubSentryEvent,
  scrubSentryTransaction,
  scrubText,
  scrubUrl,
  sentrySharedOptions,
  serverErrorLogLine,
  tracesSampleRate,
} from '@/lib/observability';

const EMAIL = 'jane.customer@example.ca';
const PHONE = '306-555-0142';
const PORTAL_TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde';
const UUID = '11111111-1111-4111-8111-1111111111e1';
// Sample credentials are assembled at runtime so the repository's secret scanner
// does not mistake these obviously fake test values for real keys.
const JWT = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'signaturepart'].join('.');
const fake = (prefix: string, body: string) => prefix + body;

afterEach(() => {
  resetHealthCache();
  vi.restoreAllMocks();
});

describe('scrubText', () => {
  it.each([
    [`failed for ${EMAIL}`, EMAIL],
    [`call ${PHONE} back`, PHONE],
    [`call +1 (306) 555-0142 back`, '555-0142'],
    [`token ${JWT}`, JWT],
    ['Authorization: Bearer abcdef1234567890', 'abcdef1234567890'],
    [`key ${fake('sk_' + 'live_', '1234567890abcdef')}`, 'sk_live_'],
    [`hook ${fake('wh' + 'sec_', '1234567890abcdef')}`, 'whsec_'],
    [`google ${fake('AI' + 'za', 'SyA1234567890abcdefghij')}`, 'AIza'],
    [`groq ${fake('gs' + 'k_', '1234567890abcdefghij')}`, 'gsk_'],
    [`brevo ${fake('xkey' + 'sib-', '1234567890-abcdefghij')}`, 'xkeysib-'],
    [`open /portal/${PORTAL_TOKEN} now`, PORTAL_TOKEN],
    [`company ${UUID} failed`, UUID],
    ['password=hunter2secret', 'hunter2secret'],
    ['"api_key": "abcdef123456"', 'abcdef123456'],
    [`session ${PORTAL_TOKEN}`, PORTAL_TOKEN],
  ])('scrubs %s', (input, secret) => {
    expect(scrubText(input)).not.toContain(secret);
  });

  it('keeps ordinary error text, status codes and references readable', () => {
    const message = 'Gemini returned 429 for estimate totals; digest 4242; tried 3 times in 60 seconds';
    expect(scrubText(message)).toBe(message);
    expect(scrubText('Cannot read properties of undefined (reading \'total\')')).toContain('total');
    // A long repeated character is prose-shaped, not a token
    expect(scrubText('m'.repeat(600))).toHaveLength(600);
  });
});

describe('scrubUrl', () => {
  it('drops the query and hash whole and scrubs token and id segments', () => {
    expect(scrubUrl(`https://scopeiron.ca/portal/${PORTAL_TOKEN}?next=${EMAIL}#top`)).toBe('https://scopeiron.ca/portal/[token]');
    expect(scrubUrl(`/estimates/${UUID}?search=typed`)).toBe('/estimates/[id]');
    expect(scrubUrl('/api/health')).toBe('/api/health');
  });
});

describe('Sentry event scrubbing', () => {
  it('drops identity and credentials, scrubs every remaining string', () => {
    const event = scrubSentryEvent({
      message: `boom for ${EMAIL}`,
      transaction: `/portal/${PORTAL_TOKEN}`,
      exception: { values: [{ type: 'Error', value: `db failed for company ${UUID}`, stacktrace: { frames: [{ filename: 'app/page.tsx' }] } }] },
      breadcrumbs: [{ message: `fetch /portal/${PORTAL_TOKEN}`, data: { url: `/portal/${PORTAL_TOKEN}?t=1`, status_code: 500 } }],
      request: {
        url: `https://scopeiron.ca/estimates/${UUID}?token=${PORTAL_TOKEN}`,
        query_string: `token=${PORTAL_TOKEN}`,
        data: { email: EMAIL },
        cookies: { session: JWT },
        headers: { cookie: `sb=${JWT}`, authorization: `Bearer ${JWT}`, 'content-type': 'application/json', referer: `https://scopeiron.ca/portal/${PORTAL_TOKEN}` },
      },
      user: { id: UUID, email: EMAIL, ip_address: '203.0.113.9' },
      extra: { note: `ask ${EMAIL}`, nested: { token: PORTAL_TOKEN } },
      tags: { company: UUID },
      fingerprint: [`failed ${EMAIL}`],
    });
    const serialized = JSON.stringify(event);
    for (const secret of [EMAIL, PORTAL_TOKEN, UUID, JWT, '203.0.113.9']) expect(serialized).not.toContain(secret);
    expect(event?.request?.headers).toEqual({ 'content-type': 'application/json' });
    expect(event?.request).not.toHaveProperty('query_string');
    expect(event?.request).not.toHaveProperty('data');
    expect(event?.request).not.toHaveProperty('cookies');
    expect(event).not.toHaveProperty('user');
    expect(event?.breadcrumbs?.[0].data?.status_code).toBe(500);
  });

  it('drops browser noise and extension errors, keeps real faults', () => {
    expect(scrubSentryEvent({ message: 'ResizeObserver loop limit exceeded' })).toBeNull();
    expect(scrubSentryEvent({ exception: { values: [{ value: 'x', stacktrace: { frames: [{ filename: 'chrome-extension://abc/content.js' }] } }] } })).toBeNull();
    // A stale chunk after a deploy is a real customer failure
    expect(scrubSentryEvent({ message: 'ChunkLoadError: Loading chunk 42 failed' })).not.toBeNull();
    expect(scrubSentryEvent({ message: 'Gemini returned 503' })).not.toBeNull();
  });

  it('drops health transactions and samples tracing in production only', () => {
    expect(scrubSentryTransaction({ transaction: 'GET /api/health' })).toBeNull();
    expect(scrubSentryTransaction({ transaction: `/portal/${PORTAL_TOKEN}` })?.transaction).toBe('/portal/[token]');
    expect(tracesSampleRate('production')).toBe(0.1);
    expect(tracesSampleRate('preview')).toBe(0);
    expect(tracesSampleRate('development')).toBe(0);
    expect(tracesSampleRate(undefined)).toBe(0);
    const options = sentrySharedOptions('production');
    expect(options.sendDefaultPii).toBe(false);
    expect(options.beforeSend).toBe(scrubSentryEvent);
    expect(options.maxBreadcrumbs).toBeLessThanOrEqual(30);
  });

  it('every runtime config is DSN-gated, PII-off and scrubbed, with no replay', () => {
    for (const file of ['instrumentation-client.ts', 'sentry.server.config.ts', 'sentry.edge.config.ts']) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).toContain('sentrySharedOptions');
      expect(source, file).toMatch(/enabled: Boolean\(/);
      expect(source, file).not.toMatch(/replayIntegration|Replay/);
      expect(source, file).not.toContain('sendDefaultPii: true');
    }
  });
});

describe('client-error reporting scrubbing', () => {
  it('the browser report carries no email, token or record id', () => {
    const report = buildErrorReport(new Error(`failed for ${EMAIL} at /portal/${PORTAL_TOKEN}`), `/estimates/${UUID}?q=${EMAIL}`);
    const serialized = JSON.stringify(report);
    for (const secret of [EMAIL, PORTAL_TOKEN, UUID]) expect(serialized).not.toContain(secret);
    expect(report.path).toBe('/estimates/[id]');
    expect(reportPath(`/portal/${PORTAL_TOKEN}/print`)).toBe('/portal/[token]/print');
  });

  it('the server log line scrubs again, for a caller who bypassed the browser', () => {
    const line = clientErrorLogLine(
      { company: { id: UUID }, user: { id: UUID }, role: 'owner' } as never,
      { message: `boom ${EMAIL} ${JWT}`, path: `/portal/${PORTAL_TOKEN}`, digest: '4242' },
    );
    for (const secret of [EMAIL, PORTAL_TOKEN, JWT]) expect(line).not.toContain(secret);
    expect(JSON.parse(line)).toMatchObject({ event: 'client_error', path: '/portal/[token]', digest: '4242' });
  });

  it('structured server log lines are one scrubbed JSON line', () => {
    const line = serverErrorLogLine('request_error', Object.assign(new Error(`failed for ${EMAIL}\nsecond line`), { code: '23503' }), { path: `/portal/${PORTAL_TOKEN}` });
    expect(line).not.toContain('\n');
    expect(line).not.toContain(EMAIL);
    expect(line).not.toContain(PORTAL_TOKEN);
    expect(JSON.parse(line)).toMatchObject({ event: 'request_error', code: '23503', path: '/portal/[token]' });
  });
});

describe('health check honesty', () => {
  const configured = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon-key-fixture' };

  it('is ok only when the backend answers ok', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 200 }));
    await expect(checkHealth({ ...configured, fetchFn: fetchFn as never })).resolves.toEqual({ status: 'ok', checks: { app: 'ok', backend: 'ok' } });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/auth/v1/health');
    expect(init.headers).toMatchObject({ apikey: 'anon-key-fixture' });
  });

  it('a backend failure or timeout is degraded, and leaks nothing', async () => {
    const failing = vi.fn(async () => new Response('secret detail', { status: 500 }));
    const result = await checkHealth({ ...configured, fetchFn: failing as never });
    expect(result).toEqual({ status: 'degraded', checks: { app: 'ok', backend: 'unavailable' } });
    expect(JSON.stringify(result)).not.toContain('supabase');
    expect(JSON.stringify(result)).not.toContain('anon-key');

    resetHealthCache();
    const throwing = vi.fn(async () => { throw new Error(`connect to ${EMAIL} failed`); });
    await expect(checkHealth({ ...configured, fetchFn: throwing as never })).resolves.toMatchObject({ status: 'degraded' });
  });

  it('missing or implausible configuration is degraded without calling anything', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 200 }));
    await expect(checkHealth({ fetchFn: fetchFn as never })).resolves.toEqual({ status: 'degraded', checks: { app: 'ok', backend: 'not_configured' } });
    resetHealthCache();
    await expect(checkHealth({ supabaseUrl: 'http://169.254.169.254', supabaseAnonKey: 'k', fetchFn: fetchFn as never })).resolves.toMatchObject({ checks: { backend: 'not_configured' } });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('caches briefly so polling cannot hammer the backend, then rechecks', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 200 }));
    const now = 1_000_000;
    await checkHealth({ ...configured, fetchFn: fetchFn as never, now });
    await checkHealth({ ...configured, fetchFn: fetchFn as never, now: now + HEALTH_CACHE_MS - 1 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await checkHealth({ ...configured, fetchFn: fetchFn as never, now: now + HEALTH_CACHE_MS });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe('error boundaries per route group', () => {
  const error = Object.assign(new Error(`raw detail for ${EMAIL}`), { digest: '4242' });
  const render = (Screen: typeof PortalError) =>
    renderToStaticMarkup(createElement(SupportEmailProvider, { email: 'support@scopeiron.ca', children: createElement(Screen, { error, reset: () => {} }) }));

  it.each([
    ['auth', AuthError, 'Back to sign in', '/login'],
    ['setup', SetupError, 'Back to setup', '/onboarding'],
    ['print', PrintError, 'Back to Command Center', '/'],
  ])('%s offers a retry, a way out and support, never the raw error', (_name, Screen, label, href) => {
    const html = render(Screen as typeof PortalError);
    expect(html).toContain('Something went wrong');
    expect(html).toContain('Try again');
    expect(html).toContain(label);
    expect(html).toContain(`href="${href}"`);
    expect(html).toContain('support@scopeiron.ca');
    expect(html).toContain('Reference: 4242');
    expect(html).not.toContain(EMAIL);
    expect(html).not.toContain('raw detail');
  });

  it('portal offers a retry and support, with no Command Center a customer cannot open', () => {
    const html = render(PortalError);
    expect(html).toContain('Try again');
    expect(html).toContain('company that sent you this link');
    expect(html).toContain('support@scopeiron.ca');
    expect(html).not.toContain('Command Center');
    expect(html).not.toContain(EMAIL);
  });

  it('every boundary reports through ErrorView once, including the global one', () => {
    const view = readFileSync('components/error-view.tsx', 'utf8');
    expect(view).toContain('Sentry.captureException(error)');
    expect(view).toContain('captured.has(error)');
    const global = readFileSync('app/global-error.tsx', 'utf8');
    expect(global).not.toContain('captureException');
    for (const file of ['app/error.tsx', 'app/(app)/error.tsx', 'app/(auth)/error.tsx', 'app/(setup)/error.tsx', 'app/portal/error.tsx', 'app/print/error.tsx']) {
      expect(readFileSync(file, 'utf8'), file).toContain('ErrorView');
    }
  });
});

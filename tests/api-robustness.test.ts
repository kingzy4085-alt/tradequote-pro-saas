import { describe, expect, it, vi } from 'vitest';
import {
  BodyTooLargeError,
  InvalidJsonError,
  MemoryRateLimiter,
  checkPublicBurst,
  isRecordId,
  isUuid,
  parseBoundedInt,
  parseClientIp,
  parseIdempotencyKey,
  publicBurstRule,
  readJsonCapped,
  readJsonObject,
} from '@/lib/api-guard';
import { dbError, rateLimited, readJson, requireApi } from '@/lib/api';
import { parsePage } from '@/lib/pagination';
import { checkRateLimit, checkRateLimitStrict, clientIp, consumeUserRateLimit, hashForLimit } from '@/lib/rate-limit';
import { hasRank } from '@/lib/roles';

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('https://app.test/api/x', { method: 'POST', body, headers });

describe('capped JSON bodies', () => {
  it('reads a normal object and an empty body as {}', async () => {
    expect(await readJson(post('{"a":1}'), 100)).toEqual({ a: 1 });
    expect(await readJson(post(''), 100)).toEqual({});
    expect(await readJsonObject(post('{"a":1}'), 100)).toEqual({ a: 1 });
  });

  it('refuses by declared size and by real streamed size, as a RangeError for existing 413 catches', async () => {
    await expect(readJson(post('{}', { 'content-length': '999999' }), 100)).rejects.toBeInstanceOf(RangeError);
    // No content-length to trust: the cap is enforced while streaming.
    const chunked = new Request('https://app.test/api/x', {
      method: 'POST',
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"pad":"' + 'x'.repeat(500)));
          controller.enqueue(new TextEncoder().encode('x'.repeat(500) + '"}'));
          controller.close();
        },
      }),
      // @ts-expect-error Node fetch requires duplex for a stream body
      duplex: 'half',
    });
    await expect(readJsonCapped(chunked, 100)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it('counts bytes, not characters', async () => {
    await expect(readJson(post(JSON.stringify('é'.repeat(60))), 100)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it('malformed JSON and non-object top levels are a plain InvalidJsonError', async () => {
    await expect(readJson(post('{nope'), 100)).rejects.toBeInstanceOf(InvalidJsonError);
    await expect(readJsonObject(post('[1,2]'), 100)).rejects.toBeInstanceOf(InvalidJsonError);
    await expect(readJsonObject(post('"text"'), 100)).rejects.toBeInstanceOf(InvalidJsonError);
    await expect(readJsonObject(post('null'), 100)).rejects.toBeInstanceOf(InvalidJsonError);
  });

  it('an invalid cap is a programming error, never an unlimited body', async () => {
    await expect(readJson(post('{}'), 0)).rejects.toBeInstanceOf(RangeError);
    await expect(readJson(post('{}'), Number.NaN)).rejects.toBeInstanceOf(RangeError);
  });
});

describe('strict parsing helpers', () => {
  it('accepts real UUIDs and bounded legacy ids, rejects the rest before Postgres sees them', () => {
    expect(isUuid('22222222-2222-4222-8222-222222222222')).toBe(true);
    expect(isUuid('00000000-0000-0000-0000-000000000000')).toBe(false);
    expect(isUuid('22222222-2222-4222-8222-22222222222')).toBe(false);
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isRecordId('42')).toBe(true);
    expect(isRecordId('9223372036854775807')).toBe(true);
    expect(isRecordId('9223372036854775808')).toBe(false);
    expect(isRecordId('99999999999999999999999')).toBe(false);
    expect(isRecordId('042')).toBe(false);
    expect(isRecordId('-1')).toBe(false);
    expect(isRecordId('1e3')).toBe(false);
    expect(isRecordId(null)).toBe(false);
  });

  it('bounded ints are plain decimal only', () => {
    const opts = { min: 1, max: 200 };
    expect(parseBoundedInt('50', opts)).toBe(50);
    expect(parseBoundedInt(50, opts)).toBe(50);
    for (const bad of ['0x10', '1e2', '5.5', ' 5x', '', 'Infinity', 5.5, Number.NaN, null, undefined]) {
      expect(parseBoundedInt(bad, opts)).toBeNull();
    }
    expect(parseBoundedInt('201', opts)).toBeNull();
    expect(parseBoundedInt('0', opts)).toBeNull();
  });

  it('idempotency keys are bounded and printable', () => {
    const h = (v?: string) => ({ get: () => v ?? null });
    expect(parseIdempotencyKey(h('pay-2026-0001-abcd'))).toBe('pay-2026-0001-abcd');
    expect(parseIdempotencyKey(h())).toBeNull();
    expect(parseIdempotencyKey(h('short'))).toBeNull();
    expect(parseIdempotencyKey(h('has spaces in it ok'))).toBeNull();
    expect(parseIdempotencyKey(h('x'.repeat(200)))).toBeNull();
  });
});

describe('pagination caps', () => {
  const p = (s: string) => parsePage(new URLSearchParams(s));
  it('keeps the established clamps', () => {
    expect(p('')).toEqual({ limit: 100, offset: 0 });
    expect(p('limit=9999&offset=-5')).toEqual({ limit: 200, offset: 0 });
    expect(p('limit=junk&offset=junk')).toEqual({ limit: 100, offset: 0 });
    expect(p('limit=0&offset=2.5')).toEqual({ limit: 100, offset: 2 });
  });
  it('hex, exponents and Infinity fall back instead of parsing', () => {
    expect(p('limit=0x10')).toEqual({ limit: 100, offset: 0 });
    expect(p('limit=1e2')).toEqual({ limit: 100, offset: 0 });
    expect(p('limit=Infinity&offset=Infinity')).toEqual({ limit: 100, offset: 0 });
    expect(p('limit=99999999999999999999')).toEqual({ limit: 100, offset: 0 });
    expect(p('offset=999999999')).toEqual({ limit: 100, offset: 1_000_000 });
  });
});

describe('auth rank fails closed', () => {
  it('hasRank rejects unknown roles and unset minimums', () => {
    expect(hasRank('owner', 5)).toBe(true);
    expect(hasRank('electrician', 2)).toBe(false);
    expect(hasRank('owner', Number.NaN)).toBe(false);
    expect(hasRank('owner', 0)).toBe(false);
    expect(hasRank('owner', 6)).toBe(false);
    expect(hasRank('superuser' as never, 1)).toBe(false);
  });

  it('requireApi refuses an invalid minRank before touching the session', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const minRank of [0, 6, Number.NaN, 2.5]) {
      const res = (await requireApi({ minRank })) as Response;
      expect(res.status).toBe(500);
    }
    vi.restoreAllMocks();
  });
});

describe('database error mapping', () => {
  it('keeps a plain user-facing database message, drops internal-looking ones', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ok = dbError({ code: 'P0001', message: 'This daily log is signed and cannot be changed' }, 'saving');
    expect(ok.status).toBe(409);
    expect((await ok.json()).error).toContain('signed');
    for (const message of [
      'duplicate key value violates unique constraint "leads_pkey"',
      'relation "public.leads" does not exist',
      'x'.repeat(400),
      'line one\nline two with detail',
    ]) {
      const res = dbError({ code: 'P0001', message }, 'saving');
      const body = await res.json();
      expect(body.error).not.toContain('constraint');
      expect(body.error).not.toContain('relation');
      expect(body.error.length).toBeLessThan(120);
    }
    vi.restoreAllMocks();
  });

  it('maps collisions and busy-database errors to retryable answers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(dbError({ code: '40001', message: 'internal' }, 'saving').status).toBe(409);
    expect(dbError({ code: '40P01', message: 'internal' }, 'saving').status).toBe(409);
    expect(dbError({ code: '57014', message: 'internal' }, 'saving').status).toBe(503);
    expect(dbError({ code: 'PGRST116', message: 'internal' }, 'loading').status).toBe(404);
    expect(dbError({ code: '22001', message: 'internal' }, 'saving').status).toBe(400);
    const unknown = dbError({ code: 'XX000', message: 'secret internals' }, 'saving');
    expect(unknown.status).toBe(500);
    expect((await unknown.json()).error).toBe('Could not complete saving');
    expect(unknown.headers.get('cache-control')).toBe('no-store');
    vi.restoreAllMocks();
  });

  it('rateLimited carries Retry-After and no-store', () => {
    const res = rateLimited(120);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('120');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(rateLimited(Number.NaN).headers.get('retry-after')).toBe('3600');
  });
});

describe('client address parsing', () => {
  const h = (headers: Record<string, string>) => ({ get: (n: string) => headers[n] ?? null });
  it('takes the first forwarded address when it is a real IP', () => {
    expect(parseClientIp(h({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }))).toBe('1.2.3.4');
    expect(clientIp(new Request('https://x.test', { headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' } }))).toBe('1.2.3.4');
    expect(parseClientIp(h({ 'x-real-ip': '9.9.9.9' }))).toBe('9.9.9.9');
    expect(parseClientIp(h({ 'x-forwarded-for': '[2001:db8::1]:443' }))).toBe('2001:db8::1');
    expect(parseClientIp(h({ 'x-forwarded-for': '1.2.3.4:5678' }))).toBe('1.2.3.4');
  });
  it('garbage never becomes a bucket key', () => {
    expect(parseClientIp(h({}))).toBe('unknown');
    expect(parseClientIp(h({ 'x-forwarded-for': 'not-an-ip, 5.6.7.8' }))).toBe('unknown');
    expect(parseClientIp(h({ 'x-forwarded-for': '999.1.1.1' }))).toBe('unknown');
    expect(parseClientIp(h({ 'x-forwarded-for': '01.2.3.4' }))).toBe('unknown');
    expect(parseClientIp(h({ 'x-forwarded-for': 'a'.repeat(500) }))).toBe('unknown');
  });
});

describe('database rate limiter', () => {
  const client = (result: { data?: unknown; error?: unknown }) =>
    ({ rpc: vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null })) }) as never;

  it('allows within the limit and denies past it', async () => {
    expect(await checkRateLimit(client({ data: true }), 'leads:ip:abc', 5, 3600)).toBe(true);
    expect(await checkRateLimit(client({ data: false }), 'leads:ip:abc', 5, 3600)).toBe(false);
  });

  it('a limiter failure or empty answer follows the fail mode, never a silent yes in strict mode', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await checkRateLimit(client({ error: { message: 'down' } }), 'k', 5, 60)).toBe(true);
    expect(await checkRateLimitStrict(client({ error: { message: 'down' } }), 'k', 5, 60)).toBe(false);
    expect(await checkRateLimit(client({ data: null }), 'k', 5, 60)).toBe(true);
    expect(await checkRateLimitStrict(client({ data: null }), 'k', 5, 60)).toBe(false);
    expect(await consumeUserRateLimit(client({ error: { message: 'down' } }), 'ai', { failClosed: true })).toBe(false);
    vi.restoreAllMocks();
  });

  it('invalid arguments allow nothing and never reach the database', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const c = client({ data: true });
    expect(await checkRateLimit(c, '', 5, 60)).toBe(false);
    expect(await checkRateLimit(c, 'leads:ip:someone@example.ca', 5, 60)).toBe(false);
    expect(await checkRateLimit(c, 'k', 0, 60)).toBe(false);
    expect(await checkRateLimit(c, 'k', 5, 0)).toBe(false);
    expect(await checkRateLimit(c, 'k', 5.5, 60)).toBe(false);
    expect(await consumeUserRateLimit(c, 'nope' as never)).toBe(false);
    expect((c as { rpc: ReturnType<typeof vi.fn> }).rpc).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('hashes are namespaced and case-insensitive', () => {
    expect(hashForLimit('Person@Example.ca')).toBe(hashForLimit('person@example.ca'));
    expect(hashForLimit('person@example.ca', 'leads')).not.toBe(hashForLimit('person@example.ca', 'breakdown'));
    expect(hashForLimit('person@example.ca')).not.toContain('@');
  });
});

describe('middleware burst limiter', () => {
  it('only the public write endpoints (and vendor prices) have burst rules', () => {
    expect(publicBurstRule('/api/leads', 'POST')?.bucket).toBe('leads');
    expect(publicBurstRule('/api/leads/breakdown', 'POST')?.bucket).toBe('breakdown');
    expect(publicBurstRule('/api/events', 'POST')?.bucket).toBe('events');
    expect(publicBurstRule('/api/portal/abc', 'POST')?.bucket).toBe('portal');
    expect(publicBurstRule('/api/email/unsubscribe', 'POST')?.bucket).toBe('unsubscribe');
    expect(publicBurstRule('/api/tools/vendor-prices', 'GET')?.bucket).toBe('vendor-prices');
    expect(publicBurstRule('/api/leads', 'GET')).toBeNull();
    expect(publicBurstRule('/api/records/projects', 'POST')).toBeNull();
    expect(publicBurstRule('/api/stripe/webhook', 'POST')).toBeNull();
    expect(publicBurstRule('/api/health', 'GET')).toBeNull();
  });

  it('allows up to the ceiling, then denies with a retry delay, per address', () => {
    const limiter = new MemoryRateLimiter();
    const req = (ip: string) => ({
      pathname: '/api/leads',
      method: 'POST',
      headers: { get: (n: string) => (n === 'x-forwarded-for' ? ip : null) },
    });
    const now = 1_700_000_000_000;
    for (let i = 0; i < 20; i++) expect(checkPublicBurst(limiter, req('1.2.3.4'), now)?.allowed).toBe(true);
    const denied = checkPublicBurst(limiter, req('1.2.3.4'), now);
    expect(denied?.allowed).toBe(false);
    expect(denied?.retryAfterSeconds).toBeGreaterThan(0);
    expect(checkPublicBurst(limiter, req('5.6.7.8'), now)?.allowed).toBe(true);
    // Next window, same address is allowed again.
    expect(checkPublicBurst(limiter, req('1.2.3.4'), now + 61_000)?.allowed).toBe(true);
  });

  it('an unknown address shares a much larger allowance', () => {
    const limiter = new MemoryRateLimiter();
    const req = { pathname: '/api/leads', method: 'POST', headers: { get: () => null } };
    const now = 1_700_000_000_000;
    for (let i = 0; i < 21; i++) expect(checkPublicBurst(limiter, req, now)?.allowed).toBe(true);
  });

  it('misconfiguration denies, and key count stays bounded', () => {
    const limiter = new MemoryRateLimiter(3);
    expect(limiter.check('', 5, 60_000).allowed).toBe(false);
    expect(limiter.check('k', 0, 60_000).allowed).toBe(false);
    const now = 1_700_000_000_000;
    for (let i = 0; i < 50; i++) limiter.check(`key-${i}`, 5, 60_000, now);
    expect(limiter.check('key-49', 5, 60_000, now).allowed).toBe(true);
  });
});

/**
 * Shared API guards: body caps, strict parsing, and a best-effort burst limiter.
 *
 * Edge-safe on purpose (no Node imports) so middleware can use the limiter and
 * the IP parser. Nothing here touches the database, the network, or secrets.
 * The Postgres limiter in lib/rate-limit.ts stays the authoritative limit;
 * the in-memory limiter below only sheds floods before they reach a route,
 * per server instance, and resets whenever that instance restarts.
 */

/** Thrown when a request body passes its byte cap. A RangeError so existing route catches keep mapping it to 413. */
export class BodyTooLargeError extends RangeError {
  constructor() {
    super('Request body too large');
    this.name = 'BodyTooLargeError';
  }
}

/** Thrown when a body is not valid JSON. Message carries no parser detail or body excerpt. */
export class InvalidJsonError extends SyntaxError {
  constructor() {
    super('Invalid JSON');
    this.name = 'InvalidJsonError';
  }
}

/** Hard ceiling for any JSON body, whatever a caller asks for. Uploads use form data, not this path. */
export const MAX_JSON_BYTES = 2_000_000;

function checkedCap(maxBytes: number): number {
  if (!Number.isInteger(maxBytes) || maxBytes < 1) throw new RangeError('Invalid body size limit');
  return Math.min(maxBytes, MAX_JSON_BYTES);
}

/**
 * Reads a request body with a real byte cap. The declared content-length is
 * only a fast path: a missing or lying header (chunked encoding) is caught by
 * counting bytes as they stream in and cancelling the moment the cap passes,
 * so an oversized body is never fully buffered first.
 */
export async function readBodyCapped(request: Request, maxBytes: number): Promise<string> {
  const cap = checkedCap(maxBytes);
  const declared = request.headers.get('content-length');
  if (declared !== null && /^\d+$/.test(declared.trim()) && Number(declared) > cap) throw new BodyTooLargeError();
  if (!request.body) {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > cap) throw new BodyTooLargeError();
    return text;
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) {
        await reader.cancel().catch(() => undefined);
        throw new BodyTooLargeError();
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return text + decoder.decode();
}

/** Capped JSON body. An empty body reads as {} (routes have always treated it that way). */
export async function readJsonCapped(request: Request, maxBytes = 200_000): Promise<unknown> {
  const text = await readBodyCapped(request, maxBytes);
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new InvalidJsonError();
  }
}

/** Like readJsonCapped, but the top level must be a JSON object: arrays and scalars are a 400, not a cast. */
export async function readJsonObject(request: Request, maxBytes = 200_000): Promise<Record<string, unknown>> {
  const value = await readJsonCapped(request, maxBytes);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidJsonError();
  return value as Record<string, unknown>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

/** A real UUID (version 1-5, proper variant, not the nil UUID). Anything else must never reach a uuid column. */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && value.toLowerCase() !== NIL_UUID && UUID_RE.test(value);
}

/**
 * A record id as routes accept it: a UUID, or a legacy numeric id that fits a
 * signed 64-bit integer. The digit cap matters: an unbounded digit string
 * passes a regex, then fails inside Postgres as an out-of-range integer.
 */
export function isRecordId(value: unknown): value is string {
  if (isUuid(value)) return true;
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)) return false;
  return BigInt(value) <= BigInt('9223372036854775807');
}

/**
 * Strict decimal integer from user input: no hex, no exponents, no decimals,
 * no surrounding junk. Returns null instead of NaN so callers must decide.
 */
export function parseBoundedInt(value: unknown, opts: { min: number; max: number }): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= opts.min && value <= opts.max ? value : null;
  }
  if (typeof value !== 'string' || !/^-?\d{1,15}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return Number.isSafeInteger(n) && n >= opts.min && n <= opts.max ? n : null;
}

/**
 * A client-supplied Idempotency-Key worth storing: printable, bounded, and
 * long enough to be unique. Returns null when absent or malformed; the caller
 * decides whether the operation may proceed without one. Never log the raw key.
 */
export function parseIdempotencyKey(headers: { get(name: string): string | null }): string | null {
  const raw = headers.get('idempotency-key');
  if (!raw) return null;
  const key = raw.trim();
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(key) ? key : null;
}

function isIpv4(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255 && (p === '0' || !p.startsWith('0')));
}

function isIpv6(value: string): boolean {
  if (!value.includes(':') || value.length > 45) return false;
  // Zone ids (%eth0) identify an interface, not a caller; drop before checking.
  const addr = value.split('%')[0];
  if (!/^[0-9a-fA-F:.]+$/.test(addr)) return false;
  const halves = addr.split('::');
  if (halves.length > 2) return false;
  const groups = (s: string) => (s === '' ? [] : s.split(':'));
  const all = [...groups(halves[0]), ...(halves[1] !== undefined ? groups(halves[1]) : [])];
  if (halves.length === 1 && all.length !== 8 && !(all.length === 7 && isIpv4(all[6]))) return false;
  if (halves.length === 2 && all.length > 7) return false;
  return all.every((g, i) => (/^[0-9a-fA-F]{1,4}$/.test(g)) || (i === all.length - 1 && isIpv4(g)));
}

/** One validated IP address, or null. Brackets and an IPv4 port are stripped; garbage is never a bucket key. */
export function parseIp(value: string | null | undefined): string | null {
  if (!value) return null;
  let v = value.trim().toLowerCase();
  if (v.startsWith('[') && v.includes(']')) v = v.slice(1, v.indexOf(']'));
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(v)) v = v.slice(0, v.lastIndexOf(':'));
  if (isIpv4(v) || isIpv6(v)) return v;
  return null;
}

/**
 * The caller's address as reported by the hosting proxy, validated. The first
 * x-forwarded-for entry is the client as the platform reports it; if that
 * entry is garbage the rest of the chain is not trusted either (it is the
 * part a sender can forge), so fall back to x-real-ip, then 'unknown'.
 */
export function parseClientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = parseIp(forwarded.split(',')[0]);
    if (first) return first;
  }
  return parseIp(headers.get('x-real-ip')) ?? 'unknown';
}

export interface BurstDecision {
  allowed: boolean;
  /** Seconds until the current window ends; 0 when allowed. */
  retryAfterSeconds: number;
  remaining: number;
}

interface Window {
  start: number;
  hits: number;
}

/**
 * Fixed-window in-memory limiter. Best-effort flood shedding only: each
 * server instance counts separately and a restart forgets everything, so
 * limits here sit well above the authoritative database limits. Key count is
 * capped so a flood of distinct keys cannot grow memory without bound.
 */
export class MemoryRateLimiter {
  private windows = new Map<string, Window>();
  constructor(private maxKeys = 10_000) {}

  check(key: string, limit: number, windowMs: number, now = Date.now()): BurstDecision {
    // A misconfigured limiter must not silently become no limiter.
    if (!key || !Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
      return { allowed: false, retryAfterSeconds: 60, remaining: 0 };
    }
    const start = Math.floor(now / windowMs) * windowMs;
    let win = this.windows.get(key);
    if (!win || win.start !== start) {
      if (!win && this.windows.size >= this.maxKeys) this.evict(start);
      win = { start, hits: 0 };
      this.windows.set(key, win);
    }
    win.hits += 1;
    const allowed = win.hits <= limit;
    return {
      allowed,
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((start + windowMs - now) / 1000)),
      remaining: Math.max(0, limit - win.hits),
    };
  }

  private evict(currentStart: number) {
    for (const [key, win] of this.windows) {
      if (win.start !== currentStart) this.windows.delete(key);
    }
    // Still full of live keys: drop the oldest-inserted rather than grow.
    while (this.windows.size >= this.maxKeys) {
      const oldest = this.windows.keys().next().value;
      if (oldest === undefined) break;
      this.windows.delete(oldest);
    }
  }

  /** Test hook: forget every window. */
  reset() {
    this.windows.clear();
  }
}

export interface BurstRule {
  bucket: string;
  limit: number;
  windowMs: number;
}

const MINUTE = 60_000;

/**
 * Burst ceilings for the unauthenticated write endpoints, per caller address
 * per minute. Each sits far above the route's database limit (leads 5/hour,
 * breakdown 5-10/hour, events 120/hour) so a real visitor never meets this
 * one; it exists to stop a flood reaching the database limiter at all.
 * Authenticated routes are not listed: they already require a session, and
 * throttling them here could lock a whole crew behind one shop address.
 */
export function publicBurstRule(pathname: string, method: string): BurstRule | null {
  const write = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  if (!write) {
    return pathname === '/api/tools/vendor-prices' ? { bucket: 'vendor-prices', limit: 300, windowMs: MINUTE } : null;
  }
  if (pathname === '/api/leads') return { bucket: 'leads', limit: 20, windowMs: MINUTE };
  if (pathname === '/api/leads/breakdown') return { bucket: 'breakdown', limit: 20, windowMs: MINUTE };
  if (pathname === '/api/events') return { bucket: 'events', limit: 300, windowMs: MINUTE };
  if (pathname === '/api/email/unsubscribe' || pathname === '/api/email/stop-reminders') return { bucket: 'unsubscribe', limit: 30, windowMs: MINUTE };
  if (pathname.startsWith('/api/portal/')) return { bucket: 'portal', limit: 60, windowMs: MINUTE };
  return null;
}

/**
 * One burst decision for a request. With no proxy-reported address every
 * visitor would share a bucket, so that case gets a much larger allowance:
 * it still caps a flood without locking real clients out (same approach as
 * the portal's database limit).
 */
export function checkPublicBurst(
  limiter: MemoryRateLimiter,
  input: { pathname: string; method: string; headers: { get(name: string): string | null } },
  now = Date.now(),
): BurstDecision | null {
  const rule = publicBurstRule(input.pathname, input.method);
  if (!rule) return null;
  const ip = parseClientIp(input.headers);
  const limit = ip === 'unknown' ? rule.limit * 20 : rule.limit;
  return limiter.check(`${rule.bucket}:${ip}`, limit, rule.windowMs, now);
}

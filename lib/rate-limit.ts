import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseClientIp } from '@/lib/api-guard';

/**
 * Postgres-backed limits (see 20261104000050_hardening.sql). By default, if
 * the check itself fails, the request goes through and the failure is logged:
 * a limiter outage should not stop a contractor signing up, and the database
 * would be the next thing to fail anyway. Callers guarding something costly
 * or abusable (sending email, spending AI credit) should pass
 * { failClosed: true } or use checkRateLimitStrict, so a limiter outage
 * closes that door instead of opening it.
 */

export interface RateLimitOptions {
  failClosed?: boolean;
}

function validArgs(key: string, limit: number, windowSeconds: number): boolean {
  return (
    typeof key === 'string' &&
    key.length >= 1 &&
    key.length <= 200 &&
    // Keys are stored; they must be hashes or ids, never an email or address.
    !key.includes('@') &&
    Number.isInteger(limit) &&
    limit >= 1 &&
    limit <= 1_000_000 &&
    Number.isInteger(windowSeconds) &&
    windowSeconds >= 1 &&
    windowSeconds <= 31 * 86_400
  );
}

/** Server only, with the service-role client. Returns false when over the limit. */
export async function checkRateLimit(
  admin: SupabaseClient,
  key: string,
  limit: number,
  windowSeconds: number,
  opts: RateLimitOptions = {},
): Promise<boolean> {
  // A limit that was never really set allows nothing, rather than everything.
  if (!validArgs(key, limit, windowSeconds)) {
    console.error('Rate limit called with invalid arguments');
    return false;
  }
  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await admin.rpc('check_rate_limit', { p_key: key, p_limit: limit, p_window_seconds: windowSeconds }));
  } catch (err) {
    error = err;
  }
  if (error || typeof data !== 'boolean') {
    console.error('Rate limit check failed', error ?? 'limiter returned no answer');
    return !opts.failClosed;
  }
  return data;
}

/** checkRateLimit that closes the door when the limiter itself is unreachable. */
export async function checkRateLimitStrict(admin: SupabaseClient, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  return checkRateLimit(admin, key, limit, windowSeconds, { failClosed: true });
}

const USER_BUCKETS = ['invite', 'onboarding', 'ai'] as const;

/** The signed-in user's own allowance, with limits set in the database. */
export async function consumeUserRateLimit(
  supabase: SupabaseClient,
  bucket: (typeof USER_BUCKETS)[number],
  opts: RateLimitOptions = {},
): Promise<boolean> {
  if (!(USER_BUCKETS as readonly string[]).includes(bucket)) {
    console.error('Rate limit called with an unknown bucket');
    return false;
  }
  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await supabase.rpc('consume_user_rate_limit', { p_bucket: bucket }));
  } catch (err) {
    error = err;
  }
  if (error || typeof data !== 'boolean') {
    console.error('Rate limit check failed', error ?? 'limiter returned no answer');
    return !opts.failClosed;
  }
  return data;
}

/**
 * Hashed so limiter rows hold no addresses. The optional namespace keeps the
 * same address in different buckets from producing the same stored hash.
 * Note: an unsalted hash of an email is still guessable by someone holding
 * the table; it keeps addresses out of logs and casual reads, nothing more.
 */
export function hashForLimit(value: string, namespace = ''): string {
  return createHash('sha256').update(`${namespace}:${value.trim().toLowerCase()}`).digest('hex').slice(0, 32);
}

/** The caller's validated address as reported by the hosting proxy, or 'unknown'. */
export function clientIp(request: Request): string {
  return parseClientIp(request.headers);
}

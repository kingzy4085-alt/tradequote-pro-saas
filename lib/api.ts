import { NextResponse } from 'next/server';
import { BodyTooLargeError, InvalidJsonError, readJsonCapped, readJsonObject } from '@/lib/api-guard';
import { getContext, type AppContext } from '@/lib/context';
import { hasRank } from '@/lib/roles';

export { BodyTooLargeError, InvalidJsonError, readJsonObject };

export function jsonError(status: number, error: string, details?: unknown, headers?: Record<string, string>) {
  return NextResponse.json(
    { error, ...(details ? { details } : {}) },
    { status, headers: { 'Cache-Control': 'no-store', ...headers } },
  );
}

/** 429 with a plain message and Retry-After. Never name the limit or the bucket: that teaches a flooder the ceiling. */
export function rateLimited(retryAfterSeconds = 3600, error = 'Too many requests. Try again later.') {
  const retry = Number.isFinite(retryAfterSeconds) ? Math.min(Math.max(Math.ceil(retryAfterSeconds), 1), 86_400) : 3600;
  return jsonError(429, error, undefined, { 'Retry-After': String(retry) });
}

/**
 * Returns the caller's context, or the error Response to send back.
 * `minRank` is the lowest role rank allowed; `write` also requires an active subscription or trial.
 * A rank outside 1-5 is a programming error and fails closed: nobody gets in
 * on a guard that was never really set.
 */
export async function requireApi(opts: { minRank: number; write?: boolean }): Promise<AppContext | Response> {
  if (!Number.isInteger(opts.minRank) || opts.minRank < 1 || opts.minRank > 5) {
    console.error('requireApi called with an invalid minRank');
    return jsonError(500, 'Server is not configured correctly');
  }
  let result;
  try {
    result = await getContext();
  } catch (err) {
    console.error('Context resolution failed', err);
    return jsonError(500, 'Server is not configured correctly');
  }
  if (result.status === 'signed-out') return jsonError(401, 'Sign in required');
  if (result.status === 'error') return jsonError(503, 'We could not reach the server just now. Try again in a moment.');
  if (result.status === 'no-company') return jsonError(403, 'Finish setting up your company first');
  const { ctx } = result;
  if (!hasRank(ctx.role, opts.minRank)) return jsonError(403, 'Your role does not have access to this');
  if (opts.write && !ctx.canWrite) return jsonError(402, 'Your trial or subscription has ended. Update billing to keep editing.');
  return ctx;
}

/**
 * A database-raised message meant for the user (P0001/22023), kept only while
 * it still looks like one: one short line, no control characters, and none of
 * the vocabulary of an internal error. Anything else becomes the generic text.
 */
function userDbMessage(message: unknown, fallback: string): string {
  if (typeof message !== 'string') return fallback;
  const clean = message.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (!clean || clean.length > 300) return fallback;
  if (/relation|constraint|column|syntax|duplicate key|violates|sqlstate|pg_|postgres|supabase|stack|at Object\.|node_modules/i.test(clean)) return fallback;
  return clean;
}

/** Turns a Supabase/PostgREST error into a safe client response without leaking internals. */
export function dbError(error: { code?: string; message: string }, action: string) {
  console.error("Database error while " + action + ":", error);
  if (error.code === '42501' || error.code === '28000') return jsonError(403, 'You do not have permission to do that');
  if (error.code === '23505') return jsonError(409, 'That record already exists');
  if (error.code === '23503') return jsonError(409, 'Other records are still linked to this one. Move or delete them first.');
  // Rules the database enforces itself (e.g. a signed daily log) raise P0001 with a message meant for the user
  if (error.code === 'P0001') return jsonError(409, userDbMessage(error.message, 'That change is not allowed right now'));
  if (error.code === 'P0002' || error.code === 'PGRST116') return jsonError(404, 'Not found');
  if (error.code === '22023') return jsonError(400, userDbMessage(error.message, 'Some values were not valid'));
  if (['23502', '23514', '22P02', '22007', '22008', '22003', '22001', '22012'].includes(error.code ?? '')) {
    return jsonError(400, 'Some values were not valid');
  }
  // Two saves collided, or the database was too busy to finish: safe to retry, not a bad request
  if (error.code === '40001' || error.code === '40P01') return jsonError(409, 'Someone else saved at the same moment. Try again.');
  if (error.code === '57014' || error.code === '53300' || error.code === '53400' || error.code === '57P03') {
    return jsonError(503, 'We could not reach the server just now. Try again in a moment.');
  }
  // Unknown / internal errors: never leak message, details or hint to the client
  return jsonError(500, `Could not complete ${action}`);
}

/**
 * JSON body with a byte cap enforced while streaming (see lib/api-guard.ts):
 * a missing or lying content-length no longer buffers the whole body first.
 * Throws BodyTooLargeError (a RangeError) past the cap, InvalidJsonError on
 * malformed JSON; routes already map those to 413/400.
 */
export async function readJson(request: Request, maxBytes = 200_000): Promise<unknown> {
  return readJsonCapped(request, maxBytes);
}

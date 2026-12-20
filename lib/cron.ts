import { createHash, timingSafeEqual } from 'node:crypto';
import { jsonError } from '@/lib/api';
import { env } from '@/lib/env';

/**
 * True when the request carries the cron secret Vercel/n8n sends. Throws if CRON_SECRET
 * isn't set (or is only whitespace), so every caller fails closed instead of comparing
 * against a guessable blank. Both sides are hashed first, so the comparison is
 * constant-time and doesn't even leak the secret's length through an early exit.
 * Backward compatible: the exact `Bearer <secret>` header that worked before still does.
 */
export function authorizedCron(request: Request): boolean {
  const secret = env.cronSecret();
  if (!secret.trim()) throw new Error('CRON_SECRET is blank. See .env.example.');
  const given = createHash('sha256').update(request.headers.get('authorization') ?? '').digest();
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}

/** For the top of a cron route: returns the error to send back, or null when the caller may run the job. */
export function requireCron(request: Request): Response | null {
  try {
    return authorizedCron(request) ? null : jsonError(401, 'Unauthorized');
  } catch (err) {
    // The message names the missing variable only; the secret itself is never logged.
    console.error('Cron job is not configured', err instanceof Error ? err.message : 'unknown error');
    return jsonError(500, 'Server is not configured correctly');
  }
}

/**
 * For jobs that default to a preview: true unless the caller says exactly false, in the body or as ?dryRun=false.
 * If the two disagree, it stays a dry run.
 */
export function isDryRun(request: Request, bodyValue: unknown): boolean {
  const query = new URL(request.url).searchParams.get('dryRun');
  const given = [query, bodyValue].filter((v) => v !== null && v !== undefined);
  return given.length === 0 || given.some((v) => v !== false && v !== 'false');
}

/**
 * Did a cron job summary report a partial failure? Cron routes answer 200 with counts
 * even when some companies/people failed, which made Vercel/n8n and the daily
 * orchestrator record a clean run. This is the one place that decides: any failed
 * count, running out of time, a truncated sweep, an unrecorded run, or email that
 * was never configured is a failure, however many items succeeded. Unknown or
 * missing fields are not failures, so older summaries keep working.
 */
export function cronSummaryFailed(summary: unknown): boolean {
  if (!summary || typeof summary !== 'object') return false;
  const s = summary as Record<string, unknown>;
  const count = (key: string) => (typeof s[key] === 'number' && (s[key] as number) > 0 ? (s[key] as number) : 0);
  return (
    count('failed') > 0 ||
    count('companiesFailed') > 0 ||
    s.outOfTime === true ||
    s.truncated === true ||
    count('alertsTruncated') > 0 ||
    s.runRecorded === false ||
    s.notConfigured === true ||
    s.healthy === false
  );
}

/**
 * The daily orchestrator's verdict on one internal cron call: the HTTP status alone
 * is not enough, because a job can answer 200 with failed counts in its body (and
 * the trial/digest jobs answer 200 with notConfigured when email settings are
 * missing). `ready: false` from the events job is deliberately not a failure: it
 * means its database file has not been applied yet, which that route documents as
 * nothing to do. Everything else that cronSummaryFailed flags is a failure here.
 */
export function internalCronFailed(status: number, body: unknown): boolean {
  if (status >= 300 || status === 0) return true;
  return cronSummaryFailed(body);
}

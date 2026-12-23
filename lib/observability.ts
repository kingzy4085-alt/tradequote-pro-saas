// Observability guardrails shared by the browser, server and edge Sentry configs, the client-error
// log and the health check. One rule everywhere: an error report may say what broke, never who it
// happened to. Emails, phone numbers, tokens, keys, portal links and record ids are scrubbed out of
// every string before it leaves for Sentry or lands in a log line, and whole fields that only carry
// identity (user, cookies, request body, query string) are dropped, not scrubbed.
//
// This module imports nothing at runtime, so it is safe in the browser bundle and the edge runtime.

/** Placeholder that replaces anything scrubbed, so a reader can tell something was there. */
export const REDACTED = '[redacted]';

// Order matters: specific credential shapes first, then the generic long-token sweep last so it
// cannot eat the placeholders or ordinary long words (a repeated character has no digit, so the
// sweep leaves it alone; real tokens mix letters and digits).
const SCRUBBERS: Array<[RegExp, string]> = [
  // Email addresses
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  // Phone numbers with separators, with or without a leading 1 / area-code brackets
  [/(?:\+?1[-. ])?(?:\(\d{3}\)|\d{3})[-. ]\d{3}[-. ]\d{4}\b/g, '[phone]'],
  // JWTs (Supabase session tokens are these)
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, REDACTED],
  // Known key shapes: Stripe, Supabase, Google, Groq, Brevo, Sentry DSN keys
  [/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g, REDACTED],
  [/\bwhsec_[A-Za-z0-9]{8,}/g, REDACTED],
  [/\bsbp_[A-Za-z0-9]{8,}/g, REDACTED],
  [/\bAIza[A-Za-z0-9_-]{10,}/g, REDACTED],
  [/\bgsk_[A-Za-z0-9]{8,}/g, REDACTED],
  [/\bxkeysib-[A-Za-z0-9-]{8,}/g, REDACTED],
  // Authorization values and named secrets: token=…, "password": "…", api_key: …
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${REDACTED}`],
  [/((?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|password|passwd|api[_-]?key|apikey|authorization|cookie|session)["']?\s*[:=]\s*["']?)[^\s"',;&}\]]+/gi, `$1${REDACTED}`],
  // Client portal links: the token in the path is a credential
  [/(\/portal\/)[^/\s?#]+/g, '$1[token]'],
  // Record ids
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  // Any remaining long mixed letter-and-digit run is treated as a token, not prose
  [/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g, REDACTED],
];

/** Scrubs emails, phones, tokens, keys and record ids out of free text (an error message, a log line). */
export function scrubText(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SCRUBBERS) out = out.replace(pattern, replacement);
  return out;
}

/**
 * A URL safe to report: scheme and host kept (they say which deployment), query and hash dropped
 * whole (that is where tokens and typed searches live), portal tokens and record ids scrubbed.
 * Something that is not a URL is treated as a path.
 */
export function scrubUrl(url: string): string {
  const withoutQuery = url.split(/[?#]/)[0];
  return scrubText(withoutQuery);
}

const SENSITIVE_KEY = /token|secret|password|passwd|api[_-]?key|authorization|cookie|session|email|phone|dsn/i;

/** Deep-scrubs a value headed for Sentry extra/contexts/tags or a structured log field. */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (value === null || typeof value !== 'object' || depth > 4) return value;
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? REDACTED : scrubValue(item, depth + 1);
  }
  return out;
}

// Browser noise that is not an app fault and would only spend the Sentry quota. Chunk-load errors
// are deliberately NOT here: a stale chunk after a deploy is a real customer failure worth seeing.
const NOISE_MESSAGES = [/ResizeObserver loop/i, /Non-Error promise rejection captured/i, /ResizeObserver loop limit exceeded/i];

export function isNoiseMessage(message: string | undefined): boolean {
  return Boolean(message && NOISE_MESSAGES.some((pattern) => pattern.test(message)));
}

interface SentryFrame { filename?: string }
interface SentryExceptionValue { type?: string; value?: string; stacktrace?: { frames?: SentryFrame[] } }
interface SentryBreadcrumb { message?: string; data?: Record<string, unknown> }

/** The slice of a Sentry event this module touches. Structural, so no Sentry import is needed. */
export interface ScrubbableEvent {
  message?: string | { message?: string; params?: unknown[] };
  transaction?: string;
  exception?: { values?: SentryExceptionValue[] };
  breadcrumbs?: SentryBreadcrumb[];
  request?: {
    url?: string;
    query_string?: unknown;
    data?: unknown;
    cookies?: unknown;
    headers?: Record<string, string>;
  };
  user?: unknown;
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  fingerprint?: string[];
}

/**
 * Sentry beforeSend for every runtime. Returns null to drop browser noise and extension errors;
 * otherwise returns the event with identity dropped and every remaining string scrubbed.
 */
export function scrubSentryEvent<T extends ScrubbableEvent>(event: T): T | null {
  const values = event.exception?.values ?? [];
  const firstMessage = typeof event.message === 'string' ? event.message : event.message?.message;
  if (isNoiseMessage(firstMessage) || values.some((value) => isNoiseMessage(value.value))) return null;
  // Errors thrown inside a browser extension are not Scope Iron faults
  const frames = values.flatMap((value) => value.stacktrace?.frames ?? []);
  if (frames.length > 0 && frames.every((frame) => /^(chrome|moz|safari-web)-extension:/.test(frame.filename ?? ''))) return null;

  if (typeof event.message === 'string') event.message = scrubText(event.message);
  else if (event.message?.message) event.message.message = scrubText(event.message.message);
  for (const value of values) if (value.value) value.value = scrubText(value.value);
  if (event.transaction) event.transaction = scrubUrl(event.transaction);
  if (event.fingerprint) event.fingerprint = event.fingerprint.map(scrubText);

  for (const crumb of event.breadcrumbs ?? []) {
    if (crumb.message) crumb.message = scrubText(crumb.message);
    if (crumb.data) {
      for (const [key, item] of Object.entries(crumb.data)) {
        crumb.data[key] = key === 'url' || key === 'from' || key === 'to'
          ? (typeof item === 'string' ? scrubUrl(item) : item)
          : scrubValue(item);
      }
    }
  }

  if (event.request) {
    if (event.request.url) event.request.url = scrubUrl(event.request.url);
    // The query string, body and cookies carry tokens and typed data; there is no safe subset
    delete event.request.query_string;
    delete event.request.data;
    delete event.request.cookies;
    if (event.request.headers) {
      const kept: Record<string, string> = {};
      for (const [key, item] of Object.entries(event.request.headers)) {
        if (/^(content-type|user-agent|accept-language)$/i.test(key)) kept[key] = scrubText(item);
      }
      event.request.headers = kept;
    }
  }

  // Who it happened to is never reported, even if some integration attached it
  delete event.user;
  if (event.extra) event.extra = scrubValue(event.extra) as Record<string, unknown>;
  if (event.contexts) event.contexts = scrubValue(event.contexts) as Record<string, unknown>;
  if (event.tags) event.tags = scrubValue(event.tags) as Record<string, unknown>;
  return event;
}

/** Sentry beforeSendTransaction: health pings are not worth quota; the rest get the same scrub. */
export function scrubSentryTransaction<T extends ScrubbableEvent>(event: T): T | null {
  if (event.transaction && scrubUrl(event.transaction).includes('/api/health')) return null;
  return scrubSentryEvent(event);
}

/**
 * Tracing is sampled in production only. Preview and development deploys would spend the same
 * quota on throwaway traffic and bury real customer errors.
 */
export function tracesSampleRate(environment: string | undefined): number {
  return environment === 'production' ? 0.1 : 0;
}

/** Options every Sentry config shares, so the three runtimes cannot drift apart. */
export function sentrySharedOptions(environment: string | undefined) {
  return {
    environment,
    sendDefaultPii: false,
    tracesSampleRate: tracesSampleRate(environment),
    maxBreadcrumbs: 30,
    ignoreErrors: NOISE_MESSAGES,
    beforeSend: scrubSentryEvent,
    beforeSendTransaction: scrubSentryTransaction,
  };
}

/**
 * One structured JSON log line for a server failure: event name, error name, scrubbed message and
 * any safe fields (status codes, counts). Never the stack, never a secret, never who it happened to.
 */
export function serverErrorLogLine(event: string, error: unknown, fields: Record<string, unknown> = {}): string {
  const err = (typeof error === 'object' && error !== null ? error : {}) as { name?: unknown; message?: unknown; code?: unknown; status?: unknown };
  return JSON.stringify({
    event,
    error: typeof err.name === 'string' ? err.name : 'Error',
    message: scrubText(typeof err.message === 'string' ? err.message : String(error ?? '')),
    ...(typeof err.code === 'string' || typeof err.code === 'number' ? { code: err.code } : {}),
    ...(typeof err.status === 'number' ? { status: err.status } : {}),
    ...(scrubValue(fields) as Record<string, unknown>),
  });
}

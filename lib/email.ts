// The one way transactional email leaves: Brevo's SMTP API. Fail-closed: anything
// malformed or unconfigured is refused here, before any request, so a caller can
// never record a silent success. No retries in here — retrying a request Brevo may
// already have accepted is how a client gets the same email twice. Callers claim
// before sending and use `uncertain`/`kind` to decide whether releasing the claim
// (and so sending again later) is safe.

export interface OutgoingEmail {
  to: string;
  subject: string;
  /** Plain-text alternative. Required: HTML-only mail is a spam signal and unreadable in text clients. */
  text: string;
  html: string;
  /** Mail the recipient can turn off: marketing, alerts, proposal reminders. Purely transactional mail (a proposal link the client was sent) carries none. */
  unsubscribeUrl?: string;
}

export interface EmailConfig {
  apiKey: string;
  from: string;
  replyTo?: string;
}

/**
 * Why a send failed, in terms a caller can act on:
 * - config: our settings are wrong (missing/invalid key or sender). Nothing was sent; fix and retry.
 * - recipient: Brevo refused the address/content outright. Retrying the same send will fail the same way.
 * - transient: rate-limited. Nothing was sent; retry later.
 * - uncertain: the request may have been accepted but the answer never arrived. Do NOT resend blindly.
 */
export type EmailFailureKind = 'config' | 'recipient' | 'transient' | 'uncertain';

export type SendResult =
  | { ok: true; messageId?: string }
  | { ok: false; error: string; kind: EmailFailureKind; uncertain: boolean };

const ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function parseSender(from: string): { name?: string; email: string } | null {
  const text = (from ?? '').trim();
  const match = text.match(/^(.+?)\s*<\s*([^<>]+)\s*>$/);
  const email = (match ? match[2] : text).trim().toLowerCase();
  if (!ADDRESS.test(email)) return null;
  // A display name goes in a header: flatten it and strip the characters that could break out of it.
  const name = match ? match[1].replace(/["<>\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  return name ? { name, email } : { email };
}

const fail = (kind: EmailFailureKind, error: string): SendResult => ({ ok: false, error, kind, uncertain: kind === 'uncertain' });

export async function sendEmail(config: EmailConfig, email: OutgoingEmail): Promise<SendResult> {
  const apiKey = (config.apiKey ?? '').trim();
  if (!apiKey) return fail('config', 'Email is not configured: BREVO_API_KEY is missing.');
  const sender = parseSender(config.from ?? '');
  if (!sender) return fail('config', 'Email is not configured: EMAIL_FROM is not a valid sender address.');
  const replyTo = config.replyTo?.trim() ? parseSender(config.replyTo) : undefined;
  if (config.replyTo?.trim() && !replyTo) return fail('config', 'Email is not configured: the reply-to address is not valid.');

  const to = (email.to ?? '').trim().toLowerCase();
  if (!ADDRESS.test(to)) return fail('recipient', 'The recipient address is not a valid email address.');
  const subject = (email.subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 250);
  if (!subject) return fail('recipient', 'The email has no subject.');
  if (!email.text?.trim() || !email.html?.trim()) return fail('recipient', 'The email needs both a plain-text and an HTML body.');

  let headers: Record<string, string> | undefined;
  if (email.unsubscribeUrl) {
    // The URL parser would silently encode/strip these; a mangled opt-out link is worse than none.
    if (/[\s<>\u0000-\u001f\u007f]/.test(email.unsubscribeUrl)) return fail('config', 'The unsubscribe link is not a valid URL.');
    let url: URL;
    try {
      url = new URL(email.unsubscribeUrl);
    } catch {
      return fail('config', 'The unsubscribe link is not a valid URL.');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return fail('config', 'The unsubscribe link is not a web URL.');
    headers = { 'List-Unsubscribe': `<${url.toString()}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
  }

  const payload: Record<string, unknown> = {
    sender,
    to: [{ email: to }],
    subject,
    textContent: email.text,
    htmlContent: email.html,
  };
  if (replyTo) payload.replyTo = replyTo;
  if (headers) payload.headers = headers;

  let res: Response;
  try {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    // Timeout or a dropped connection: Brevo may already have queued it.
    return fail('uncertain', `Brevo did not answer: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (res.ok) {
    const body = (await res.json().catch(() => null)) as { messageId?: string } | null;
    return { ok: true, ...(body?.messageId ? { messageId: body.messageId } : {}) };
  }
  const detail = (await res.text().catch(() => '')).slice(0, 300);
  if (res.status === 401 || res.status === 403) return fail('config', `Brevo ${res.status}: ${detail}`);
  // 402 is our account out of credits, never this recipient
  if (res.status === 429 || res.status === 402) return fail('transient', `Brevo ${res.status}: ${detail}`);
  if (res.status >= 500) return fail('uncertain', `Brevo ${res.status}: ${detail}`);
  return fail('recipient', `Brevo ${res.status}: ${detail}`);
}

/** Whether releasing a pre-send claim is safe: the email definitely did not go, and a later retry could work. */
export function claimReleasable(result: SendResult): boolean {
  if (result.ok) return false;
  // Fail closed: only a classified definitely-not-sent failure releases. An
  // unclassified result (no kind) keeps the claim rather than risking a resend.
  return !result.uncertain && (result.kind === 'config' || result.kind === 'transient');
}

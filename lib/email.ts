// Sends email through Brevo's transactional API (https://developers.brevo.com/reference/sendtransacemail).
// Any provider with an HTTP API would do; this is the only place that knows about it.

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Leave out only for mail to the business itself, such as a new lead. */
  unsubscribeUrl?: string;
}

export interface EmailConfig {
  apiKey: string;
  from: string;
  replyTo?: string;
}

/** "Name <a@b.ca>" or "a@b.ca" into Brevo's { name, email }. */
function parseAddress(value: string): { name?: string; email: string } {
  const m = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(value);
  if (m) return m[1] ? { name: m[1].replace(/^"|"$/g, ''), email: m[2].trim() } : { email: m[2].trim() };
  return { email: value.trim() };
}

export async function sendEmail(config: EmailConfig, email: OutgoingEmail): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      // A cached response would mean this email was never sent
      cache: 'no-store',
      headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: parseAddress(config.from),
        to: [{ email: email.to }],
        replyTo: config.replyTo ? parseAddress(config.replyTo) : undefined,
        subject: email.subject,
        textContent: email.text,
        htmlContent: email.html,
        // One-click unsubscribe in Gmail and Outlook
        headers: email.unsubscribeUrl ? { 'List-Unsubscribe': `<${email.unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: `Brevo ${res.status}: ${(await res.text()).slice(0, 300)}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

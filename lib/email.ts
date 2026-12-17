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

function parseSender(from: string): { name?: string; email: string } {
  const match = from.match(/^\s*(.+?)\s*<\s*([^>]+)\s*>\s*$/);
  if (match) return { name: match[1].replace(/^"|"$/g, '').trim(), email: match[2].trim() };
  return { email: from.trim() };
}

export async function sendEmail(config: EmailConfig, email: OutgoingEmail): Promise<{ ok: true } | { ok: false; error: string }> {
  const headers: Record<string, string> | undefined = email.unsubscribeUrl
    ? { 'List-Unsubscribe': `<${email.unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    : undefined;

  try {
    const sender = parseSender(config.from);
    const replyToParsed = config.replyTo ? parseSender(config.replyTo) : undefined;
    const payload: Record<string, unknown> = {
      sender: sender.name ? { name: sender.name, email: sender.email } : { email: sender.email },
      to: [{ email: email.to }],
      subject: email.subject,
      textContent: email.text,
      htmlContent: email.html,
    };
    if (replyToParsed?.email) payload.replyTo = { email: replyToParsed.email, ...(replyToParsed.name ? { name: replyToParsed.name } : {}) };
    if (headers) payload.headers = headers;

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: `Brevo ${res.status}: ${(await res.text()).slice(0, 300)}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

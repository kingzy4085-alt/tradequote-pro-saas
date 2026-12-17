// Tells the business about a new signup on the pricing page. The address stays on the server.
import { sendEmail, type EmailConfig } from '@/lib/email';
import { env } from '@/lib/env';

export interface LeadDetails {
  name: string;
  company: string;
  email: string;
  phone?: string;
}

/** Long enough for a healthy mail server on a serverless host, short enough that a visitor doesn't notice one that isn't. */
export const LEAD_NOTIFY_WAIT_MS = 2_000;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Never throws, and returns within LEAD_NOTIFY_WAIT_MS whatever the mail server does. Not configured means skipped and logged. */
export async function notifyOperatorOfLead(lead: LeadDetails): Promise<void> {
  const to = env.operatorEmail();
  let config: EmailConfig;
  try {
    config = { apiKey: env.brevoApiKey(), from: env.emailFrom(), replyTo: lead.email };
  } catch {
    config = { apiKey: '', from: '' };
  }
  if (!to || !config.apiKey) {
    console.warn('New lead email skipped: set OPERATOR_EMAIL and the email settings.');
    return;
  }

  const details = [`Name: ${lead.name}`, `Company: ${lead.company}`, `Email: ${lead.email}`, ...(lead.phone ? [`Phone: ${lead.phone}`] : [])];
  const send = sendEmail(config, {
    to,
    subject: `New Scope Iron Pro lead: ${lead.company.replace(/\s+/g, ' ')}`,
    text: ['Someone joined the list on the pricing page.', ...details].join('\n'),
    html: `<p>Someone joined the list on the pricing page.</p><p>${details.map(escapeHtml).join('<br>')}</p>`,
  })
    .then((result) => {
      if (!result.ok) console.error(`New lead email failed: ${result.error}`);
    })
    .catch((err) => console.error('New lead email failed', err));

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([send, new Promise((resolve) => (timer = setTimeout(resolve, LEAD_NOTIFY_WAIT_MS)))]);
  clearTimeout(timer);
}

/** Tells n8n about a lead it may follow up. Only call it for someone who agreed to be contacted. Never throws. */
export async function notifyN8nOfLead(lead: object, source: string): Promise<void> {
  const webhookUrl = process.env.N8N_LEAD_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const secret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (secret) headers['X-ScopeIron-Webhook-Secret'] = secret;

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      cache: 'no-store',
      headers,
      body: JSON.stringify({
        event: 'lead.captured',
        source,
        captured_at: new Date().toISOString(),
        lead,
      }),
      signal: AbortSignal.timeout(4_000),
    });
  } catch (err) {
    console.warn('n8n lead webhook skipped/failed', err);
  }
}

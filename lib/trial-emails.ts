// The onboarding emails a company owner gets during the 7-day free trial, and
// the pure logic for which one is due. Sent once a day by /api/cron/trial-emails.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Milestone } from './first-win';
import { planPriceLabel } from './plan';

export interface TrialStep {
  id: string;
  /** The earliest day after signup it can go out. */
  day: number;
  /** What it asks the company to do. Once that is done, the email is never sent. */
  asks?: Milestone;
  subject: string;
  /** Paragraphs; `{name}` and `{company}` are filled in. */
  body: string[];
  cta: { label: string; path: string };
}

/** In the order one job moves. Each sells the next step, not a list of features. */
export const TRIAL_STEPS: TrialStep[] = [
  {
    id: 'welcome',
    day: 0,
    subject: 'Your first estimate is already started',
    body: [
      'Hi {name},',
      `{company} has 7 days of full access, with no card on file and nothing charged automatically. After the trial it is ${planPriceLabel()} CAD/month if you choose to subscribe. There is a priced estimate waiting in your account. Open it, set your own labour rate and markup, and compare the total with the last one you sent.`,
      'That is the only thing to do today.',
    ],
    cta: { label: 'Open my estimate', path: '/estimates' },
  },
  {
    id: 'send-proposal',
    day: 1,
    asks: 'sent',
    subject: 'Send one quote for a signature today',
    body: [
      'Hi {name},',
      'Pick a job you are quoting this week. Open its estimate, press Create proposal, then share the link. Your client reads the scope and signs on their phone, and the signed copy stays on the job.',
      'Want to see it first? Share it with yourself and sign it on your own phone.',
    ],
    cta: { label: 'Send a proposal', path: '/estimates' },
  },
  {
    id: 'change-order',
    day: 3,
    asks: 'change',
    subject: 'The next "while you are here" goes on paper',
    body: [
      'Hi {name},',
      'Your proposal is out. The next time the client asks for one more thing, write it as a change order, price it and get it approved before the work is done. The contract total updates with it.',
    ],
    cta: { label: 'Write a change order', path: '/change-orders' },
  },
  {
    id: 'progress-bill',
    day: 4,
    asks: 'billed',
    subject: 'Bill for the work that is already done',
    body: [
      'Hi {name},',
      'If any of the job is finished, bill for it now. Create an invoice and the holdback and sales tax are worked out for you. The holdback stays on the books until it is due, so it is not forgotten.',
    ],
    cta: { label: 'Create an invoice', path: '/invoices' },
  },
  {
    id: 'margin',
    day: 5,
    asks: 'costed',
    subject: 'Is that job making money?',
    body: [
      'Hi {name},',
      'Add the hours worked, with a pay rate for each person, and approve them. Job Costing then shows what the job has cost against what you are charging, while there is still time to act.',
      'This is a good time to invite whoever runs the work. They log hours on their phone, cannot see your estimates or invoices, and there is no charge per person.',
    ],
    cta: { label: 'Check a job', path: '/job-costing' },
  },
  {
    id: 'ending',
    day: 6,
    subject: 'Your trial ends tomorrow',
    body: [
      'Hi {name},',
      "{company}'s free trial ends tomorrow. Nothing is deleted: after that you can still sign in and read everything, but editing stops until you subscribe.",
      `Subscribing is ${planPriceLabel()} CAD/month on the Billing page, and you can cancel any time from the same page. No card is on file, so nothing is charged unless you subscribe.`,
      'Questions? Email support@scopeiron.ca and we will answer by email.',
    ],
    cta: { label: 'Subscribe', path: '/settings/billing' },
  },
];

const DAY_MS = 86_400_000;

/**
 * The step to send now, or null. `done` is what the company has already done.
 *
 * The first step they have not done is the only one that counts: they are never asked to bill a job they
 * have not quoted, never asked twice, and hear nothing more until they move. The last-day notice always goes, in the final 24 hours before the trial actually ends.
 */
export function dueStep(companyCreatedAt: Date, trialEndsAt: Date, sent: ReadonlySet<string>, done: ReadonlySet<Milestone>, now = new Date()): TrialStep | null {
  if (trialEndsAt <= now) return null;
  const age = Math.floor((now.getTime() - companyCreatedAt.getTime()) / DAY_MS);
  const ending = TRIAL_STEPS.at(-1)!;
  // The ending notice is keyed to when the trial actually ends, not to its age: a
  // shortened trial still gets its warning, and an extended trial is not told
  // "ends tomorrow" on day 6 when it does not. It outranks the step emails. The
  // 36-hour window means a once-a-day run cannot step over it.
  if (trialEndsAt.getTime() - now.getTime() <= 36 * 3_600_000) {
    return sent.has(ending.id) ? null : ending;
  }
  const step = age < 1 ? TRIAL_STEPS[0] : TRIAL_STEPS.find((s) => s.asks && !done.has(s.asks));
  return step && step.day <= age && !sent.has(step.id) ? step : null;
}

// Unsubscribe links carry the address and an HMAC of it, so nobody can unsubscribe someone else.
export function unsubscribeToken(email: string, secret: string): string {
  return createHmac('sha256', secret).update(email.toLowerCase()).digest('base64url');
}

export function verifyUnsubscribeToken(email: string, token: string, secret: string): boolean {
  const expected = Buffer.from(unsubscribeToken(email, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function unsubscribeUrl(siteUrl: string, email: string, secret: string): string {
  const e = encodeURIComponent(email.toLowerCase());
  return `${siteUrl}/api/email/unsubscribe?e=${e}&t=${unsubscribeToken(email, secret)}`;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface RenderInput {
  step: TrialStep;
  name: string;
  company: string;
  siteUrl: string;
  unsubscribeUrl: string;
  /** Business name and mailing address, required in every commercial email under CASL. */
  sender: { business: string; address: string };
}

export function renderTrialEmail({ step, name: rawName, company: rawCompany, siteUrl, unsubscribeUrl, sender }: RenderInput) {
  const oneLine = (s: string) => (s ?? '').replace(/\s+/g, ' ').trim();
  const name = oneLine(rawName) || 'there';
  const company = oneLine(rawCompany) || 'your company';
  // Replacer functions, not strings: a name holding "$&" or "{company}" must stay literal text.
  const fill = (s: string) => s.replace(/\{(name|company)\}/g, (_m, key: string) => (key === 'name' ? name : company));
  const paragraphs = step.body.map(fill);
  const ctaUrl = `${siteUrl}${step.cta.path}`;
  const footer = `${sender.business} · ${sender.address}`;

  const text = [
    ...paragraphs,
    `${step.cta.label}: ${ctaUrl}`,
    '— The Scope Iron Pro team',
    '',
    footer,
    `You're getting this because ${company} started a Scope Iron Pro trial. Questions: support@scopeiron.ca. Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n\n');

  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px">
<tr><td style="padding:20px 28px;background:#020617;border-radius:12px 12px 0 0;color:#f59e0b;font-weight:bold;font-size:18px">Scope Iron Pro</td></tr>
<tr><td style="padding:24px 28px;font-size:15px;line-height:1.55">
${paragraphs.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
<p style="margin:22px 0"><a href="${escapeHtml(ctaUrl)}" style="background:#f59e0b;color:#020617;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px;display:inline-block">${escapeHtml(step.cta.label)}</a></p>
<p style="margin:0">— The Scope Iron Pro team</p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5">
${escapeHtml(footer)}<br>
You're getting this because ${escapeHtml(company)} started a Scope Iron Pro trial. Questions: <a href="mailto:support@scopeiron.ca" style="color:#64748b">support@scopeiron.ca</a>. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748b">Unsubscribe</a>
</td></tr></table></td></tr></table></body></html>`;

  return { subject: step.subject, text, html };
}

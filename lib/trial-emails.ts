// The four emails a company owner gets during the 7-day free trial, and the pure logic for which one is due.
// lib/trial-email-send.ts sends them: the first one at signup, the rest from /api/cron/trial-emails.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { SUPPORT_EMAIL } from './auth-flow';
import { planPriceLabel, plusTax } from './plan';
import { provinceTimeZone } from './provinces';

export interface TrialStep {
  id: 'welcome' | 'check-in' | 'ending' | 'last-day';
  /** `{weekday}` is the day the trial ends. */
  subject: string;
  /**
   * Paragraphs. `{name}`, `{company}` and `{ends}` are filled in, and `{link}` is the step's page.
   * `{made}` is a paragraph of its own: what they have made so far, or nothing if that is not known.
   */
  body: string[];
  path: string;
}

/** In the order they go out. */
export const TRIAL_STEPS: TrialStep[] = [
  {
    id: 'welcome',
    subject: 'Send me your price list',
    body: [
      'Hi {name},',
      `Kyle here, from Scope Iron. {company} has 7 days free, with no card on file. After that it's ${planPriceLabel()} CAD/month${plusTax()} if you subscribe.`,
      "Want a head start? Reply with your price list. A photo, PDF or spreadsheet is fine. We'll build your first estimate and cost book for you.",
      'Rather do it yourself? Start here: {link}',
      'Kyle',
    ],
    path: '/estimates',
  },
  {
    id: 'check-in',
    subject: 'Want us to build your first estimate?',
    body: [
      'Hi {name},',
      "You haven't made an estimate of your own yet. Reply with your price list and a few lines about a job you're quoting. We'll build your first estimate and cost book for you.",
      'To do it yourself: {link}',
      'If something got in your way, tell me what.',
      'Kyle',
    ],
    path: '/estimates',
  },
  {
    id: 'ending',
    subject: 'Your free trial ends {weekday}',
    body: [
      'Hi {name},',
      "{company}'s free trial ends {ends}.",
      '{made}',
      'Nothing gets deleted. After the trial you can read everything, but not change it until you subscribe.',
      `It's ${planPriceLabel()} CAD/month${plusTax()}, charged the day you subscribe. Unused free days aren't added on. No card is on file, so nothing is charged unless you subscribe.`,
      'Keep going: {link}',
      'Kyle',
    ],
    // The page states the charge and waits for a button press. Opening it never starts a checkout.
    path: '/settings/billing?continue=1',
  },
  {
    id: 'last-day',
    subject: 'Last day of your free trial',
    body: [
      'Hi {name},',
      'Your free trial ends {ends}.',
      'To keep working, continue here: {link}',
      `You pay ${planPriceLabel()} CAD${plusTax()} today, then monthly. Unused trial time isn't added on. Cancel any time from the same page.`,
      'If not, do nothing. No card is on file, and you can still read your records.',
      'Kyle',
    ],
    path: '/settings/billing?continue=1',
  },
];

const HOUR_MS = 3_600_000;

/** Sent by the sequence this one replaced, between days 1 and 5. Anyone who got one has had their check-in. */
const OLD_NUDGES = ['estimating', 'field', 'send-proposal', 'change-order', 'progress-bill', 'margin'];

/**
 * The step to send now, or null. A 'check-in' is only for a company with no estimate of its own, which the
 * caller looks up.
 *
 * The job runs hourly from 14:00 to 02:00 UTC, so no window here may be shorter than the 13 hours it can be
 * quiet overnight. The last two follow the day the trial really ends, so a shortened or extended trial is told
 * the truth, and they come before the others.
 */
export function dueStep(companyCreatedAt: Date, trialEndsAt: Date, sent: ReadonlySet<string>, now = new Date()): TrialStep | null {
  const left = (trialEndsAt.getTime() - now.getTime()) / HOUR_MS;
  const age = (now.getTime() - companyCreatedAt.getTime()) / HOUR_MS;
  const unsent = (id: TrialStep['id']) => (sent.has(id) ? null : TRIAL_STEPS.find((s) => s.id === id)!);
  if (!(left > 0)) return null;
  if (left <= 24) return unsent('last-day');
  // Nothing in the last hours before that, so the two reminders never arrive back to back
  if (left < 30) return null;
  if (left <= 48) return unsent('ending');
  if (age < 24) return unsent('welcome');
  if (age >= 48 && age < 96 && !OLD_NUDGES.some((id) => sent.has(id))) return unsent('check-in');
  return null;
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

/** What the company has made itself. The sample job it starts with doesn't count. */
export interface Made {
  estimates: number;
  proposals: number;
  clients: number;
  projects: number;
}

function madeLine(made: Made | null | undefined): string | null {
  if (!made) return null;
  const count = (n: number, one: string) => (n > 0 ? [`${n.toLocaleString('en-CA')} ${one}${n === 1 ? '' : 's'}`] : []);
  // Only these four are counted, so none of them doesn't mean they made nothing
  const parts = [...count(made.estimates, 'estimate'), ...count(made.proposals, 'proposal'), ...count(made.clients, 'client'), ...count(made.projects, 'project')];
  return parts.length ? `So far you've made: ${parts.join(', ')}.` : "If you haven't had time to set it up, reply with your price list and we'll build your first estimate and cost book for you.";
}

export interface RenderInput {
  step: TrialStep;
  name: string;
  company: string;
  /** Sets the time zone the trial's end is written in. */
  province?: string | null;
  trialEndsAt: Date;
  made?: Made | null;
  siteUrl: string;
  unsubscribeUrl: string;
  /** Business name and mailing address, required in every commercial email under CASL. */
  sender: { business: string; address: string };
}

/** Reads like an email somebody typed: no banner, no button, the link written out. */
export function renderTrialEmail({ step, name, company, province, trialEndsAt, made, siteUrl, unsubscribeUrl, sender }: RenderInput) {
  const oneLine = (s: string) => (s ?? '').replace(/\s+/g, ' ').trim();
  const timeZone = provinceTimeZone(province);
  const values: Record<string, string> = {
    name: oneLine(name) || 'there',
    company: oneLine(company) || 'your company',
    weekday: trialEndsAt.toLocaleDateString('en-CA', { timeZone, weekday: 'long' }),
    ends: oneLine(trialEndsAt.toLocaleString('en-CA', { timeZone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })),
  };
  // A replacer function, not a string: a name holding "$&" or "{company}" must stay literal text.
  const fill = (s: string) => s.replace(/\{(name|company|weekday|ends)\}/g, (_m, key: string) => values[key]);
  const link = `${siteUrl}${step.path}`;
  // Split on the link before filling in names, so one holding "{link}" stays literal too
  const paragraphs = step.body.map((p) => (p === '{made}' ? madeLine(made) : p)).filter((p): p is string => !!p).map((p) => p.split('{link}').map(fill));
  const footer = `${sender.business} · ${sender.address}`;
  const why = `You're getting this because ${values.company} started a Scope Iron Pro trial.`;

  const text = [...paragraphs.map((p) => p.join(link)), `\n${footer}\n${why} Questions: ${SUPPORT_EMAIL}. Unsubscribe: ${unsubscribeUrl}`].join('\n\n');

  const anchor = `<a href="${escapeHtml(link)}">${escapeHtml(link)}</a>`;
  const html = `<!doctype html><html lang="en"><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222222">
${paragraphs.map((p) => `<p>${p.map(escapeHtml).join(anchor)}</p>`).join('\n')}
<p style="margin-top:32px;font-size:12px;color:#666666">${escapeHtml(footer)}<br>
${escapeHtml(why)} Questions: <a href="mailto:${SUPPORT_EMAIL}" style="color:#666666">${SUPPORT_EMAIL}</a>. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#666666">Unsubscribe</a></p>
</body></html>`;

  return { subject: fill(step.subject), text, html };
}

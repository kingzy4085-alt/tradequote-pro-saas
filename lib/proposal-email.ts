// The email that takes a proposal's private link to the client. Sent only when the contractor
// presses the button, from the proposal as it is saved: nothing in it comes from the browser
// except the address it goes to. Also the two reminders about it, sent by the scheduled job
// (app/api/cron/proposal-follow-ups).
import { formatValue } from './format';
import { provinceTimeZone } from './provinces';

export interface ProposalEmailInput {
  company: { name: string; phone?: string | null; email?: string | null; address?: string | null };
  proposal: { title: string | null; client_name: string | null; valid_until: string | null };
  url: string;
  /** When the share link stops working (create_proposal_share's return). Stated in the email, never guessed. */
  expiresAt?: string | null;
  /** Company province code, so the expiry is shown in the contractor's own time zone. */
  province?: string | null;
  /** The product's name, for "Sent with". */
  business: string;
}

// Titles and names are typed by people and end up in a subject line and in HTML
const oneLine = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "Alpha Electric via Scope Iron Pro <no-reply@...>": the client knows the company, and the address stays the one we may send from. */
export function proposalSender(company: string, from: string, business: string): string {
  const address = (/<\s*([^<>]+?)\s*>\s*$/.exec(from)?.[1] ?? from).trim();
  const name = oneLine(`${company} via ${business}`.replace(/[<>"@\\]/g, ' ')).slice(0, 120);
  return `${name} <${address}>`;
}

function expiryLine(expiresAt: string | null | undefined, province: string | null | undefined, from: string): string | null {
  if (!expiresAt) return null;
  const when = new Date(expiresAt);
  if (Number.isNaN(when.getTime())) return null;
  const timeZone = province ? provinceTimeZone(province) : 'UTC';
  const shown = when.toLocaleString('en-CA', { timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  return `This link works until ${shown}. After that, ask ${from} for a new one.`;
}

export function renderProposalEmail({ company, proposal, url, expiresAt, province, business }: ProposalEmailInput): { subject: string; text: string; html: string } {
  const from = oneLine(company.name) || 'Your contractor';
  const title = oneLine(proposal.title) || 'your project';
  const client = oneLine(proposal.client_name);
  const lines = [
    client ? `Hello ${client},` : 'Hello,',
    `${from} has sent you a proposal: ${title}.`,
    'Open it to read the scope and price, then accept and sign it or decline it online. You do not need an account.',
  ];
  const expiry = expiryLine(expiresAt, province, from);
  const after = [
    ...(proposal.valid_until ? [`Prices are valid until ${formatValue('date', proposal.valid_until)}.`] : []),
    ...(expiry ? [expiry] : []),
    'The link is private to you. Anyone who has it can answer for you, so please do not forward it.',
    'If you get more than one email about this proposal, use the newest link: older links stop working.',
    `Questions? Reply to this email to reach ${from}.`,
  ];
  const contact = [from, oneLine(company.address), oneLine(company.phone), oneLine(company.email)].filter(Boolean).join(' · ');
  const footer = `Sent with ${business} for ${from}. If you did not expect this or want no more emails about it, reply and tell them.`;
  return {
    subject: `Proposal from ${from}: ${title}`.slice(0, 200),
    text: [...lines, '', url, '', ...after, '', contact, footer].join('\n'),
    html: [
      '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0f172a;max-width:560px">',
      ...lines.map((l) => `<p>${escapeHtml(l)}</p>`),
      `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="background:#f59e0b;color:#020617;border-radius:8px;padding:14px 22px;font-weight:bold;text-decoration:none;display:inline-block">Read the proposal</a></p>`,
      ...after.map((l) => `<p>${escapeHtml(l)}</p>`),
      `<p style="color:#64748b;font-size:12px">${escapeHtml(contact)}<br>${escapeHtml(footer)}</p>`,
      '</div>',
    ].join(''),
  };
}

export interface ProposalReminderInput {
  day: 2 | 5;
  company: { name: string; phone?: string | null; email?: string | null; address?: string | null };
  proposal: { title: string | null; client_name: string | null; valid_until: string | null };
  /** The same link the client was first sent. */
  url: string;
  /** Turns off reminders from this company only. */
  stopUrl: string;
  /** Our business name and mailing address. Anti-spam law wants a mailing address, so ours stands in when the company has none saved. */
  sender: { business: string; address: string };
}

export function renderProposalReminder({ day, company, proposal, url, stopUrl, sender }: ProposalReminderInput): { subject: string; text: string; html: string } {
  const from = oneLine(company.name) || 'Your contractor';
  const title = oneLine(proposal.title);
  const client = oneLine(proposal.client_name);
  const ours = title ? `our proposal, "${title}"` : 'our proposal';
  const message =
    day === 2
      ? `Just checking that you got ${ours}. You can read and sign it here. No account needed.`
      : [`${ours[0].toUpperCase()}${ours.slice(1)}${title ? ',' : ''} is still open.`, ...(proposal.valid_until ? [`Prices are valid until ${formatValue('date', proposal.valid_until)}.`] : [])].join(' ');
  const after = day === 2 ? 'Questions or changes? Reply to this email.' : 'Not going ahead? You can decline on the same page. This is our last reminder.';
  const greeting = client ? `Hello ${client},` : 'Hello,';
  const address = oneLine(company.address);
  const contact = [from, address, oneLine(company.phone), oneLine(company.email)].filter(Boolean).join(' · ');
  const sentBy = [`Sent by ${sender.business} for ${from}`, ...(address ? [] : [oneLine(sender.address)])].join(' · ');
  const stop = `Stop reminders from ${from}`;
  return {
    subject: (day === 2 ? `Your proposal from ${from}${title ? `: ${title}` : ''}` : `Following up: ${title || `proposal from ${from}`}`).slice(0, 200),
    text: [greeting, '', message, '', `Read and sign: ${url}`, '', after, '', from, '', contact, sentBy, `${stop}: ${stopUrl}`].join('\n'),
    html: [
      '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0f172a;max-width:560px">',
      ...[greeting, message].map((l) => `<p>${escapeHtml(l)}</p>`),
      `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="background:#f59e0b;color:#020617;border-radius:8px;padding:14px 22px;font-weight:bold;text-decoration:none;display:inline-block">Read and sign</a></p>`,
      ...[after, from].map((l) => `<p>${escapeHtml(l)}</p>`),
      `<p style="color:#64748b;font-size:12px">${escapeHtml(contact)}<br>${escapeHtml(sentBy)}<br><a href="${escapeHtml(stopUrl)}" style="color:#64748b">${escapeHtml(stop)}</a></p>`,
      '</div>',
    ].join(''),
  };
}

import { NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { getModule } from '@/lib/modules';
import { env } from '@/lib/env';
import { sendEmail } from '@/lib/email';

const proposals = getModule('proposals')!;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function POST(request: Request) {
  const ctx = await requireApi({ minRank: proposals.write, write: true });
  if (ctx instanceof Response) return ctx;

  try {
    const { clientEmail, clientName, estimateNumber, totalAmount } = await request.json();
    if (typeof clientEmail !== 'string' || !EMAIL.test(clientEmail.trim())) {
      return NextResponse.json({ error: 'Enter a valid client email address.' }, { status: 400 });
    }
    const name = String(clientName ?? '').slice(0, 120) || 'there';
    const number = String(estimateNumber ?? '').slice(0, 40);
    const amount = Number(totalAmount);
    const money = Number.isFinite(amount) ? amount.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' }) : String(totalAmount ?? '');
    const company = ctx.company.name;

    let apiKey: string;
    let from: string;
    try {
      apiKey = env.brevoApiKey();
      from = env.emailFrom();
    } catch {
      return NextResponse.json({ error: 'Email is not configured yet.' }, { status: 503 });
    }

    const subject = `Estimate #${number} from ${company}`;
    const text = [`Hello ${name},`, `Your estimate (#${number}) from ${company} for ${money} is ready for review.`, `Reply to this email with any questions.`, `${company}`].join('\n\n');
    const html = `<p>Hello ${esc(name)},</p><p>Your estimate (#${esc(number)}) from ${esc(company)} for <strong>${esc(money)}</strong> is ready for review.</p><p>Reply to this email with any questions.</p><p>${esc(company)}</p>`;

    const result = await sendEmail({ apiKey, from, replyTo: env.emailReplyTo() }, { to: clientEmail.trim(), subject, text, html });
    if (!result.ok) {
      console.error('Proposal email failed', result.error);
      return NextResponse.json({ error: 'The email could not be sent. Try again shortly.' }, { status: 502 });
    }
    return NextResponse.json({ success: true, message: 'Proposal sent' });
  } catch (err: unknown) {
    console.error('send-proposal failed', err);
    return NextResponse.json({ error: 'Unable to send proposal' }, { status: 500 });
  }
}

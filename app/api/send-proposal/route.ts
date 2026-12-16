import { NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { getModule } from '@/lib/modules';
import { sendEmail } from '@/lib/email';
import { env } from '@/lib/env';

const proposals = getModule('proposals')!;

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function POST(request: Request) {
  const ctx = await requireApi({ minRank: proposals.write, write: true });
  if (ctx instanceof Response) return ctx;

  try {
    const body = await request.json();
    const clientEmail = typeof body?.clientEmail === 'string' ? body.clientEmail.trim() : '';
    const clientName = typeof body?.clientName === 'string' ? body.clientName.trim() : '';
    const estimateNumber = body?.estimateNumber ?? '';
    const totalAmount = body?.totalAmount ?? '';

    if (!clientEmail || !clientEmail.includes('@')) {
      return NextResponse.json({ error: 'Valid clientEmail is required' }, { status: 400 });
    }

    const plainName = clientName || 'Client';
    const plainEstimate = String(estimateNumber);
    const plainAmount = String(totalAmount);
    const safeName = escapeHtml(plainName);
    const safeEstimate = escapeHtml(plainEstimate);
    const safeAmount = escapeHtml(plainAmount);

    const result = await sendEmail(
      {
        apiKey: env.resendApiKey(),
        from: env.emailFrom(),
        replyTo: env.emailReplyTo ? env.emailReplyTo() : undefined,
      },
      {
        to: clientEmail,
        subject: `Estimate #${plainEstimate} from Scope Iron Pro`,
        text: `Hello ${plainName},\n\nYour formal estimate (#${plainEstimate}) for $${plainAmount} is ready for review.\n\nSent via Scope Iron Pro — Ingzys Automation`,
        html: `<h2>Hello ${safeName},</h2><p>Your formal estimate (#${safeEstimate}) for $${safeAmount} is ready for review.</p><p>Sent via Scope Iron Pro — Ingzys Automation</p>`,
      }
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error || 'Failed to send proposal email' }, { status: 502 });
    }

    return NextResponse.json({ success: true, message: 'Proposal sent successfully', data: result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to send proposal';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

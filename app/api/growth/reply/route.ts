import { NextRequest, NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { buildWorkspaceActivationPlan, dispatchGrowthWebhookEvent, routeLeadReplyAndPipeline, type StripeActivationInput } from '@/lib/growth/engine';
export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 3, write: true });
  if (ctx instanceof Response) return ctx;
  try {
    const body = (await req.json()) as { leadId?: string; email?: string; replyText?: string; companyName?: string; activation?: StripeActivationInput; webhookUrl?: string };
    const email = String(body.email ?? '').trim(); const replyText = String(body.replyText ?? '').trim();
    if (!email || !replyText) return NextResponse.json({ ok: false, error: 'email and replyText are required' }, { status: 400 });
    const routing = routeLeadReplyAndPipeline({ leadId: body.leadId, email, replyText });
    const activationPlan = routing.nextStage === 'trial_started' || body.activation ? buildWorkspaceActivationPlan(body.activation ?? { eventType: 'checkout.session.completed', customerEmail: email, companyName: body.companyName ?? 'Trial Contractor' }) : null;
    const webhook = await dispatchGrowthWebhookEvent({ event: 'growth.reply_routed', webhookUrl: body.webhookUrl, payload: { routing, activationPlan } });
    return NextResponse.json({ ok: true, routing, activationPlan, webhook }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Invalid payload' }, { status: 400 });
  }
}

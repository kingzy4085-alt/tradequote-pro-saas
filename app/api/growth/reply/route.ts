import { NextRequest, NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { buildWorkspaceActivationPlan, dispatchGrowthWebhookSecure, routeLeadReplyAndPipeline, type StripeActivationInput } from '@/lib/growth/engine';
import { recordIdempotentGrowthEvent } from '@/lib/growth/ledger';
export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 3, write: true });
  if (ctx instanceof Response) return ctx;
  try {
    const body = (await req.json()) as { idempotencyKey?: string; leadId?: string; email?: string; replyText?: string; companyName?: string; activation?: StripeActivationInput; webhookUrl?: string };
    const email = String(body.email ?? '').trim(); const replyText = String(body.replyText ?? '').trim();
    if (!email || !replyText) return NextResponse.json({ ok: false, error: 'email and replyText are required' }, { status: 400 });
    const routing = routeLeadReplyAndPipeline({ leadId: body.leadId, email, replyText });
    const activationPlan = routing.nextStage === 'trial_started' || body.activation ? buildWorkspaceActivationPlan(body.activation ?? { eventType: 'checkout.session.completed', customerEmail: email, companyName: body.companyName ?? 'Trial Contractor' }) : null;
    const ledgerState = recordIdempotentGrowthEvent({ key: body.idempotencyKey || `reply:${email.toLowerCase()}:${routing.sentiment}:${replyText.slice(0, 32)}`, eventType: 'growth.reply_routed', email, stage: activationPlan?.nextStage ?? routing.nextStage });
    const webhook = ledgerState.duplicate ? { dispatched: false, status: null, targetUrlConfigured: Boolean((body.webhookUrl || process.env.N8N_GROWTH_WEBHOOK_URL || '').trim()), event: 'deduplicated_noop' } : await dispatchGrowthWebhookSecure({ event: 'growth.reply_routed', webhookUrl: body.webhookUrl, payload: { routing, activationPlan } });
    return NextResponse.json({ ok: true, routing, activationPlan, ledger: ledgerState, webhook }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Invalid payload' }, { status: 400 });
  }
}

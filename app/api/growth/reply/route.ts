import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, requireApi } from '@/lib/api';
import { buildWorkspaceActivationPlan, dispatchGrowthWebhookSecure, routeLeadReplyAndPipeline } from '@/lib/growth/engine';
import { recordGrowthOutreachReviewEvent } from '@/lib/growth/ledger';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

const ReplyInput = z.object({
  idempotencyKey: z.string().trim().min(1).max(300).optional(),
  leadId: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  replyText: z.string().trim().min(1).max(5000),
  activation: z.object({
    eventType: z.enum(['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'invoice.paid']),
    customerEmail: z.string().trim().email().max(320),
    companyName: z.string().trim().min(1).max(200),
    trialDays: z.number().finite().min(0).max(365).optional(),
    trade: z.enum(['electrical', 'mechanical', 'hvac', 'plumbing', 'civil', 'general']).optional(),
  }).optional(),
}).strict();

export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 3, write: true });
  if (ctx instanceof Response) return ctx;
  try {
    const parsedBody = ReplyInput.safeParse(await readJson(req));
    if (!parsedBody.success) return NextResponse.json({ ok: false, error: 'A valid email, replyText and source leadId are required.' }, { status: 400 });
    const body = parsedBody.data;
    const { email, replyText, leadId } = body;
    const routing = routeLeadReplyAndPipeline({ leadId, email, replyText });
    if (routing.sentiment === 'unsubscribe') {
      const { error } = await createSupabaseAdminClient()
        .from('email_unsubscribes')
        .upsert({ email: routing.email, scope: 'marketing' }, { onConflict: 'email,scope', ignoreDuplicates: true });
      if (error) {
        console.error('Could not persist the marketing suppression request', error);
        return NextResponse.json({ ok: false, error: 'Could not save the suppression request.' }, { status: 503 });
      }
    }
    const activationPlan = body.activation ? buildWorkspaceActivationPlan(body.activation) : null;
    let tracking: { duplicate: boolean; id: string };
    try {
      tracking = await recordGrowthOutreachReviewEvent(ctx.supabase, {
        idempotencyKey: body.idempotencyKey || `reply:${leadId}:${email.toLowerCase()}:${routing.sentiment}`,
        eventType: 'growth.reply_routed',
        email,
        source: 'reply',
        sourceReference: leadId,
        stage: activationPlan?.nextStage ?? routing.nextStage,
        status: routing.sentiment === 'unsubscribe' ? 'suppressed' : 'pending_review',
      });
    } catch (err) {
      console.error('Could not persist reply tracking', err);
      return NextResponse.json({ ok: false, error: 'Could not record reply review state.' }, { status: 503 });
    }
    const webhook = await dispatchGrowthWebhookSecure({ event: 'growth.reply_routed', payload: { routing, activationPlan } });
    return NextResponse.json({ ok: true, routing, activationPlan, tracking, webhook }, { status: 200 });
  } catch (err) {
    if (err instanceof SyntaxError) return NextResponse.json({ ok: false, error: 'The request body is not valid JSON.' }, { status: 400 });
    if (err instanceof RangeError) return NextResponse.json({ ok: false, error: 'The request body is too large.' }, { status: 413 });
    console.error('Growth reply request failed', err);
    return NextResponse.json({ ok: false, error: 'The reply pipeline is temporarily unavailable.' }, { status: 503 });
  }
}

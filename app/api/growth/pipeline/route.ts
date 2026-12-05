import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, requireApi } from '@/lib/api';
import { buildOutreachSequence, buildWorkspaceActivationPlan, dispatchGrowthWebhookSecure, evaluateConversionEconomics, normalizeAndScoreLeads, routeLeadReplyAndPipeline, type ContractorLead } from '@/lib/growth/engine';
import { recordGrowthOutreachReviewEvent, resolveNextLeadStage } from '@/lib/growth/ledger';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

const LeadInput = z.object({
  id: z.string().max(200).optional(),
  companyName: z.string().max(200).optional(),
  contactName: z.string().max(200).optional(),
  email: z.string().trim().email().max(320).optional(),
  trade: z.enum(['electrical', 'mechanical', 'hvac', 'plumbing', 'civil', 'general']).optional(),
  crewSize: z.number().finite().min(1).optional(),
  region: z.string().max(120).optional(),
  source: z.enum(['seo_calculator', 'comparison_page', 'outbound_list', 'referral']).optional(),
  sourceReference: z.string().trim().min(1).max(300).optional(),
  contactConsent: z.object({
    recordedAt: z.string().max(80),
    source: z.string().trim().min(1).max(120),
    evidence: z.string().trim().min(1).max(5000),
  }).optional(),
  suppressed: z.boolean().optional(),
  stage: z.enum(['captured', 'qualified', 'sequence_active', 'replied', 'trial_started', 'converted', 'unsubscribed']).optional(),
  estimatedMonthlySpendUsd: z.number().finite().min(0).optional(),
  leadScore: z.number().finite().optional(),
});

const PipelineInput = z.object({
  idempotencyKey: z.string().trim().min(1).max(300).optional(),
  lead: LeadInput.optional(),
  leads: z.array(LeadInput).max(500).optional(),
  reply: z.object({
    leadId: z.string().trim().min(1).max(200).optional(),
    email: z.string().trim().email().max(320),
    replyText: z.string().trim().min(1).max(5000),
  }).optional(),
  activation: z.object({
    eventType: z.enum(['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'invoice.paid']),
    customerEmail: z.string().trim().email().max(320),
    companyName: z.string().trim().min(1).max(200),
    trialDays: z.number().finite().min(0).max(365).optional(),
    trade: z.enum(['electrical', 'mechanical', 'hvac', 'plumbing', 'civil', 'general']).optional(),
  }).optional(),
  economics: z.object({
    monthlyPriceUsd: z.number().finite().min(0),
    annualDiscountPct: z.number().finite().min(0).max(100),
    targetNewCustomersPerMonth: z.number().finite().min(0),
    trialToPaidRatePct: z.number().finite().min(0).max(100),
    monthlyChurnPct: z.number().finite().min(0).max(100),
    monthlyAutomationInfraCostUsd: z.number().finite().min(0),
  }).optional(),
}).strict();

export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 3, write: true });
  if (ctx instanceof Response) return ctx;
  try {
    const parsedBody = PipelineInput.safeParse(await readJson(req));
    if (!parsedBody.success) return NextResponse.json({ ok: false, error: 'The pipeline request contains invalid values.' }, { status: 400 });
    const body = parsedBody.data;
    const rawLeads: Array<Partial<ContractorLead>> = body.leads?.length ? body.leads : body.lead ? [body.lead] : [];
    if (rawLeads.some((candidate) => normalizeAndScoreLeads([candidate]).length !== 1)) {
      return NextResponse.json({ ok: false, error: 'Every lead needs a valid source reference and complete contact details.' }, { status: 400 });
    }
    const batch = body.leads?.length ? normalizeAndScoreLeads(body.leads) : null;
    const leads = batch ?? normalizeAndScoreLeads(body.lead ? [body.lead] : []);
    if (leads.length === 0) return NextResponse.json({ ok: false, error: 'A complete lead with a verified source is required.' }, { status: 400 });
    const lead: ContractorLead = leads[0];
    const addresses = [...new Set(leads.map((item) => item.email))];
    const { data: unsubscribed, error: suppressionError } = await createSupabaseAdminClient()
      .from('email_unsubscribes')
      .select('email')
      .eq('scope', 'marketing')
      .in('email', addresses);
    if (suppressionError) {
      console.error('Could not check marketing suppression list', suppressionError);
      return NextResponse.json({ ok: false, error: 'Could not verify the suppression list. No outreach was prepared.' }, { status: 503 });
    }
    const suppressed = new Set((unsubscribed ?? []).map((row) => row.email));
    const replyRouting = body.reply?.email && body.reply.replyText
      ? routeLeadReplyAndPipeline({ leadId: body.reply.leadId?.trim() || lead.id, email: body.reply.email, replyText: body.reply.replyText })
      : null;
    if (replyRouting?.sentiment === 'unsubscribe') {
      const { error } = await createSupabaseAdminClient()
        .from('email_unsubscribes')
        .upsert({ email: replyRouting.email, scope: 'marketing' }, { onConflict: 'email,scope', ignoreDuplicates: true });
      if (error) {
        console.error('Could not persist the marketing suppression request', error);
        return NextResponse.json({ ok: false, error: 'Could not save the suppression request. No outreach was prepared.' }, { status: 503 });
      }
      suppressed.add(replyRouting.email);
    }
    for (const candidate of leads) candidate.suppressed = suppressed.has(candidate.email);
    const sequence = buildOutreachSequence(lead);
    const economics = body.economics ? evaluateConversionEconomics(body.economics) : null;
    const activationPlan = body.activation?.customerEmail ? buildWorkspaceActivationPlan(body.activation) : null;
    const targetStage = resolveNextLeadStage(lead.stage, activationPlan?.nextStage ?? replyRouting?.nextStage ?? lead.stage);
    lead.stage = targetStage;
    const eventType = activationPlan ? 'workspace.activated' : replyRouting ? 'lead.reply_routed' : 'lead.pipeline_scored';
    const tracking: Array<{ duplicate: boolean; id: string }> = [];
    try {
      for (const candidate of leads) {
        const isSuppressed = suppressed.has(candidate.email);
        const isEligible = !isSuppressed && buildOutreachSequence(candidate).length > 0;
        const status = isSuppressed ? 'suppressed' : isEligible ? 'pending_review' : 'not_eligible';
        const recorded = await recordGrowthOutreachReviewEvent(ctx.supabase, {
          idempotencyKey: `${body.idempotencyKey ?? 'pipeline'}:${eventType}:${candidate.email}:${candidate.source}:${candidate.sourceReference}:${candidate.contactConsent?.recordedAt ?? 'no-consent'}:${status}`,
          eventType,
          email: candidate.email,
          source: candidate.source,
          sourceReference: candidate.sourceReference,
          consent: candidate.contactConsent,
          stage: candidate.email === lead.email ? targetStage : candidate.stage,
          status,
        });
        tracking.push(recorded);
      }
      if (replyRouting) {
        tracking.push(await recordGrowthOutreachReviewEvent(ctx.supabase, {
          idempotencyKey: `${body.idempotencyKey ?? 'pipeline'}:reply:${replyRouting.leadId}:${replyRouting.email}:${replyRouting.sentiment}`,
          eventType: 'lead.reply_routed',
          email: replyRouting.email,
          source: 'reply',
          sourceReference: replyRouting.leadId,
          stage: replyRouting.nextStage,
          status: replyRouting.sentiment === 'unsubscribe' ? 'suppressed' : 'pending_review',
        }));
      }
    } catch (err) {
      console.error('Could not persist outreach review tracking', err);
      return NextResponse.json({ ok: false, error: 'Could not record outreach review state. No outreach was prepared.' }, { status: 503 });
    }
    const webhook = await dispatchGrowthWebhookSecure({ event: eventType, payload: { lead, batchCount: batch?.length ?? 1, replyRouting, activationPlan } });
    return NextResponse.json({ ok: true, lead, leads: batch ?? [lead], sequence, economics, replyRouting, activationPlan, tracking, webhook }, { status: 200 });
  } catch (err) {
    if (err instanceof SyntaxError) return NextResponse.json({ ok: false, error: 'The request body is not valid JSON.' }, { status: 400 });
    if (err instanceof RangeError) return NextResponse.json({ ok: false, error: 'The request body is too large.' }, { status: 413 });
    console.error('Growth pipeline request failed', err);
    return NextResponse.json({ ok: false, error: 'The growth pipeline is temporarily unavailable.' }, { status: 503 });
  }
}

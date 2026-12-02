import { NextRequest, NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { buildOutreachSequence, buildWorkspaceActivationPlan, dispatchGrowthWebhookSecure, evaluateConversionEconomics, normalizeAndScoreLeads, routeLeadReplyAndPipeline, scoreContractorLead, type ContractorLead, type ConversionPlanInput, type StripeActivationInput } from '@/lib/growth/engine';
import { recordIdempotentGrowthEvent, resolveNextLeadStage } from '@/lib/growth/ledger';
export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 3, write: true });
  if (ctx instanceof Response) return ctx;
  try {
    const body = (await req.json()) as { idempotencyKey?: string; lead?: Partial<ContractorLead>; leads?: Array<Partial<ContractorLead>>; reply?: { leadId?: string; email: string; replyText: string }; activation?: StripeActivationInput; economics?: ConversionPlanInput; webhookUrl?: string };
    const batch = Array.isArray(body.leads) && body.leads.length > 0 ? normalizeAndScoreLeads(body.leads) : null;
    const lead: ContractorLead = batch ? batch[0] : { id: String(body.lead?.id ?? 'lead_preview'), companyName: String(body.lead?.companyName ?? 'Sample Trade Co.'), contactName: String(body.lead?.contactName ?? 'Estimator'), email: String(body.lead?.email ?? 'ops@example.ca'), trade: body.lead?.trade ?? 'electrical', crewSize: Number(body.lead?.crewSize ?? 10), region: String(body.lead?.region ?? 'SK'), source: body.lead?.source ?? 'seo_calculator', stage: body.lead?.stage ?? 'captured', estimatedMonthlySpendUsd: Number(body.lead?.estimatedMonthlySpendUsd ?? 299), leadScore: 0 };
    if (!batch) lead.leadScore = scoreContractorLead(lead);
    const sequence = buildOutreachSequence(lead);
    const economics = evaluateConversionEconomics(body.economics ?? { monthlyPriceUsd: 299, annualDiscountPct: 15, targetNewCustomersPerMonth: 25, trialToPaidRatePct: 20, monthlyChurnPct: 3, monthlyAutomationInfraCostUsd: 250 });
    const replyRouting = body.reply?.email ? routeLeadReplyAndPipeline({ leadId: body.reply.leadId ?? lead.id, email: body.reply.email, replyText: body.reply.replyText ?? '' }) : null;
    const activationPlan = body.activation?.customerEmail ? buildWorkspaceActivationPlan(body.activation) : null;
    const targetStage = resolveNextLeadStage(lead.stage, activationPlan?.nextStage ?? replyRouting?.nextStage ?? lead.stage);
    lead.stage = targetStage;
    const ledgerState = recordIdempotentGrowthEvent({ key: body.idempotencyKey || activationPlan?.idempotencyKey || `pipeline:${lead.email}:${targetStage}`, eventType: activationPlan ? 'workspace.activated' : replyRouting ? 'lead.reply_routed' : 'lead.pipeline_scored', email: lead.email, stage: targetStage });
    const webhook = ledgerState.duplicate ? { dispatched: false, status: null, targetUrlConfigured: Boolean((body.webhookUrl || process.env.N8N_GROWTH_WEBHOOK_URL || '').trim()), event: 'deduplicated_noop' } : await dispatchGrowthWebhookSecure({ event: activationPlan ? 'workspace.activated' : replyRouting ? 'lead.reply_routed' : 'lead.pipeline_scored', webhookUrl: body.webhookUrl, payload: { lead, batchCount: batch?.length ?? 1, replyRouting, activationPlan } });
    return NextResponse.json({ ok: true, lead, leads: batch ?? [lead], sequence, economics, replyRouting, activationPlan, ledger: ledgerState, webhook }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'Invalid payload' }, { status: 400 });
  }
}

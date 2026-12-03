import {
  buildWorkspaceActivationPlan,
  dispatchGrowthWebhookSecure,
  type ContractorTrade,
  type StripeActivationInput,
} from '@/lib/growth/engine';
import { recordIdempotentGrowthEventDurable } from '@/lib/growth/ledger';

export async function triggerGrowthActivationFromBilling(params: {
  eventId: string;
  eventType: StripeActivationInput['eventType'];
  customerEmail: string;
  companyName: string;
  planTier?: StripeActivationInput['planTier'];
  trialDays?: number;
  trade?: ContractorTrade;
  webhookUrl?: string;
}) {
  const plan = buildWorkspaceActivationPlan({
    eventType: params.eventType,
    customerEmail: params.customerEmail,
    companyName: params.companyName,
    planTier: params.planTier,
    trialDays: params.trialDays,
    trade: params.trade,
  });

  const ledger = await recordIdempotentGrowthEventDurable({
    key: `billing:${params.eventId}:${plan.idempotencyKey}`,
    eventType: `stripe.${params.eventType}`,
    email: plan.ownerEmail,
    stage: plan.nextStage,
  });

  const webhook = ledger.duplicate
    ? {
        dispatched: false,
        status: null,
        targetUrlConfigured: Boolean((params.webhookUrl || process.env.N8N_GROWTH_WEBHOOK_URL || '').trim()),
        event: 'billing_event_deduplicated',
      }
    : await dispatchGrowthWebhookSecure({
        event: 'workspace.billing_activated',
        webhookUrl: params.webhookUrl,
        payload: { eventId: params.eventId, activationPlan: plan },
      });

  return { plan, ledger, webhook };
}

export type ContractorTrade = 'electrical' | 'mechanical' | 'hvac' | 'plumbing' | 'civil' | 'general';
export type LeadStage = 'captured' | 'qualified' | 'sequence_active' | 'replied' | 'trial_started' | 'converted' | 'unsubscribed';
export type LeadSource = 'seo_calculator' | 'comparison_page' | 'outbound_list' | 'referral';
export interface ContactConsent { recordedAt: string; source: string; evidence: string; }
export interface ContractorLead {
  id: string; companyName: string; contactName: string; email: string;
  trade: ContractorTrade; crewSize: number; region: string;
  source: LeadSource; sourceReference: string; contactConsent?: ContactConsent; suppressed?: boolean;
  stage: LeadStage; estimatedMonthlySpendUsd: number; leadScore: number;
}
export interface OutreachStep { dayOffset: number; channel: 'email' | 'sms' | 'webhook'; subject: string; bodyTemplate: string; requiresHumanApproval: boolean; }
export interface ConversionPlanInput { monthlyPriceUsd: number; annualDiscountPct: number; targetNewCustomersPerMonth: number; trialToPaidRatePct: number; monthlyChurnPct: number; monthlyAutomationInfraCostUsd: number; }
export interface ConversionPlanSummary { effectiveMonthlyPriceUsd: number; grossMarginPct: number; targetTrialsNeeded: number; projectedNetNewMrrUsd: number; projectedMonthlyNetProfitUsd: number; }
export type ReplySentiment = 'positive_trial' | 'positive_demo' | 'question' | 'not_now' | 'unsubscribe';
export interface ReplyRoutingResult { leadId: string; email: string; sentiment: ReplySentiment; tags: string[]; nextStage: LeadStage; instantActionUrl: string; autoEnrollOnboarding: boolean; requiresHumanReview: boolean; }
export interface StripeActivationInput { eventType: 'checkout.session.completed' | 'customer.subscription.created' | 'customer.subscription.updated' | 'invoice.paid'; customerEmail: string; companyName: string; trialDays?: number; trade?: ContractorTrade; }
export interface WorkspaceActivationPlan { idempotencyKey: string; tenantSlug: string; companyName: string; ownerEmail: string; trade?: ContractorTrade; cleanSlateWorkspace: boolean; trialEndsAfterDays: number; welcomeSequence: OutreachStep[]; nextStage: LeadStage; }
export interface WebhookDispatchResult { dispatched: boolean; status: number | null; targetUrlConfigured: boolean; event: string; error?: string; }
const TRADE_SCORE: Record<ContractorTrade, number> = { electrical: 25, mechanical: 22, hvac: 20, plumbing: 18, civil: 24, general: 15 };
const SOURCE_SCORE: Record<LeadSource, number> = { seo_calculator: 25, comparison_page: 22, referral: 28, outbound_list: 12 };
export function scoreContractorLead(lead: ContractorLead): number {
  const crewPts = Math.min(30, Math.max(5, Math.round(lead.crewSize * 1.5)));
  const budgetPts = lead.estimatedMonthlySpendUsd >= 250 ? 20 : lead.estimatedMonthlySpendUsd >= 100 ? 12 : 5;
  return Math.min(100, (TRADE_SCORE[lead.trade] ?? 15) + (SOURCE_SCORE[lead.source] ?? 10) + crewPts + budgetPts);
}
export function buildOutreachSequence(lead: ContractorLead): OutreachStep[] {
  const consentedAt = lead.contactConsent?.recordedAt ? new Date(lead.contactConsent.recordedAt) : null;
  if (
    lead.suppressed ||
    !lead.contactConsent?.source.trim() ||
    !lead.contactConsent.evidence.trim() ||
    !consentedAt ||
    !Number.isFinite(consentedAt.getTime()) ||
    consentedAt > new Date() ||
    !lead.sourceReference.trim()
  ) return [];

  const score = scoreContractorLead(lead);
  const hi = score >= 65;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://scopeiron.ca').replace(/\/+$/, '');

  return [
    {
      dayOffset: 0,
      channel: "email",
      subject: `${lead.companyName}: ScopeIron Pro information`,
      bodyTemplate: `Hi ${lead.contactName},\n\nYou asked to receive information about ScopeIron Pro. It supports estimating, proposals, timecards, change orders, invoices and job costing for contracting teams.\n\nReview the details at ${siteUrl}/about before anything is sent.`,
      requiresHumanApproval: true,
    },
    {
      dayOffset: 4,
      channel: "email",
      subject: `Re: ${lead.companyName}`,
      bodyTemplate: `Hi ${lead.contactName},\n\nFollowing up on the information you requested. You can review ScopeIron Pro at ${siteUrl}/about.`,
      requiresHumanApproval: true,
    },
    {
      dayOffset: 9,
      channel: hi ? "webhook" : "email",
      subject: hi ? `High-intent trigger: ${lead.companyName} (${score})` : `Quick question for ${lead.companyName}`,
      bodyTemplate: hi
        ? `Route ${lead.companyName} (${lead.email}, score ${score}) to self-serve trial follow-up queue.`
        : `Hi ${lead.contactName},\n\nFollowing up on your request for information. You can review ScopeIron Pro at ${siteUrl}/about.`,
      requiresHumanApproval: true,
    },
  ];
}
export function evaluateConversionEconomics(input: ConversionPlanInput): ConversionPlanSummary {
  const price = Math.max(0, Number(input.monthlyPriceUsd) || 0);
  const disc = Math.min(80, Math.max(0, Number(input.annualDiscountPct) || 0));
  const cust = Math.max(0, Number(input.targetNewCustomersPerMonth) || 0);
  const conv = Math.min(100, Math.max(1, Number(input.trialToPaidRatePct) || 15));
  const churn = Math.min(50, Math.max(0, Number(input.monthlyChurnPct) || 3));
  const infra = Math.max(0, Number(input.monthlyAutomationInfraCostUsd) || 0);
  const effectiveMonthlyPriceUsd = Number((price * (1 - disc / 100)).toFixed(2));
  const gross = Number((cust * effectiveMonthlyPriceUsd).toFixed(2));
  const projectedNetNewMrrUsd = Number((gross * (1 - churn / 100)).toFixed(2));
  const projectedMonthlyNetProfitUsd = Number((projectedNetNewMrrUsd - infra).toFixed(2));
  const grossMarginPct = gross > 0 ? Number((((gross - infra) / gross) * 100).toFixed(1)) : 0;
  return { effectiveMonthlyPriceUsd, grossMarginPct, targetTrialsNeeded: Math.ceil(cust / (conv / 100)), projectedNetNewMrrUsd, projectedMonthlyNetProfitUsd };
}
export function normalizeAndScoreLeads(rawLeads: Array<Partial<ContractorLead>>): ContractorLead[] {
  const seen = new Set<string>(); const out: ContractorLead[] = [];
  rawLeads.forEach((item, i) => {
    const email = String(item.email ?? '').trim().toLowerCase();
    const companyName = String(item.companyName ?? '').trim();
    const contactName = String(item.contactName ?? '').trim();
    const region = String(item.region ?? '').trim();
    const crewSize = Number(item.crewSize);
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !companyName ||
      !contactName ||
      !region ||
      !item.source ||
      !Object.hasOwn(SOURCE_SCORE, item.source) ||
      !String(item.sourceReference ?? '').trim() ||
      String(item.sourceReference).trim().length > 300 ||
      !Number.isFinite(crewSize) ||
      crewSize < 1 ||
      (item.contactConsent !== undefined &&
        (!item.contactConsent ||
          typeof item.contactConsent.recordedAt !== 'string' ||
          typeof item.contactConsent.source !== 'string' ||
          !item.contactConsent.source.trim() ||
          item.contactConsent.source.trim().length > 120 ||
          typeof item.contactConsent.evidence !== 'string' ||
          !item.contactConsent.evidence.trim() ||
          item.contactConsent.evidence.length > 5000))
    ) return;
    if (seen.has(email)) return;
    seen.add(email);
    const lead: ContractorLead = {
      id: String(item.id ?? '').trim() || `lead_${i + 1}`, companyName, contactName, email,
      trade: item.trade ?? 'electrical', crewSize,
      region, source: item.source, sourceReference: String(item.sourceReference).trim(), contactConsent: item.contactConsent, suppressed: item.suppressed, stage: item.stage ?? 'captured',
      estimatedMonthlySpendUsd: Math.max(0, Number(item.estimatedMonthlySpendUsd ?? 0) || 0), leadScore: 0,
    };
    lead.leadScore = scoreContractorLead(lead); out.push(lead);
  });
  return out.sort((a, b) => b.leadScore - a.leadScore);
}
export function routeLeadReplyAndPipeline(params: { leadId?: string; email: string; replyText: string; baseUrl?: string }): ReplyRoutingResult {
  const email = params.email.trim().toLowerCase(); const text = params.replyText.toLowerCase();
  const base = (params.baseUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://scopeiron.ca').replace(/\/+$/, '');
  let sentiment: ReplySentiment = 'question'; let nextStage: LeadStage = 'replied'; let tags = ['inbound_reply'];
  const instantActionUrl = `${base}/demo`; const autoEnrollOnboarding = false; let requiresHumanReview = true;
  if (/\b(unsubscribe|stop|remove me|opt out)\b/.test(text)) { sentiment = 'unsubscribe'; nextStage = 'unsubscribed'; tags = ['dnc']; requiresHumanReview = false; }
  else if (/\b(not interested|no thanks|wrong fit|later)\b/.test(text)) { sentiment = 'not_now'; nextStage = 'sequence_active'; tags = ['nurture_later']; }
  else if (/\b(trial|start|sign up|sandbox|link)\b/.test(text)) { sentiment = 'positive_trial'; nextStage = 'trial_started'; tags = ['hot_lead', 'ready_for_trial']; }
  else if (/\b(demo|walkthrough|call|interested|yes)\b/.test(text)) { sentiment = 'positive_demo'; nextStage = 'replied'; tags = ['hot_lead', 'demo_requested']; }
  return { leadId: String(params.leadId ?? `lead_${Buffer.from(email || 'anon').toString('hex').slice(0, 8)}`), email, sentiment, tags, nextStage, instantActionUrl, autoEnrollOnboarding, requiresHumanReview };
}
export function buildWorkspaceActivationPlan(input: StripeActivationInput): WorkspaceActivationPlan {
  const ownerEmail = input.customerEmail.trim().toLowerCase(); const companyName = input.companyName.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) || !companyName) throw new Error('A valid customer email and company name are required.');
  const slugBase = companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'workspace';
  const trade = input.trade; const isPaid = input.eventType === 'invoice.paid';
  return {
    idempotencyKey: `${input.eventType}:${ownerEmail}:${slugBase}`, tenantSlug: `${slugBase}-${Buffer.from(ownerEmail || 'org').toString('hex').slice(0, 6)}`,
    companyName, ownerEmail, ...(trade ? { trade } : {}), cleanSlateWorkspace: true,
    trialEndsAfterDays: isPaid ? 0 : Math.max(0, Number(input.trialDays ?? 14) || 0),
    welcomeSequence: [
      { dayOffset: 0, channel: 'email', subject: `${companyName} workspace is live`, bodyTemplate: `Workspace setup is available for ${companyName}.`, requiresHumanApproval: true },
      { dayOffset: 2, channel: 'email', subject: `Review workspace settings`, bodyTemplate: `Review labour rates and progress billing settings in the workspace.`, requiresHumanApproval: true },
    ],
    nextStage: isPaid ? 'converted' : 'trial_started',
  };
}
export async function dispatchGrowthWebhookEvent(params: { event: string; payload: Record<string, unknown>; webhookUrl?: string }): Promise<WebhookDispatchResult> {
  const url = (params.webhookUrl || process.env.N8N_GROWTH_WEBHOOK_URL || '').trim();
  return { dispatched: false, status: null, targetUrlConfigured: Boolean(url), event: 'outreach_disabled' };
}
export async function dispatchGrowthWebhookSecure(params: {
  event: string;
  payload: Record<string, unknown>;
  webhookUrl?: string;
  timeoutMs?: number;
}): Promise<WebhookDispatchResult> {
  const url = (params.webhookUrl || process.env.N8N_GROWTH_WEBHOOK_URL || '').trim();
  return { dispatched: false, status: null, targetUrlConfigured: Boolean(url), event: 'outreach_disabled' };
}




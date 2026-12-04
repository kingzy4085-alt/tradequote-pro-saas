import { unsubscribeUrl } from '@/lib/trial-emails';
export type ContractorTrade = 'electrical' | 'mechanical' | 'hvac' | 'plumbing' | 'civil' | 'general';
export type LeadStage = 'captured' | 'qualified' | 'sequence_active' | 'replied' | 'trial_started' | 'converted' | 'unsubscribed';
export interface ContractorLead {
  id: string; companyName: string; contactName: string; email: string;
  trade: ContractorTrade; crewSize: number; region: string;
  source: 'seo_calculator' | 'comparison_page' | 'outbound_list' | 'referral';
  stage: LeadStage; estimatedMonthlySpendUsd: number; leadScore: number;
}
export interface OutreachStep { dayOffset: number; channel: 'email' | 'sms' | 'webhook'; subject: string; bodyTemplate: string; requiresHumanApproval: boolean; }
export interface ConversionPlanInput { monthlyPriceUsd: number; annualDiscountPct: number; targetNewCustomersPerMonth: number; trialToPaidRatePct: number; monthlyChurnPct: number; monthlyAutomationInfraCostUsd: number; }
export interface ConversionPlanSummary { effectiveMonthlyPriceUsd: number; grossMarginPct: number; targetTrialsNeeded: number; projectedNetNewMrrUsd: number; projectedMonthlyNetProfitUsd: number; }
export type ReplySentiment = 'positive_trial' | 'positive_demo' | 'question' | 'not_now' | 'unsubscribe';
export interface ReplyRoutingResult { leadId: string; email: string; sentiment: ReplySentiment; tags: string[]; nextStage: LeadStage; instantActionUrl: string; autoEnrollOnboarding: boolean; requiresHumanReview: boolean; }
export interface StripeActivationInput { eventType: 'checkout.session.completed' | 'customer.subscription.created' | 'customer.subscription.updated' | 'invoice.paid'; customerEmail: string; companyName: string; planTier?: 'starter' | 'pro' | 'multi_crew'; trialDays?: number; trade?: ContractorTrade; }
export interface WorkspaceActivationPlan { idempotencyKey: string; tenantSlug: string; companyName: string; ownerEmail: string; planTier: 'starter' | 'pro' | 'multi_crew'; trade: ContractorTrade; cleanSlateWorkspace: boolean; trialEndsAfterDays: number; welcomeSequence: OutreachStep[]; nextStage: LeadStage; }
export interface WebhookDispatchResult { dispatched: boolean; status: number | null; targetUrlConfigured: boolean; event: string; error?: string; }
const TRADE_SCORE: Record<ContractorTrade, number> = { electrical: 25, mechanical: 22, hvac: 20, plumbing: 18, civil: 24, general: 15 };
const SOURCE_SCORE: Record<ContractorLead['source'], number> = { seo_calculator: 25, comparison_page: 22, referral: 28, outbound_list: 12 };
export function scoreContractorLead(lead: ContractorLead): number {
  const crewPts = Math.min(30, Math.max(5, Math.round(lead.crewSize * 1.5)));
  const budgetPts = lead.estimatedMonthlySpendUsd >= 250 ? 20 : lead.estimatedMonthlySpendUsd >= 100 ? 12 : 5;
  return Math.min(100, (TRADE_SCORE[lead.trade] ?? 15) + (SOURCE_SCORE[lead.source] ?? 10) + crewPts + budgetPts);
}
export function buildOutreachSequence(lead: ContractorLead): OutreachStep[] {
  const score = scoreContractorLead(lead);
  const hi = score >= 65;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://scopeiron.ca").replace(/\/+$/, "");
  const rawBiz = (process.env.BUSINESS_NAME || "").trim();
  const businessName = rawBiz && rawBiz !== "[SENSITIVE]" ? rawBiz : "Ingzys Automation (ScopeIron Pro)";
  const rawAddr = (process.env.BUSINESS_ADDRESS || "").trim();
  const mailingAddress = rawAddr && rawAddr !== "[SENSITIVE]" ? rawAddr : "Moose Jaw, SK, Canada";
  const unsubSecret = (process.env.UNSUBSCRIBE_SECRET || "").trim();
  const unsubLink = unsubSecret && unsubSecret !== "[SENSITIVE]"
    ? unsubscribeUrl(siteUrl, lead.email, unsubSecret, "marketing")
    : `${siteUrl}/api/email/unsubscribe?e=${encodeURIComponent(lead.email)}`;
  const caslFooter = `\n\n---\n${businessName} | ${mailingAddress} | ${siteUrl}\nSent to publicly listed business contact (${lead.email}). Unsubscribe anytime: ${unsubLink}`;

  return [
    {
      dayOffset: 0,
      channel: "email",
      subject: `${lead.companyName}: faster CAD quotes & margin guardrails in ${lead.region}`,
      bodyTemplate: `Hi ${lead.contactName},\n\nSaw ${lead.companyName} handles ${lead.trade} work in ${lead.region}. I built ScopeIron Pro for Canadian ${lead.trade} shops (${lead.crewSize}+ crew) to turn walk-through scopes into branded CAD quotes, proposals, LOTO permits, and WCB timecards without $300/mo per-seat bloat.\n\nTry the live interactive sandbox (no signup or call required): ${siteUrl}/demo${caslFooter}`,
      requiresHumanApproval: false,
    },
    {
      dayOffset: 4,
      channel: "email",
      subject: `Re: ${lead.companyName} - stopping unbilled change orders & labour overrun`,
      bodyTemplate: `Hi ${lead.contactName},\n\nQuick follow-up - most ${lead.trade} contractors lose 5-12% margin to unbilled field extras and late paper timecards. ScopeIron Pro links your estimate straight to digital change orders, progress draws, and live crew job costing.\n\nTest it with sample ${lead.trade} numbers here: ${siteUrl}/demo${caslFooter}`,
      requiresHumanApproval: false,
    },
    {
      dayOffset: 9,
      channel: hi ? "webhook" : "email",
      subject: hi ? `High-intent trigger: ${lead.companyName} (${score})` : `Quick question for ${lead.companyName}`,
      bodyTemplate: hi
        ? `Route ${lead.companyName} (${lead.email}, score ${score}) to self-serve trial follow-up queue.`
        : `Hi ${lead.contactName},\n\nAre you quoting jobs in spreadsheets or using Jobber/ServiceTitan right now? If you ever want a clean self-serve workspace to test on your next quote, start a free 7-day trial here: ${siteUrl}/pricing${caslFooter}`,
      requiresHumanApproval: hi,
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
    const companyName = String(item.companyName ?? '').trim() || `Contractor ${i + 1}`;
    const key = email || `${companyName.toLowerCase()}_${i}`;
    if (seen.has(key)) return; seen.add(key);
    const lead: ContractorLead = {
      id: String(item.id ?? `lead_${i + 1}`), companyName, contactName: String(item.contactName ?? 'Estimator').trim() || 'Estimator',
      email: email || `ops+${i + 1}@example.ca`, trade: item.trade ?? 'electrical', crewSize: Math.max(1, Number(item.crewSize ?? 8) || 8),
      region: String(item.region ?? 'SK').trim() || 'SK', source: item.source ?? 'seo_calculator', stage: item.stage ?? 'captured',
      estimatedMonthlySpendUsd: Math.max(0, Number(item.estimatedMonthlySpendUsd ?? 299) || 299), leadScore: 0,
    };
    lead.leadScore = scoreContractorLead(lead); out.push(lead);
  });
  return out.sort((a, b) => b.leadScore - a.leadScore);
}
export function routeLeadReplyAndPipeline(params: { leadId?: string; email: string; replyText: string; baseUrl?: string }): ReplyRoutingResult {
  const email = params.email.trim().toLowerCase(); const text = params.replyText.toLowerCase();
  const base = (params.baseUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://scopeiron.ca').replace(/\/+$/, '');
  let sentiment: ReplySentiment = 'question'; let nextStage: LeadStage = 'replied'; let tags = ['inbound_reply'];
  let instantActionUrl = `${base}/demo`; let autoEnrollOnboarding = false; let requiresHumanReview = true;
  if (/\b(unsubscribe|stop|remove me|opt out)\b/.test(text)) { sentiment = 'unsubscribe'; nextStage = 'unsubscribed'; tags = ['dnc']; requiresHumanReview = false; }
  else if (/\b(not interested|no thanks|wrong fit|later)\b/.test(text)) { sentiment = 'not_now'; nextStage = 'sequence_active'; tags = ['nurture_later']; requiresHumanReview = false; }
  else if (/\b(trial|start|sign up|sandbox|link)\b/.test(text)) { sentiment = 'positive_trial'; nextStage = 'trial_started'; tags = ['hot_lead', 'ready_for_trial']; instantActionUrl = `${base}/demo?trial=1&email=${encodeURIComponent(email)}`; autoEnrollOnboarding = true; requiresHumanReview = false; }
  else if (/\b(demo|walkthrough|call|interested|yes)\b/.test(text)) { sentiment = 'positive_demo'; nextStage = 'replied'; tags = ['hot_lead', 'demo_requested']; instantActionUrl = `${base}/demo?email=${encodeURIComponent(email)}`; autoEnrollOnboarding = true; requiresHumanReview = false; }
  return { leadId: String(params.leadId ?? `lead_${Buffer.from(email || 'anon').toString('hex').slice(0, 8)}`), email, sentiment, tags, nextStage, instantActionUrl, autoEnrollOnboarding, requiresHumanReview };
}
export function buildWorkspaceActivationPlan(input: StripeActivationInput): WorkspaceActivationPlan {
  const ownerEmail = input.customerEmail.trim().toLowerCase(); const companyName = input.companyName.trim() || 'New Contractor Org';
  const slugBase = companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'workspace';
  const trade = input.trade ?? 'electrical'; const isPaid = input.eventType === 'invoice.paid';
  return {
    idempotencyKey: `${input.eventType}:${ownerEmail}:${slugBase}`, tenantSlug: `${slugBase}-${Buffer.from(ownerEmail || 'org').toString('hex').slice(0, 6)}`,
    companyName, ownerEmail, planTier: input.planTier ?? 'pro', trade, cleanSlateWorkspace: true,
    trialEndsAfterDays: isPaid ? 0 : Math.max(0, Number(input.trialDays ?? 14) || 0),
    welcomeSequence: [
      { dayOffset: 0, channel: 'email', subject: `${companyName} workspace is live`, bodyTemplate: `Clean-slate ${trade} workspace ready for ${companyName}.`, requiresHumanApproval: false },
      { dayOffset: 2, channel: 'email', subject: `Set ${trade} labour rates & retainage`, bodyTemplate: `Configure labour rates, OT rules, and progress billing in 2 minutes.`, requiresHumanApproval: false },
    ],
    nextStage: isPaid ? 'converted' : 'trial_started',
  };
}
export async function dispatchGrowthWebhookEvent(params: { event: string; payload: Record<string, unknown>; webhookUrl?: string }): Promise<WebhookDispatchResult> {
  const url = (params.webhookUrl || process.env.N8N_GROWTH_WEBHOOK_URL || '').trim();
  if (!url) return { dispatched: false, status: null, targetUrlConfigured: false, event: params.event };
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-ScopeIron-Event': params.event }, body: JSON.stringify({ event: params.event, sentAt: new Date().toISOString(), data: params.payload }) });
    return { dispatched: res.ok, status: res.status, targetUrlConfigured: true, event: params.event };
  } catch (err) {
    return { dispatched: false, status: null, targetUrlConfigured: true, event: params.event, error: err instanceof Error ? err.message : 'Webhook failed' };
  }
}
export async function dispatchGrowthWebhookSecure(params: {
  event: string;
  payload: Record<string, unknown>;
  webhookUrl?: string;
  timeoutMs?: number;
}): Promise<WebhookDispatchResult> {
  const url = (params.webhookUrl || process.env.N8N_GROWTH_WEBHOOK_URL || '').trim();
  if (!url) return { dispatched: false, status: null, targetUrlConfigured: false, event: params.event };
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-ScopeIron-Event': params.event };
  const token = (process.env.N8N_GROWTH_WEBHOOK_TOKEN || '').trim();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  try {
    const res = await fetch(url, {
      method: 'POST', headers, signal: AbortSignal.timeout(params.timeoutMs ?? 6000),
      body: JSON.stringify({ event: params.event, sentAt: new Date().toISOString(), data: params.payload }),
    });
    return { dispatched: res.ok, status: res.status, targetUrlConfigured: true, event: params.event };
  } catch (err) {
    return { dispatched: false, status: null, targetUrlConfigured: true, event: params.event, error: err instanceof Error ? err.message : 'Webhook failed' };
  }
}



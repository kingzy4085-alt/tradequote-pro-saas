export type ContractorTrade =
  | 'electrical'
  | 'mechanical'
  | 'hvac'
  | 'plumbing'
  | 'civil'
  | 'general';

export type LeadStage =
  | 'captured'
  | 'qualified'
  | 'sequence_active'
  | 'replied'
  | 'trial_started'
  | 'converted'
  | 'unsubscribed';

export interface ContractorLead {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  trade: ContractorTrade;
  crewSize: number;
  region: string;
  source: 'seo_calculator' | 'comparison_page' | 'outbound_list' | 'referral';
  stage: LeadStage;
  estimatedMonthlySpendUsd: number;
  leadScore: number;
}

export interface OutreachStep {
  dayOffset: number;
  channel: 'email' | 'sms' | 'webhook';
  subject: string;
  bodyTemplate: string;
  requiresHumanApproval: boolean;
}

export interface ConversionPlanInput {
  monthlyPriceUsd: number;
  annualDiscountPct: number;
  targetNewCustomersPerMonth: number;
  trialToPaidRatePct: number;
  monthlyChurnPct: number;
  monthlyAutomationInfraCostUsd: number;
}

export interface ConversionPlanSummary {
  effectiveMonthlyPriceUsd: number;
  grossMarginPct: number;
  targetTrialsNeeded: number;
  projectedNetNewMrrUsd: number;
  projectedMonthlyNetProfitUsd: number;
}

const TRADE_BASE_SCORE: Record<ContractorTrade, number> = {
  electrical: 25,
  mechanical: 22,
  hvac: 20,
  plumbing: 18,
  civil: 24,
  general: 15,
};

const SOURCE_BONUS_SCORE: Record<ContractorLead['source'], number> = {
  seo_calculator: 25,
  comparison_page: 22,
  referral: 28,
  outbound_list: 12,
};

export function scoreContractorLead(lead: ContractorLead): number {
  const tradePts = TRADE_BASE_SCORE[lead.trade] ?? 15;
  const sourcePts = SOURCE_BONUS_SCORE[lead.source] ?? 10;
  const crewPts = Math.min(30, Math.max(5, Math.round(lead.crewSize * 1.5)));
  const budgetPts = lead.estimatedMonthlySpendUsd >= 250 ? 20 : lead.estimatedMonthlySpendUsd >= 100 ? 12 : 5;
  return Math.min(100, tradePts + sourcePts + crewPts + budgetPts);
}

export function buildOutreachSequence(lead: ContractorLead): OutreachStep[] {
  const score = scoreContractorLead(lead);
  const highIntent = score >= 65;

  return [
    {
      dayOffset: 0,
      channel: 'email',
      subject: `${lead.companyName}: cut quoting & job-costing leak in ${lead.region}`,
      bodyTemplate: `Hi ${lead.contactName}, Scope Iron Pro helps ${lead.trade} crews (${lead.crewSize}+ field staff) lock in takeoff margins, T&M change orders, and daily field logs without spreadsheet drag. Worth a 10-min walkthrough or instant sandbox?`,
      requiresHumanApproval: false,
    },
    {
      dayOffset: 3,
      channel: 'email',
      subject: `Re: ${lead.companyName} margin guardrails & progress billing`,
      bodyTemplate: `Quick follow-up for ${lead.contactName} — contractors using Scope Iron Pro flag unbilled extras and margin burn before jobs slip. Want me to send a sample ${lead.trade} job-costing snapshot?`,
      requiresHumanApproval: false,
    },
    {
      dayOffset: 7,
      channel: highIntent ? 'webhook' : 'email',
      subject: highIntent
        ? `Priority high-intent trigger for ${lead.companyName} (score ${score})`
        : `Final check-in for ${lead.companyName}`,
      bodyTemplate: highIntent
        ? `Route ${lead.companyName} (${lead.email}, score ${score}) to automated calendar/trial priority queue.`
        : `Hi ${lead.contactName}, closing this thread for now so I don't crowd your inbox. Reply "sandbox" anytime if you want an instant workspace spin-up.`,
      requiresHumanApproval: highIntent,
    },
  ];
}

export function evaluateConversionEconomics(input: ConversionPlanInput): ConversionPlanSummary {
  const price = Math.max(0, Number(input.monthlyPriceUsd) || 0);
  const discount = Math.min(80, Math.max(0, Number(input.annualDiscountPct) || 0));
  const targetCustomers = Math.max(0, Number(input.targetNewCustomersPerMonth) || 0);
  const trialConv = Math.min(100, Math.max(1, Number(input.trialToPaidRatePct) || 15));
  const churn = Math.min(50, Math.max(0, Number(input.monthlyChurnPct) || 3));
  const infraCost = Math.max(0, Number(input.monthlyAutomationInfraCostUsd) || 0);

  const effectiveMonthlyPriceUsd = Number((price * (1 - discount / 100)).toFixed(2));
  const targetTrialsNeeded = Math.ceil(targetCustomers / (trialConv / 100));
  const grossRevenueUsd = Number((targetCustomers * effectiveMonthlyPriceUsd).toFixed(2));
  const retainedFactor = 1 - churn / 100;
  const projectedNetNewMrrUsd = Number((grossRevenueUsd * retainedFactor).toFixed(2));
  const projectedMonthlyNetProfitUsd = Number((projectedNetNewMrrUsd - infraCost).toFixed(2));
  const grossMarginPct =
    grossRevenueUsd > 0
      ? Number((((grossRevenueUsd - infraCost) / grossRevenueUsd) * 100).toFixed(1))
      : 0;

  return {
    effectiveMonthlyPriceUsd,
    grossMarginPct,
    targetTrialsNeeded,
    projectedNetNewMrrUsd,
    projectedMonthlyNetProfitUsd,
  };
}

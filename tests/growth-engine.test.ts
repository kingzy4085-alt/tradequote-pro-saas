import { describe, expect, it } from 'vitest';
import { buildOutreachSequence, buildWorkspaceActivationPlan, evaluateConversionEconomics, normalizeAndScoreLeads, routeLeadReplyAndPipeline, scoreContractorLead, type ContractorLead } from '@/lib/growth/engine';
describe('growth and automation engine', () => {
  it('scores warm leads above cold leads and builds sequence', () => {
    const warm: ContractorLead = { id: '1', companyName: 'Prairie Power', contactName: 'Alex', email: 'alex@prairie.ca', trade: 'electrical', crewSize: 20, region: 'SK', source: 'seo_calculator', stage: 'qualified', estimatedMonthlySpendUsd: 399, leadScore: 0 };
    const cold: ContractorLead = { id: '2', companyName: 'Small Crew', contactName: 'Sam', email: 'sam@crew.ca', trade: 'general', crewSize: 2, region: 'SK', source: 'outbound_list', stage: 'captured', estimatedMonthlySpendUsd: 49, leadScore: 0 };
    expect(scoreContractorLead(warm)).toBeGreaterThan(scoreContractorLead(cold));
    expect(buildOutreachSequence(warm).length).toBeGreaterThanOrEqual(3);
  });
  it('computes margin, reply trial routing, and clean-slate activation', () => {
    const econ = evaluateConversionEconomics({ monthlyPriceUsd: 299, annualDiscountPct: 10, targetNewCustomersPerMonth: 20, trialToPaidRatePct: 25, monthlyChurnPct: 2, monthlyAutomationInfraCostUsd: 200 });
    expect(econ.grossMarginPct).toBeGreaterThan(90);
    const batch = normalizeAndScoreLeads([{ email: 'a@x.ca', companyName: 'A' }, { email: 'A@X.CA', companyName: 'A2' }]);
    expect(batch.length).toBe(1);
    const routed = routeLeadReplyAndPipeline({ email: 'a@x.ca', replyText: 'send trial link', baseUrl: 'https://scopeiron.ca' });
    expect(routed.nextStage).toBe('trial_started');
    const plan = buildWorkspaceActivationPlan({ eventType: 'checkout.session.completed', customerEmail: 'a@x.ca', companyName: 'A' });
    expect(plan.cleanSlateWorkspace).toBe(true);
  });
});
import { describe, expect, it } from 'vitest';
import { recordIdempotentGrowthEvent, resolveNextLeadStage } from '@/lib/growth/ledger';

describe('growth idempotency ledger and stage guard', () => {
  it('deduplicates repeated keys and prevents stage regression', () => {
    const first = recordIdempotentGrowthEvent({ key: 'test-key-1', eventType: 'lead.pipeline_scored', email: 'crew@example.ca', stage: 'trial_started' });
    expect(first.duplicate).toBe(false);
    const second = recordIdempotentGrowthEvent({ key: 'test-key-1', eventType: 'lead.pipeline_scored', email: 'crew@example.ca', stage: 'captured' });
    expect(second.duplicate).toBe(true);
    expect(second.record.hits).toBe(2);
    expect(resolveNextLeadStage('trial_started', 'sequence_active')).toBe('trial_started');
  });
});

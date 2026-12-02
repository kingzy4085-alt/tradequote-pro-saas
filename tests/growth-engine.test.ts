import { describe, expect, it } from 'vitest';
import {
  buildOutreachSequence,
  evaluateConversionEconomics,
  scoreContractorLead,
  type ContractorLead,
} from '@/lib/growth/engine';

describe('growth and automation engine', () => {
  it('scores high-intent SEO calculator leads above low-budget cold leads', () => {
    const warmLead: ContractorLead = {
      id: '1',
      companyName: 'Prairie Power & Controls',
      contactName: 'Alex',
      email: 'alex@prairiepower.ca',
      trade: 'electrical',
      crewSize: 20,
      region: 'Saskatchewan',
      source: 'seo_calculator',
      stage: 'qualified',
      estimatedMonthlySpendUsd: 399,
      leadScore: 0,
    };
    const coldLead: ContractorLead = {
      id: '2',
      companyName: 'Small Crew',
      contactName: 'Sam',
      email: 'sam@smallcrew.ca',
      trade: 'general',
      crewSize: 2,
      region: 'SK',
      source: 'outbound_list',
      stage: 'captured',
      estimatedMonthlySpendUsd: 49,
      leadScore: 0,
    };

    expect(scoreContractorLead(warmLead)).toBeGreaterThan(scoreContractorLead(coldLead));
    const seq = buildOutreachSequence(warmLead);
    expect(seq.length).toBeGreaterThanOrEqual(3);
  });

  it('calculates margin and trial volume cleanly', () => {
    const summary = evaluateConversionEconomics({
      monthlyPriceUsd: 299,
      annualDiscountPct: 10,
      targetNewCustomersPerMonth: 20,
      trialToPaidRatePct: 25,
      monthlyChurnPct: 2,
      monthlyAutomationInfraCostUsd: 200,
    });

    expect(summary.effectiveMonthlyPriceUsd).toBe(269.1);
    expect(summary.targetTrialsNeeded).toBe(80);
    expect(summary.projectedMonthlyNetProfitUsd).toBeGreaterThan(4000);
    expect(summary.grossMarginPct).toBeGreaterThan(90);
  });
});

import { NextRequest, NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import {
  buildOutreachSequence,
  evaluateConversionEconomics,
  scoreContractorLead,
  type ContractorLead,
  type ConversionPlanInput,
} from '@/lib/growth/engine';

export async function POST(req: NextRequest) {
  const ctx = await requireApi({ minRank: 3, write: true });
  if (ctx instanceof Response) return ctx;

  try {
    const body = (await req.json()) as {
      lead?: ContractorLead;
      economics?: ConversionPlanInput;
    };

    const lead: ContractorLead = {
      id: String(body.lead?.id ?? 'lead_preview'),
      companyName: String(body.lead?.companyName ?? 'Sample Trade Co.'),
      contactName: String(body.lead?.contactName ?? 'Estimator'),
      email: String(body.lead?.email ?? 'ops@example.ca'),
      trade: body.lead?.trade ?? 'electrical',
      crewSize: Number(body.lead?.crewSize ?? 10),
      region: String(body.lead?.region ?? 'SK'),
      source: body.lead?.source ?? 'seo_calculator',
      stage: body.lead?.stage ?? 'captured',
      estimatedMonthlySpendUsd: Number(body.lead?.estimatedMonthlySpendUsd ?? 299),
      leadScore: 0,
    };

    lead.leadScore = scoreContractorLead(lead);
    const sequence = buildOutreachSequence(lead);
    const economics = evaluateConversionEconomics(
      body.economics ?? {
        monthlyPriceUsd: 299,
        annualDiscountPct: 15,
        targetNewCustomersPerMonth: 25,
        trialToPaidRatePct: 20,
        monthlyChurnPct: 3,
        monthlyAutomationInfraCostUsd: 250,
      }
    );

    return NextResponse.json(
      { ok: true, lead, sequence, economics },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid growth pipeline request';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

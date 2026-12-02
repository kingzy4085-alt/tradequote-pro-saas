export interface JobCostInput {
  quotedMaterialCost: number;
  quotedLabourHours: number;
  baseLabourRate: number;
  overtimeMultiplier: number;
  actualMaterialCost: number;
  actualRegularHours: number;
  actualOvertimeHours: number;
  approvedChangeOrderValue: number;
  unbilledExtraHours: number;
  unbilledExtraMaterial: number;
  percentComplete: number;
  retainagePct: number;
}

export interface MarginGuardrailAlert {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  action: string;
}

export interface DraftChangeOrderSummary {
  code: string;
  unbilledLabourHours: number;
  unbilledMaterialCost: number;
  billableTotal: number;
  marginRecovered: number;
}

export interface ProgressBillingSummary {
  revisedContractValue: number;
  percentComplete: number;
  grossEarnedToDate: number;
  retainageHeldToDate: number;
  netInvoiceDueNow: number;
}

export interface JobCostSnapshot {
  quotedLabourCost: number;
  quotedTotalCost: number;
  quotedContractValue: number;
  actualLabourCost: number;
  actualTotalCost: number;
  unbilledDriftCost: number;
  earnedValueContract: number;
  costVariance: number;
  projectedMarginDollars: number;
  projectedMarginPct: number;
  unbilledMarginLeakage: number;
  recommendedChangeOrderPrice: number;
  grossProgressBillingDue: number;
  retainageHeld: number;
  netProgressInvoiceDue: number;
  burnStatus: 'healthy' | 'watch' | 'overrun';
  guardrails: MarginGuardrailAlert[];
  draftChangeOrder: DraftChangeOrderSummary;
  progressBilling: ProgressBillingSummary;
}

export function calculateJobCostSnapshot(
  input: JobCostInput,
  defaultMarkupPct = 28
): JobCostSnapshot {
  const pctComplete = Math.max(0, Math.min(100, input.percentComplete));
  const retainageRate = Math.max(0, Math.min(50, input.retainagePct)) / 100;
  const markupFactor = 1 + Math.max(0, defaultMarkupPct) / 100;
  const otMult = Math.max(1, input.overtimeMultiplier);

  const quotedLabourCost = Number(
    (input.quotedLabourHours * input.baseLabourRate).toFixed(2)
  );
  const quotedTotalCost = Number(
    (input.quotedMaterialCost + quotedLabourCost).toFixed(2)
  );
  const quotedContractValue = Number(
    (quotedTotalCost * markupFactor).toFixed(2)
  );
  const revisedContractValue = Number(
    (quotedContractValue + input.approvedChangeOrderValue).toFixed(2)
  );

  const actualLabourCost = Number(
    (
      input.actualRegularHours * input.baseLabourRate +
      input.actualOvertimeHours * input.baseLabourRate * otMult
    ).toFixed(2)
  );
  const actualTotalCost = Number(
    (input.actualMaterialCost + actualLabourCost).toFixed(2)
  );

  const unbilledLabourCost = Number(
    (input.unbilledExtraHours * input.baseLabourRate * otMult).toFixed(2)
  );
  const unbilledMaterialCost = Number(
    Math.max(0, input.unbilledExtraMaterial).toFixed(2)
  );
  const unbilledDriftCost = Number(
    (unbilledLabourCost + unbilledMaterialCost).toFixed(2)
  );

  const earnedValueContract = Number(
    (revisedContractValue * (pctComplete / 100)).toFixed(2)
  );
  const effectiveActualCost = Number(
    (actualTotalCost + unbilledDriftCost).toFixed(2)
  );
  const costVariance = Number(
    (earnedValueContract - effectiveActualCost).toFixed(2)
  );

  const projectedMarginDollars = Number(
    (revisedContractValue - effectiveActualCost).toFixed(2)
  );
  const projectedMarginPct =
    revisedContractValue > 0
      ? Number(((projectedMarginDollars / revisedContractValue) * 100).toFixed(1))
      : 0;

  const recommendedChangeOrderPrice = Number(
    (unbilledDriftCost * markupFactor).toFixed(2)
  );
  const unbilledMarginLeakage = Number(
    Math.max(0, recommendedChangeOrderPrice - unbilledDriftCost).toFixed(2)
  );

  const grossProgressBillingDue = earnedValueContract;
  const retainageHeld = Number(
    (grossProgressBillingDue * retainageRate).toFixed(2)
  );
  const netProgressInvoiceDue = Number(
    (grossProgressBillingDue - retainageHeld).toFixed(2)
  );

  let burnStatus: JobCostSnapshot['burnStatus'] = 'healthy';
  if (projectedMarginPct < 10 || costVariance < -2500) {
    burnStatus = 'overrun';
  } else if (projectedMarginPct < 18 || costVariance < 0) {
    burnStatus = 'watch';
  }

  const guardrails: MarginGuardrailAlert[] = [];

  if (unbilledDriftCost > 0) {
    guardrails.push({
      id: 'unbilled-drift',
      severity: unbilledDriftCost >= 2000 ? 'critical' : 'warning',
      title: `Unbilled Scope / T&M Drift Detected ($${unbilledDriftCost.toFixed(2)} raw cost)`,
      action: `Convert to Change Order / T&M ticket for $${recommendedChangeOrderPrice.toFixed(2)} before billing.`,
    });
  }

  if (input.actualOvertimeHours > 0) {
    guardrails.push({
      id: 'overtime-burn',
      severity: input.actualOvertimeHours >= 20 ? 'warning' : 'info',
      title: `Overtime Logged (${input.actualOvertimeHours} OT hrs @ ${otMult.toFixed(2)}x)`,
      action: 'Verify shift authorization and billable outage/shutdown coverage on active progress draw.',
    });
  }

  if (costVariance < 0) {
    guardrails.push({
      id: 'earned-vs-actual',
      severity: 'critical',
      title: `Earned Value Behind Actual Spend by $${Math.abs(costVariance).toFixed(2)}`,
      action: 'Review remaining labor hours, crew mix, and next milestone billing cut-off.',
    });
  }

  if (guardrails.length === 0) {
    guardrails.push({
      id: 'on-track',
      severity: 'info',
      title: 'Margin & Burn Guardrails Healthy',
      action: 'Keep daily logs, LOTO sign-offs, and timecards synced to protect milestone billing.',
    });
  }

  const draftChangeOrder: DraftChangeOrderSummary = {
    code: 'CO-DRAFT-01',
    unbilledLabourHours: input.unbilledExtraHours,
    unbilledMaterialCost,
    billableTotal: recommendedChangeOrderPrice,
    marginRecovered: unbilledMarginLeakage,
  };

  const progressBilling: ProgressBillingSummary = {
    revisedContractValue,
    percentComplete: pctComplete,
    grossEarnedToDate: grossProgressBillingDue,
    retainageHeldToDate: retainageHeld,
    netInvoiceDueNow: netProgressInvoiceDue,
  };

  return {
    quotedLabourCost,
    quotedTotalCost,
    quotedContractValue,
    actualLabourCost,
    actualTotalCost,
    unbilledDriftCost,
    earnedValueContract,
    costVariance,
    projectedMarginDollars,
    projectedMarginPct,
    unbilledMarginLeakage,
    recommendedChangeOrderPrice,
    grossProgressBillingDue,
    retainageHeld,
    netProgressInvoiceDue,
    burnStatus,
    guardrails,
    draftChangeOrder,
    progressBilling,
  };
}

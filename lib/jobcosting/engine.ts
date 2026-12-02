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
}

export function calculateJobCostSnapshot(
  input: JobCostInput,
  defaultMarkupPct = 28
): JobCostSnapshot {
  const pctComplete = Math.max(0, Math.min(100, input.percentComplete));
  const retainageRate = Math.max(0, Math.min(50, input.retainagePct)) / 100;
  const markupFactor = 1 + Math.max(0, defaultMarkupPct) / 100;

  const quotedLabourCost = Number(
    (input.quotedLabourHours * input.baseLabourRate).toFixed(2)
  );
  const quotedTotalCost = Number(
    (input.quotedMaterialCost + quotedLabourCost).toFixed(2)
  );
  const quotedContractValue = Number(
    ((quotedTotalCost * markupFactor) + input.approvedChangeOrderValue).toFixed(2)
  );

  const actualLabourCost = Number(
    (
      input.actualRegularHours * input.baseLabourRate +
      input.actualOvertimeHours * input.baseLabourRate * Math.max(1, input.overtimeMultiplier)
    ).toFixed(2)
  );
  const actualTotalCost = Number(
    (input.actualMaterialCost + actualLabourCost).toFixed(2)
  );

  const unbilledDriftCost = Number(
    (
      input.unbilledExtraHours * input.baseLabourRate * Math.max(1, input.overtimeMultiplier) +
      input.unbilledExtraMaterial
    ).toFixed(2)
  );

  const earnedValueContract = Number(
    (quotedContractValue * (pctComplete / 100)).toFixed(2)
  );
  const effectiveActualCost = Number(
    (actualTotalCost + unbilledDriftCost).toFixed(2)
  );
  const costVariance = Number(
    (earnedValueContract - effectiveActualCost).toFixed(2)
  );

  const projectedMarginDollars = Number(
    (quotedContractValue - effectiveActualCost).toFixed(2)
  );
  const projectedMarginPct =
    quotedContractValue > 0
      ? Number(((projectedMarginDollars / quotedContractValue) * 100).toFixed(1))
      : 0;

  const unbilledMarginLeakage = Number(
    (unbilledDriftCost * markupFactor).toFixed(2)
  );
  const recommendedChangeOrderPrice = Number(
    (unbilledDriftCost * markupFactor).toFixed(2)
  );

  const grossProgressBillingDue = Number(
    (earnedValueContract).toFixed(2)
  );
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
  };
}

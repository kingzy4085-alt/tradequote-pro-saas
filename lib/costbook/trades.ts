import type { PricedLine, Trade } from './types';

export const TRADE_MULTIPLIERS: Record<Trade, number> = {
  electrical: 1.15,
  plumbing: 1.1,
  hvac: 1.1,
  carpentry: 1,
  drywall: 1,
  insulation: 1,
  concrete: 1,
  roofing: 1,
  painting: 1,
  flooring: 1,
  general: 1,
};

export function getTradeMultiplier(
  trade: Trade | null | undefined,
  overrides?: Partial<Record<Trade, number>>,
): number {
  if (!trade) return 1;
  const raw = overrides?.[trade] ?? TRADE_MULTIPLIERS[trade] ?? 1;
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

export function applyTradeMultiplierToLine(
  line: PricedLine,
  opts?: {
    multipliers?: Partial<Record<Trade, number>>;
    applyTo?: 'labourHours' | 'materialCost' | 'both';
  },
): PricedLine {
  const factor = getTradeMultiplier(line.trade, opts?.multipliers);
  if (factor === 1) return line;

  const target = opts?.applyTo ?? 'both';
  return {
    ...line,
    materialUnitCost:
      target === 'materialCost' || target === 'both'
        ? line.materialUnitCost * factor
        : line.materialUnitCost,
    labourHoursPerUnit:
      target === 'labourHours' || target === 'both'
        ? line.labourHoursPerUnit * factor
        : line.labourHoursPerUnit,
  };
}

export type Trade =
  | 'electrical'
  | 'hvac'
  | 'plumbing'
  | 'instrumentation'
  | 'general';

export type JobsiteConditionId =
  | 'standard_commercial'
  | 'occupied_retrofit_shutdown'
  | 'remote_winter_high_spec';

export type TradeMultiplierTarget = 'material' | 'labour' | 'both' | 'materialCost' | 'labourHours';

export interface JobsiteConditionPreset {
  id: JobsiteConditionId;
  label: string;
  summary: string;
  materialFactor: number;
  labourFactor: number;
}

export const TRADE_MULTIPLIERS: Record<Trade, number> = {
  electrical: 1.15,
  hvac: 1.1,
  plumbing: 1.1,
  instrumentation: 1.2,
  general: 1.0,
};

export const JOBSITE_CONDITIONS: Record<JobsiteConditionId, JobsiteConditionPreset> = {
  standard_commercial: {
    id: 'standard_commercial',
    label: 'Standard Commercial',
    summary: 'Baseline commercial access, normal material supply, and standard day-shift pace.',
    materialFactor: 1.0,
    labourFactor: 1.0,
  },
  occupied_retrofit_shutdown: {
    id: 'occupied_retrofit_shutdown',
    label: 'Occupied / Retrofit / Shutdown',
    summary: 'Live tie-ins, phased work zones, and tight outage windows that slow crew productivity.',
    materialFactor: 1.05,
    labourFactor: 1.25,
  },
  remote_winter_high_spec: {
    id: 'remote_winter_high_spec',
    label: 'Remote / Winter / High-Spec',
    summary: 'Freight/cold-weather exposure, specialty specs, and heavy handling requirements.',
    materialFactor: 1.15,
    labourFactor: 1.2,
  },
};

export function getTradeMultiplier(
  trade: Trade | string | null | undefined,
  overrides?: Partial<Record<string, number>>
): number {
  const key = (trade ?? 'general').toLowerCase();
  const overrideVal = overrides?.[key];
  if (typeof overrideVal === 'number' && Number.isFinite(overrideVal) && overrideVal > 0) {
    return overrideVal;
  }
  const baseVal = TRADE_MULTIPLIERS[key as Trade];
  if (typeof baseVal === 'number' && Number.isFinite(baseVal) && baseVal > 0) {
    return baseVal;
  }
  return 1.0;
}

export function applyTradeMultiplierToLine<
  T extends { materialUnitCost: number; labourHoursPerUnit: number; trade?: string | null }
>(
  line: T,
  options?: {
    multiplier?: number;
    multipliers?: Partial<Record<string, number>>;
    overrides?: Partial<Record<string, number>>;
    applyTo?: TradeMultiplierTarget;
    scaleMaterial?: boolean;
    scaleLabour?: boolean;
  }
): T {
  const target = options?.applyTo ?? 'both';
  const scaleMaterial = options?.scaleMaterial ?? ((target === 'material' || target === 'materialCost' || target === 'both'));
  const scaleLabour = options?.scaleLabour ?? ((target === 'labour' || target === 'labourHours' || target === 'both'));
  const combinedOverrides = {
    ...(options?.multipliers ?? {}),
    ...(options?.overrides ?? {}),
  };

  const mult =
    typeof options?.multiplier === 'number' && Number.isFinite(options.multiplier) && options.multiplier > 0
      ? options.multiplier
      : getTradeMultiplier(line.trade, combinedOverrides);

  return {
    ...line,
    materialUnitCost: scaleMaterial
      ? Number((line.materialUnitCost * mult).toFixed(2))
      : line.materialUnitCost,
    labourHoursPerUnit: scaleLabour
      ? Number((line.labourHoursPerUnit * mult).toFixed(3))
      : line.labourHoursPerUnit,
  };
}

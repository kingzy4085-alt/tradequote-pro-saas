// One place that turns a job template into a priced quote, used by the landing builder, the demo and
// the tests. It adds nothing to the engine: lines come from a calculator or the template, prices from
// priceTakeoff, and every figure from estimateTotals, so it always agrees with a real estimate.
import { CORE_ITEMS, billingRate, getRegion, priceTakeoff, salesTax, toEstimateLines, type PricedLine, type TakeoffLine } from '@/lib/costbook';
import { getCalculator, runCalculator } from '@/lib/calc/registry';
import type { CalcInput } from '@/lib/calc/types';
import { estimateTotals, type EstimateLine } from '@/lib/estimate-math';
import { getTemplate, type JobTemplate } from './job-templates';

export interface TakeoffPart {
  label: string;
  lines: TakeoffLine[];
  /** The calculator that sized this part, or null when the template's typical scope did. */
  calcName: string | null;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** The takeoff for a template at a job size: a real calculator where one exists, the typical scope otherwise. */
export function templateTakeoff(template: JobTemplate, size: number, optionId?: string): TakeoffPart[] {
  const s = clamp(Number.isFinite(size) ? size : template.scale.default, template.scale.min, template.scale.max);
  const choice = template.option?.choices.find((c) => c.id === optionId) ?? template.option?.choices.find((c) => c.id === template.option!.default);
  return template.parts.map((part, partIndex) => {
    const calc = part.calc ? getCalculator(part.calc.id) : undefined;
    if (part.calc && calc && calc.fields.some((f) => f.key === part.calc!.scaleKey)) {
      const input: CalcInput = { ...part.calc.input, [part.calc.scaleKey]: s };
      const result = runCalculator(calc.id, input);
      if (result && result.takeoff.length > 0) return { label: part.label, lines: result.takeoff, calcName: calc.name };
    }
    const lines: TakeoffLine[] = [...(partIndex === 0 && choice ? choice.lines : []), ...part.lines].flatMap((l) => {
      const item = CORE_ITEMS[l.code];
      const quantity = Math.ceil((l.fixed ?? 0) + (l.per ?? 0) * s - 1e-9);
      return item && quantity > 0 ? [{ code: l.code, description: item.description, quantity, unit: item.unit }] : [];
    });
    return { label: part.label, lines, calcName: null };
  });
}

export interface QuoteOptions {
  templateId: string;
  region: string;
  markupPct: number;
  /** Job size in the template's own unit. */
  size?: number;
  /** Which equipment choice, for templates that have one. */
  option?: string;
  /** Hourly rate; the engine's billing rate for the trade when left out. */
  labourRate?: number;
  /** Quantity overrides by line position. */
  qty?: Record<number, number>;
}

export interface Quote {
  template: JobTemplate;
  parts: TakeoffPart[];
  /**
   * Every takeoff line in takeoff order, including lines edited down to zero. `material` is the line's
   * materials cost and adds up to totals.material; `sell` is its client price, with labour and markup
   * in it, and adds up to totals.beforeTax. Show one or the other next to the matching subtotal.
   */
  rows: { line: PricedLine; material: number; sell: number }[];
  /** Priced lines with a quantity; `estimateLines` is the same list in estimate shape. */
  priced: PricedLine[];
  estimateLines: EstimateLine[];
  totals: ReturnType<typeof estimateTotals>;
  province: string;
  regionName: string;
  /** The labour rate is always the province's, so copy about labour uses this name, never the city's. */
  provinceName: string;
  /** The city only when its material prices differ from its province's; the province otherwise. */
  materialsName: string;
  materialFactor: number;
  taxPct: number;
  taxNote: string | undefined;
  labourRate: number;
  suggestedRate: number;
  markupPct: number;
  size: number;
  /** True when no line carries a price or labour hours yet. */
  unpriced: boolean;
}

export function buildQuote(opts: QuoteOptions): Quote {
  const template = getTemplate(opts.templateId);
  const size = clamp(opts.size ?? template.scale.default, template.scale.min, template.scale.max);
  const region = getRegion(opts.region);
  const province = getRegion(region.province);
  const parts = templateTakeoff(template, size, opts.option);
  const takeoff = parts.flatMap((p) => p.lines).map((l, i) => (opts.qty && opts.qty[i] !== undefined ? { ...l, quantity: Math.max(0, opts.qty[i]) } : l));
  const all = priceTakeoff(takeoff, { region: region.code });
  const priced = all.filter((l) => l.quantity > 0);
  const estimateLines = toEstimateLines(priced);
  // Manitoba taxes the whole price of electrical, plumbing and HVAC work, but only the materials of general trades
  const tax = salesTax(region.province, { trade: template.trade });
  const suggestedRate = billingRate(template.labourClass, region.province);
  const labourRate = opts.labourRate !== undefined && Number.isFinite(opts.labourRate) ? Math.max(0, opts.labourRate) : suggestedRate;
  const markupPct = clamp(Number.isFinite(opts.markupPct) ? opts.markupPct : template.defaultMarkup, 0, 100);
  const totals = estimateTotals(estimateLines, labourRate, markupPct, tax.total);
  let n = 0;
  const rows = all.map((line) => {
    if (!(line.quantity > 0)) return { line, material: 0, sell: 0 };
    const i = n++;
    return { line, material: totals.lines[i].material, sell: totals.sell[i] };
  });
  return {
    template,
    parts,
    rows,
    priced,
    estimateLines,
    totals,
    province: region.province,
    regionName: region.name,
    provinceName: province.name,
    materialsName: region.materialFactor === province.materialFactor ? province.name : region.name,
    materialFactor: region.materialFactor,
    taxPct: tax.total,
    taxNote: tax.pstOnInstalledMaterials ? 'You pay PST on installed materials here, so the client is charged GST only. The material prices above already include it.' : undefined,
    labourRate,
    suggestedRate,
    markupPct,
    size,
    unpriced: totals.material === 0 && totals.labourHours === 0,
  };
}

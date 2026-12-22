// Pure rules behind the estimate editor's price book, calculators, labour rate and tax helpers.
// No React and no network, so every rule here is tested on its own.
import {
  COSTBOOK_AS_OF,
  REGIONS,
  billingRate,
  getRegion,
  labourCost,
  priceTakeoff,
  regionsForProvince,
  salesTax,
  toEstimateLines,
  type CatalogItem,
  type CompanyPrice,
  type Confidence,
  type LabourClass,
  type PricedLine,
  type ShopType,
  type TakeoffLine,
  type Trade,
  type VendorQuote,
} from '@/lib/costbook';
import type { EstimateLine } from '@/lib/estimate-math';

export const REGION_STORAGE_KEY = 'tq-estimate-region';
export const TRADE_STORAGE_KEY = 'tq-estimate-trade';
/** Session storage for lines a calculator on the Estimates page hands to the new estimate it starts. */
export const calcHandoffKey = (estimateId: string) => `sip-calc-handoff:${estimateId}`;
export const SUPPLIER_STORAGE_KEY = 'tq-estimate-supplier';

/**
 * What the editor sends for an estimate's details. A cleared rate goes as 0: sent blank, the database works the
 * total out without it and then puts the old rate back.
 */
export function headerForSave<T extends Record<string, string>>(header: T): T {
  const out: Record<string, string> = { ...header };
  for (const k of ['labour_rate', 'markup_percentage', 'tax_percentage']) if (k in out && !out[k].trim()) out[k] = '0';
  return out as T;
}

export const TRADE_LABEL: Record<Trade, string> = {
  electrical: 'Electrical',
  plumbing: 'Plumbing',
  hvac: 'HVAC',
  carpentry: 'Carpentry',
  drywall: 'Drywall',
  insulation: 'Insulation',
  concrete: 'Concrete',
  roofing: 'Roofing',
  painting: 'Painting',
  flooring: 'Flooring',
  general: 'General',
};

export const LABOUR_CLASS_LABEL: Record<LabourClass, string> = {
  electrician: 'Electrician',
  industrial_electrician: 'Industrial electrician',
  apprentice_electrician: 'Apprentice electrician',
  plumber: 'Plumber',
  pipefitter: 'Pipefitter',
  hvac_mechanic: 'HVAC mechanic',
  sheet_metal: 'Sheet metal worker',
  carpenter: 'Carpenter',
  drywaller: 'Drywaller',
  insulator: 'Insulator',
  concrete_finisher: 'Concrete finisher',
  roofer: 'Roofer',
  painter: 'Painter',
  floor_installer: 'Floor installer',
  welder: 'Welder',
  equipment_operator: 'Equipment operator',
  labourer: 'Labourer',
};

const DEFAULT_CLASS: Record<Trade, LabourClass> = {
  electrical: 'electrician',
  plumbing: 'plumber',
  hvac: 'hvac_mechanic',
  carpentry: 'carpenter',
  drywall: 'drywaller',
  insulation: 'insulator',
  concrete: 'concrete_finisher',
  roofing: 'roofer',
  painting: 'painter',
  flooring: 'floor_installer',
  general: 'carpenter',
};

export const defaultLabourClass = (trade: Trade): LabourClass => DEFAULT_CLASS[trade] ?? 'carpenter';

/** The saved region if it still belongs to the company's province, otherwise the province's own region. */
export function resolveRegion(stored: string | null | undefined, province: string | null | undefined): string {
  const own = getRegion(province).code;
  if (!stored) return own;
  const wanted = String(stored).toUpperCase();
  const allowed = regionsForProvince(getRegion(province).province);
  return allowed.some((r) => r.code === wanted) ? wanted : own;
}

/**
 * The saved region for the job being priced: any known province or city, because a job can be outside the
 * company's own province. Anything unknown falls back to the company's own region.
 */
export function resolveJobRegion(stored: string | null | undefined, province: string | null | undefined): string {
  const wanted = String(stored ?? '').toUpperCase();
  return REGIONS.some((r) => r.code === wanted) ? wanted : getRegion(province).code;
}

/** Metros only make a selector worthwhile when the province has more than itself. */
export const hasMetros = (province: string | null | undefined) => regionsForProvince(getRegion(province).province).length > 1;

/** Reads the price-book route's answer. Anything unexpected means reference prices only. */
export function parseCompanyPrices(json: unknown): CompanyPrice[] {
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((p): CompanyPrice[] => {
    const row = p as Partial<CompanyPrice> | null;
    if (!row || typeof row.itemCode !== 'string' || !row.itemCode) return [];
    const unitCost = Number(row.unitCost);
    if (!Number.isFinite(unitCost) || unitCost < 0) return [];
    const hours = row.labourHours === null || row.labourHours === undefined ? row.labourHours : Number(row.labourHours);
    return [{ itemCode: row.itemCode, unitCost, labourHours: hours === undefined || hours === null || Number.isFinite(hours) ? hours : null, description: row.description ?? null, unit: row.unit ?? null }];
  });
}

export interface PriceBookRow {
  item: CatalogItem;
  priced: PricedLine;
}

/** Catalog items priced for the region: the company's own price, then a supplier's, then the reference. */
export function priceCatalogRows(items: readonly CatalogItem[], region: string, companyPrices: readonly CompanyPrice[], vendorPrices: readonly VendorQuote[] = []): PriceBookRow[] {
  const priced = priceTakeoff(
    items.map((item) => ({ code: item.code, description: item.description, quantity: 1, unit: item.unit })),
    { region, companyPrices, vendorPrices }
  );
  return items.map((item, i) => ({ item, priced: priced[i] }));
}

/** A quantity from a text box: blank or silly means none. */
export function parseQuantity(text: string): number {
  const x = Number(String(text).trim());
  return Number.isFinite(x) && x > 0 ? Math.min(x, 1_000_000) : 0;
}

/**
 * A line that is deliberately hours with no material cost (hanging drywall, tear-off, slab finishing).
 * Calculators mark these "(labour only)" in the description. They are not missing a price, and must
 * never be reported as "price pending" — unlike formwork or a deck joist, whose material cost is
 * genuinely still to enter even though the line also carries hours.
 */
export const isLabourOnlyLine = (l: { description: string; materialUnitCost: number; labourHoursPerUnit: number }): boolean =>
  l.materialUnitCost === 0 && l.labourHoursPerUnit > 0 && /\(labour only\)/i.test(l.description);

/** A priced line whose material cost is still unknown: no source, or a $0 "own figure", and not labour-only. */
export const isPricePendingLine = (l: PricedLine): boolean =>
  !isLabourOnlyLine(l) && l.materialUnitCost === 0 && (l.priceSource === 'none' || l.priceSource === 'line');

export interface BuiltLines {
  lines: EstimateLine[];
  priced: PricedLine[];
  /** Lines with no material price yet (labour-only lines excluded): they come in at $0 to fill in. */
  unpriced: number;
  /** Deliberate labour-only lines: hours, no material cost, nothing to fill in. */
  labourOnly: number;
  fromCompany: number;
  fromVendor: number;
}

/** Takeoff lines priced for the region and turned into estimate lines. */
export function buildEstimateLines(takeoff: readonly TakeoffLine[], region: string, companyPrices: readonly CompanyPrice[], vendorPrices: readonly VendorQuote[] = []): BuiltLines {
  const priced = priceTakeoff(takeoff, { region, companyPrices, vendorPrices }).filter((l) => l.quantity > 0);
  return {
    lines: toEstimateLines(priced),
    priced,
    unpriced: priced.filter(isPricePendingLine).length,
    labourOnly: priced.filter(isLabourOnlyLine).length,
    fromCompany: priced.filter((l) => l.priceSource === 'company').length,
    fromVendor: priced.filter((l) => l.priceSource === 'vendor').length,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What to tell the person after lines were added. */
export function addedNote(built: BuiltLines, regionName: string, from: string): string {
  const parts = [`Added ${plural(built.lines.length, 'line', 'lines')} from ${from}, priced for ${regionName}.`];
  if (built.fromCompany > 0) parts.push(`${plural(built.fromCompany, 'line uses', 'lines use')} your own price.`);
  if (built.fromVendor > 0) parts.push(`${plural(built.fromVendor, 'line uses', 'lines use')} a synced supplier price.`);
  if (built.labourOnly > 0) parts.push(`${plural(built.labourOnly, 'line is', 'lines are')} labour only: hours with no material cost.`);
  if (built.unpriced > 0) parts.push(`${plural(built.unpriced, 'line has', 'lines have')} no price yet: type the material cost in before you send it.`);
  parts.push('Save the estimate to keep them.');
  return parts.join(' ');
}

/**
 * Why an estimate should not become a client proposal yet. `block` stops it outright (nothing priced
 * to propose); `confirm` lists what would go out at $0 so the contractor chooses with eyes open.
 * A labour-only line at $0 material is fine; a described line with quantity, no cost and no hours
 * is a price nobody entered.
 */
export function proposalReadiness(items: readonly EstimateLine[], total: number, labourRate: number): { block: string | null; confirm: string[] } {
  const filled = items.filter((it) => String(it.description).trim() && Number(it.quantity) > 0);
  if (!filled.length) return { block: 'Add at least one line with a description and quantity before creating a proposal.', confirm: [] };
  if (!(total > 0)) return { block: 'This estimate totals $0, so the proposal would quote $0. Price the lines (material cost or labour hours and a labour rate) first.', confirm: [] };
  const confirm: string[] = [];
  const pending = filled.filter(
    (it) => !(Number(it.material_unit_cost) > 0) && !(Number(it.labour_hours_per_unit) > 0) && !/\(labour only\)/i.test(String(it.description))
  );
  if (pending.length) confirm.push(`${plural(pending.length, 'line has', 'lines have')} no material cost and no labour hours, so ${pending.length === 1 ? 'it goes' : 'they go'} out at $0: ${pending.slice(0, 3).map((it) => String(it.description).trim()).join('; ')}${pending.length > 3 ? '; …' : ''}.`);
  const hours = filled.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.labour_hours_per_unit || 0), 0);
  if (hours > 0 && !(labourRate > 0)) confirm.push(`The estimate carries ${Math.round(hours * 100) / 100} labour hours and no labour rate, so the labour goes out at $0.`);
  return { block: null, confirm };
}

export const priceSourceLabel = (source: PricedLine['priceSource']) =>
  source === 'company' ? 'Your price' : source === 'vendor' ? 'Supplier price' : source === 'reference' ? 'Reference' : source === 'line' ? 'Calculated' : 'No price';

/** How much to trust a reference figure, with the month the book was last checked. */
export function confidenceHint(source: PricedLine['priceSource'], confidence: Confidence | null, asOf: string = COSTBOOK_AS_OF): string {
  if (source === 'company') return 'Your saved price. Check it is still current.';
  if (source === 'vendor') return 'A recent supplier price for this region. Confirm with your supplier before you send the quote.';
  if (source !== 'reference') return 'No price on file. Enter your own cost.';
  const how = confidence === 'high' ? 'Seen on a supplier page' : confidence === 'medium' ? 'From a dated price guide' : 'A rough estimate';
  return `${how}, checked ${asOf}. Confirm with your supplier before you send the quote.`;
}

export interface LabourSuggestion {
  /** Fully burdened cost per paid hour. */
  cost: number;
  wage: number;
  burdenPct: number;
  /** Suggested charge-out per hour. */
  charge: number;
}

export function labourSuggestion(labourClass: LabourClass, province: string, shop: ShopType): LabourSuggestion {
  const c = labourCost(labourClass, province, { shop });
  return { cost: c.total, wage: c.wage, burdenPct: c.burdenPct, charge: billingRate(labourClass, province, { shop }) };
}

export const LABOUR_RATE_NOTE = 'This estimate uses one blended labour rate for every hour, so pick the class that does most of the work.';

/** salesTax with the trade where the cost engine accepts it, and without where it does not yet. */
export function salesTaxFor(province: string, trade: Trade) {
  const loose = salesTax as unknown as (p: string, o?: { trade: Trade }) => ReturnType<typeof salesTax>;
  return loose(province, { trade });
}

const HST = new Set(['ON', 'NB', 'NS', 'NL', 'PE']);

/** The tax rule for the province in one sentence a contractor can repeat to a client. */
export function taxSentence(province: string | null | undefined, trade: Trade): string {
  const tax = salesTaxFor(String(province ?? ''), trade);
  const p = tax.province;
  const rate = `${tax.total}%`;
  if (p === 'BC') return `British Columbia: the PST you pay on materials is already in your material cost, so the client is charged GST only (${rate}).`;
  if (p === 'MB') {
    return ['electrical', 'plumbing', 'hvac'].includes(trade)
      ? `Manitoba: electrical, plumbing and HVAC contracts carry 7% RST on the whole contract plus GST, ${rate} in all.`
      : `Manitoba: the PST you pay on materials is already in your material cost, so the client is charged GST only (${rate}).`;
  }
  if (p === 'SK') return `Saskatchewan: 6% PST is charged on the whole contract plus 5% GST, ${rate} in all.`;
  if (p === 'QC') return `Quebec: GST plus QST on the contract, ${rate} in all.`;
  if (HST.has(p)) return `${p === 'ON' ? 'Ontario' : 'Your province'}: HST of ${rate} on the contract.`;
  return `GST of ${rate} on the contract.`;
}

/** Terms with an Exclusions list added. Existing terms are kept; the same list is never added twice. */
export function appendExclusions(terms: string, exclusions: readonly string[]): string {
  const list = exclusions.map((e) => e.trim()).filter(Boolean);
  if (!list.length) return terms;
  const block = `Exclusions:\n${list.map((e) => `- ${e}`).join('\n')}`;
  if (terms.includes(block)) return terms;
  return terms.trim() ? `${terms.replace(/\s+$/, '')}\n\n${block}` : block;
}

// Checks supplier prices before they are saved. Pure, so the cron route and the tests share it.
import { z } from 'zod';
import { REGIONS, getItem, referenceCost } from '@/lib/costbook';

export const VENDOR_PRICE_MAX = 500;
/** A price further than this from the reference cost is held back for a person to look at. */
export const OUTLIER_LIMIT_PCT = 35;
/** The workflow sends our own reference figures under this name until a supplier feed exists. They are never saved. */
export const BASELINE_VENDOR = 'scopeiron-reference-baseline';

const VendorPriceSchema = z.object({
  itemCode: z.string().trim().min(1).max(60),
  regionCode: z.string().trim().min(2).max(40),
  vendor: z.string().trim().min(1).max(120),
  unitCost: z.number({ error: 'unitCost must be a number' }).finite().positive('unitCost must be above zero').max(1_000_000),
  unit: z.string().trim().min(1).max(20),
  sourceUrl: z.url({ protocol: /^https?$/ }).max(500).nullish(),
  observedAt: z.iso.datetime({ offset: true }),
});
export type VendorPrice = z.infer<typeof VendorPriceSchema>;

export interface Refusal {
  index: number;
  itemCode: string | null;
  regionCode: string | null;
  reason: string;
}
export interface Outlier {
  itemCode: string;
  regionCode: string;
  vendor: string;
  unitCost: number;
  referenceCost: number;
  deltaPct: number;
}
export interface VendorPriceCheck {
  accepted: VendorPrice[];
  rejected: Refusal[];
  outliers: Outlier[];
}

const REGION_CODES = new Set(REGIONS.map((r) => r.code));
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 60) : null);

/** Sorts prices into usable, unusable, and too far from the reference. The last row for an item, region and vendor wins. */
export function checkVendorPrices(rows: readonly unknown[]): VendorPriceCheck {
  const accepted = new Map<string, VendorPrice>();
  const rejected: Refusal[] = [];
  const outliers: Outlier[] = [];
  rows.forEach((row, index) => {
    const raw = (row ?? {}) as Record<string, unknown>;
    const refuse = (reason: string) => void rejected.push({ index, itemCode: text(raw.itemCode), regionCode: text(raw.regionCode), reason });
    const parsed = VendorPriceSchema.safeParse(row);
    if (!parsed.success) return refuse(`${parsed.error.issues[0].path.join('.') || 'row'}: ${parsed.error.issues[0].message}`);
    const price = parsed.data;
    const item = getItem(price.itemCode);
    if (!item) return refuse('Unknown cost code');
    // getRegion() falls back to Ontario, which would file a typo under the wrong place
    if (!REGION_CODES.has(price.regionCode)) return refuse('Unknown region');
    if (price.unit !== item.unit) return refuse(`Priced per ${price.unit}, but this code is priced per ${item.unit}`);

    const reference = referenceCost(price.itemCode, price.regionCode)!;
    const deltaPct = (price.unitCost / reference - 1) * 100;
    // The small allowance keeps exactly 35% inside the limit despite floating point
    if (Math.abs(deltaPct) > OUTLIER_LIMIT_PCT + 1e-9) {
      outliers.push({ itemCode: price.itemCode, regionCode: price.regionCode, vendor: price.vendor, unitCost: price.unitCost, referenceCost: Math.round(reference * 1e4) / 1e4, deltaPct: Math.round(deltaPct * 10) / 10 });
      return;
    }
    accepted.set(JSON.stringify([price.itemCode, price.regionCode, price.vendor]), price);
  });
  return { accepted: [...accepted.values()], rejected, outliers };
}

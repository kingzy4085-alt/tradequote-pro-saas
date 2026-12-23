// Checks supplier prices before they are saved. Pure, so the cron route and the tests share it.
// A synced price is only usable with provenance: which vendor, which region, and when it was seen.
// Prices dated in the future, or older than the stale limit, are refused rather than saved over
// fresher figures; nothing here scrapes or invents a supplier price.
import { z } from 'zod';
import { REGIONS, getItem, referenceCost } from '@/lib/costbook';
import { VENDOR_PRICE_AGING_DAYS, VENDOR_PRICE_MAX_AGE_DAYS } from '@/lib/price-book';

import { supplierForVendor, supplierSellsCatalogTrade } from '@/lib/suppliers';

export { VENDOR_PRICE_AGING_DAYS, VENDOR_PRICE_MAX_AGE_DAYS, sanitizeVendorQuotes, vendorPriceAge } from '@/lib/price-book';

export const VENDOR_PRICE_MAX = 500;
/** A price further than this from the reference cost is held back for a person to look at. */
export const OUTLIER_LIMIT_PCT = 35;
/** Clock-skew allowance for a feed that timestamps a price moments before it is sent. */
export const VENDOR_PRICE_FUTURE_SKEW_MS = 60 * 60 * 1000;
/** The workflow sends our own reference figures under this name until a supplier feed exists. They are never saved. */
export const BASELINE_VENDOR = 'scopeiron-reference-baseline';

const squashVendor = (vendor: string) => vendor.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Whether a vendor name is our own reference baseline, however it is capitalised or punctuated. */
export const isBaselineVendor = (vendor: string) => squashVendor(vendor) === squashVendor(BASELINE_VENDOR);

const VendorPriceSchema = z.strictObject({
  itemCode: z.string().trim().min(1).max(60),
  regionCode: z.string().trim().min(2).max(40),
  vendor: z.string().trim().min(1).max(120),
  unitCost: z
    .number({ error: 'unitCost must be a number' })
    .finite()
    .positive('unitCost must be above zero')
    .max(1_000_000)
    .refine((v) => Math.abs(v * 1_000_000 - Math.round(v * 1_000_000)) < 1e-4, 'unitCost must keep to 6 decimal places'),
  unit: z.string().trim().min(1).max(20),
  // Provenance, when the feed has a page to point at. Plain http and look-alike hosts are refused.
  sourceUrl: z.url({ protocol: /^https$/ }).max(500).nullish(),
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
export interface VendorPriceWarning {
  index: number;
  itemCode: string;
  regionCode: string;
  vendor: string;
  message: string;
}
export interface VendorPriceCheck {
  accepted: VendorPrice[];
  rejected: Refusal[];
  outliers: Outlier[];
  /** Accepted, but worth a look: no source page on file, or already aging when it arrived. */
  warnings: VendorPriceWarning[];
  /** Item/region/vendor keys sent more than once; the newest observation is the one kept. */
  duplicates: string[];
}

const REGION_CODES = new Set(REGIONS.map((r) => r.code));
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 60) : null);
const DAY_MS = 86_400_000;

/**
 * Sorts prices into usable, unusable, and too far from the reference. For one item, region and
 * vendor the newest observation wins, so an older row later in the batch cannot overwrite it.
 */
export function checkVendorPrices(rows: readonly unknown[], now: Date = new Date()): VendorPriceCheck {
  const accepted = new Map<string, VendorPrice>();
  const rejected: Refusal[] = [];
  const outliers: Outlier[] = [];
  const warnings: VendorPriceWarning[] = [];
  const duplicates: string[] = [];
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

    const observed = Date.parse(price.observedAt);
    if (!Number.isFinite(observed)) return refuse('observedAt is not a real date');
    if (observed > now.getTime() + VENDOR_PRICE_FUTURE_SKEW_MS) return refuse('observedAt is in the future; a price cannot be seen before it exists');
    const ageDays = (now.getTime() - observed) / DAY_MS;
    if (ageDays > VENDOR_PRICE_MAX_AGE_DAYS) return refuse(`observedAt is ${Math.floor(ageDays)} days old, past the ${VENDOR_PRICE_MAX_AGE_DAYS}-day stale limit`);

    // A known outfitter only prices the trades it sells: EECOL and Westburne are electrical only.
    // An unknown feed vendor is left to the outlier check, but its name stays on the report.
    const supplier = supplierForVendor(price.vendor);
    if (supplier && !supplierSellsCatalogTrade(supplier, item.trade))
      return refuse(`${supplier.name} does not sell ${item.trade} materials, so this cannot be its price`);
    if (price.sourceUrl && supplier) {
      let host = '';
      try {
        host = new URL(price.sourceUrl).hostname.toLowerCase();
      } catch {
        return refuse('sourceUrl is not a usable address');
      }
      if (host !== supplier.website && !host.endsWith(`.${supplier.website}`))
        return refuse(`sourceUrl is on ${host}, not ${supplier.website}, so it does not prove a ${supplier.name} price`);
    }

    const reference = referenceCost(price.itemCode, price.regionCode);
    if (!reference || reference <= 0) return refuse('No regional reference price to check this against');
    const deltaPct = (price.unitCost / reference - 1) * 100;
    // The small allowance keeps exactly 35% inside the limit despite floating point
    if (Math.abs(deltaPct) > OUTLIER_LIMIT_PCT + 1e-9) {
      outliers.push({ itemCode: price.itemCode, regionCode: price.regionCode, vendor: price.vendor, unitCost: price.unitCost, referenceCost: Math.round(reference * 1e4) / 1e4, deltaPct: Math.round(deltaPct * 10) / 10 });
      return;
    }

    const key = JSON.stringify([price.itemCode, price.regionCode, supplier?.id ?? squashVendor(price.vendor)]);
    const kept = accepted.get(key);
    if (kept) {
      const label = `${price.itemCode} ${price.regionCode} ${price.vendor}`;
      if (!duplicates.includes(label)) duplicates.push(label);
      // An older duplicate arriving later in the batch must not overwrite the newer observation
      if (observed < Date.parse(kept.observedAt)) return;
    }
    accepted.set(key, price);
    if (!isBaselineVendor(price.vendor) && !price.sourceUrl)
      warnings.push({ index, itemCode: price.itemCode, regionCode: price.regionCode, vendor: price.vendor, message: 'No sourceUrl on file; vendor and observed date are the only provenance.' });
    if (ageDays > VENDOR_PRICE_AGING_DAYS)
      warnings.push({ index, itemCode: price.itemCode, regionCode: price.regionCode, vendor: price.vendor, message: `Already ${Math.floor(ageDays)} days old when it arrived; it goes stale at ${VENDOR_PRICE_MAX_AGE_DAYS} days.` });
  });
  return { accepted: [...accepted.values()], rejected, outliers, warnings, duplicates };
}


// Server only: reads synced supplier prices for the calculators and estimates.
import { REGIONS, getItem, referenceCost, type VendorQuote } from '@/lib/costbook';
import { VENDOR_PRICE_MAX_AGE_DAYS, vendorPriceAge, type PriceAgeLevel } from '@/lib/price-book';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { supplierForVendor, supplierSellsCatalogTrade, type SupplierId, vendorIsSupplier } from '@/lib/suppliers';
import { OUTLIER_LIMIT_PCT, VENDOR_PRICE_FUTURE_SKEW_MS, isBaselineVendor } from '@/lib/vendor-prices';

export { VENDOR_PRICE_MAX_AGE_DAYS };
const ROW_LIMIT = 1000;

/** Off unless VENDOR_PRICES_ENABLED is exactly true: supplier terms may not allow showing their prices. */
export const vendorPricesEnabled = () => (process.env.VENDOR_PRICES_ENABLED || '').trim().toLowerCase() === 'true';

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** A synced price with where it actually came from: the city asked for, or its province. */
export interface DetailedVendorQuote extends VendorQuote {
  /** 'region' when priced for the region asked for, 'province' when the province-wide price stands in. */
  scope: 'region' | 'province';
  /** The region the price was synced for, which differs from the ask on a province fallback. */
  regionCode: string;
  ageDays: number;
  ageLevel: PriceAgeLevel;
  /** How many distinct vendors stand behind the median. Supplier names stay on the server. */
  vendorCount: number;
}

export interface VendorPriceLoad {
  prices: DetailedVendorQuote[];
  /** The region code asked for, as sent. */
  requestedRegion: string | null;
  /** The region actually priced, or null when the ask was not a known region. */
  regionCode: string | null;
  /** True when any price came from the province because the city had none of its own. */
  provinceFallback: boolean;
  /** True when the read hit the row cap, so some items may be missing and keep the reference. */
  truncated: boolean;
  enabled: boolean;
}

const squashVendor = (vendor: string) => vendor.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * One price per item for a region: the middle of what its suppliers charge. A city with no price of
 * its own uses its province's, and says so in `scope`. An unknown region gets no supplier prices at
 * all rather than Ontario's. Supplier names stay on the server. Any failure means no supplier
 * prices, so the reference is used. With a supplier, only that supplier's prices count: an item it
 * has no price for keeps the reference.
 */
export async function loadVendorPricesDetailed(
  regionCode: string | null | undefined,
  opts: { supplier?: SupplierId | null; now?: Date } = {}
): Promise<VendorPriceLoad> {
  const requestedRegion = typeof regionCode === 'string' && regionCode.trim() ? regionCode.trim().toUpperCase() : null;
  const empty: VendorPriceLoad = { prices: [], requestedRegion, regionCode: null, provinceFallback: false, truncated: false, enabled: vendorPricesEnabled() };
  if (!empty.enabled) return empty;
  const region = REGIONS.find((r) => r.code === requestedRegion);
  if (!region) return empty;
  const now = opts.now ?? new Date();
  try {
    const { data, error } = await createSupabaseAdminClient()
      .from('regional_vendor_prices')
      .select('item_code, region_code, vendor, unit_cost, unit, observed_at')
      .in('region_code', [...new Set([region.code, region.province])])
      .gt('observed_at', new Date(now.getTime() - VENDOR_PRICE_MAX_AGE_DAYS * 86_400_000).toISOString())
      .lte('observed_at', new Date(now.getTime() + VENDOR_PRICE_FUTURE_SKEW_MS).toISOString())
      .order('observed_at', { ascending: false })
      .limit(ROW_LIMIT);
    if (error || !data) throw error ?? new Error('no data');
    const truncated = data.length >= ROW_LIMIT;
    if (truncated) console.warn('Supplier price read hit the row cap; some items will keep the reference price', { region: region.code });

    // One row per item, scope and vendor (newest first from the query): the same vendor written
    // two ways must not count twice in the median.
    const seen = new Set<string>();
    const found = new Map<string, { local: boolean; costs: number[]; asOf: string; vendors: Set<string> }>();
    for (const row of data as Record<string, unknown>[]) {
      const itemCode = typeof row.item_code === 'string' ? row.item_code : '';
      const rowRegion = typeof row.region_code === 'string' ? row.region_code : '';
      const vendor = typeof row.vendor === 'string' ? row.vendor : '';
      const item = getItem(itemCode);
      const cost = Number(row.unit_cost);
      const observed = typeof row.observed_at === 'string' ? Date.parse(row.observed_at) : NaN;
      // Checked again here, because the cost book may have moved since the price was saved, and a
      // single malformed row must not take every other price down with it.
      if (!item || !vendor || isBaselineVendor(vendor) || item.unit !== row.unit) continue;
      if (!Number.isFinite(observed) || observed > now.getTime() + VENDOR_PRICE_FUTURE_SKEW_MS) continue;
      if (now.getTime() - observed > VENDOR_PRICE_MAX_AGE_DAYS * 86_400_000) continue;
      const supplier = supplierForVendor(vendor);
      if (supplier && !supplierSellsCatalogTrade(supplier, item.trade)) continue;
      if (opts.supplier && !vendorIsSupplier(vendor, opts.supplier)) continue;
      const reference = referenceCost(itemCode, rowRegion);
      if (!reference || !(cost > 0) || cost > 1_000_000 || Math.abs(cost / reference - 1) * 100 > OUTLIER_LIMIT_PCT + 1e-9) continue;
      const local = rowRegion === region.code;
      const vendorKey = supplier?.id ?? squashVendor(vendor);
      const dedupe = JSON.stringify([itemCode, local, vendorKey]);
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      const asOf = new Date(observed).toISOString().slice(0, 10);
      const entry = found.get(itemCode);
      if (!entry || (local && !entry.local)) found.set(itemCode, { local, costs: [cost], asOf, vendors: new Set([vendorKey]) });
      else if (entry.local === local) {
        entry.costs.push(cost);
        entry.vendors.add(vendorKey);
        if (asOf < entry.asOf) entry.asOf = asOf;
      }
    }
    const prices = [...found].map(([itemCode, e]) => {
      const age = vendorPriceAge(e.asOf, now);
      return {
        itemCode,
        unitCost: Math.round(median(e.costs) * 1e4) / 1e4,
        asOf: e.asOf,
        scope: e.local ? ('region' as const) : ('province' as const),
        regionCode: e.local ? region.code : region.province,
        ageDays: age.ageDays ?? VENDOR_PRICE_MAX_AGE_DAYS,
        ageLevel: age.level,
        vendorCount: e.vendors.size,
      };
    });
    return { prices, requestedRegion, regionCode: region.code, provinceFallback: prices.some((p) => p.scope === 'province'), truncated, enabled: true };
  } catch (err) {
    console.error('Supplier prices could not be read', err);
    return { ...empty, regionCode: region.code, enabled: true };
  }
}

export async function loadVendorPrices(regionCode: string | null | undefined, opts: { supplier?: SupplierId | null } = {}): Promise<VendorQuote[]> {
  const { prices } = await loadVendorPricesDetailed(regionCode, opts);
  return prices.map(({ itemCode, unitCost, asOf }) => ({ itemCode, unitCost, asOf }));
}

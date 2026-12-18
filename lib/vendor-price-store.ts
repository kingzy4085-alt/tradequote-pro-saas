// Server only: reads synced supplier prices for the calculators and estimates.
import { getItem, getRegion, referenceCost, type VendorQuote } from '@/lib/costbook';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { type SupplierId, vendorIsSupplier } from '@/lib/suppliers';
import { BASELINE_VENDOR, OUTLIER_LIMIT_PCT } from '@/lib/vendor-prices';

/** Three missed 14-day syncs, and a price is too old to quote from. */
export const VENDOR_PRICE_MAX_AGE_DAYS = 45;
const ROW_LIMIT = 1000;

/** Off unless VENDOR_PRICES_ENABLED is exactly true: supplier terms may not allow showing their prices. */
export const vendorPricesEnabled = () => (process.env.VENDOR_PRICES_ENABLED || '').trim().toLowerCase() === 'true';

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * One price per item for a region: the middle of what its suppliers charge. A city with no price of its own uses
 * its province's. Supplier names stay on the server. Any failure means no supplier prices, so the reference is used.
 * With a supplier, only that supplier's prices count: an item it has no price for keeps the reference.
 */
export async function loadVendorPrices(regionCode: string | null | undefined, opts: { supplier?: SupplierId | null } = {}): Promise<VendorQuote[]> {
  if (!vendorPricesEnabled()) return [];
  const region = getRegion(regionCode);
  try {
    const { data, error } = await createSupabaseAdminClient()
      .from('regional_vendor_prices')
      .select('item_code, region_code, vendor, unit_cost, unit, observed_at')
      .in('region_code', [...new Set([region.code, region.province])])
      .gt('observed_at', new Date(Date.now() - VENDOR_PRICE_MAX_AGE_DAYS * 86_400_000).toISOString())
      .order('observed_at', { ascending: false })
      .limit(ROW_LIMIT);
    if (error || !data) throw error ?? new Error('no data');

    const found = new Map<string, { local: boolean; costs: number[]; asOf: string }>();
    for (const row of data) {
      const cost = Number(row.unit_cost);
      const local = row.region_code === region.code;
      // Checked again here, because the cost book may have moved since the price was saved
      const reference = referenceCost(row.item_code, row.region_code);
      if (row.vendor === BASELINE_VENDOR || !reference || getItem(row.item_code)?.unit !== row.unit) continue;
      if (opts.supplier && !vendorIsSupplier(String(row.vendor ?? ''), opts.supplier)) continue;
      if (!(cost > 0) || Math.abs(cost / reference - 1) * 100 > OUTLIER_LIMIT_PCT + 1e-9) continue;
      const entry = found.get(row.item_code);
      const asOf = new Date(row.observed_at).toISOString().slice(0, 10);
      if (!entry || (local && !entry.local)) found.set(row.item_code, { local, costs: [cost], asOf });
      else if (entry.local === local) {
        entry.costs.push(cost);
        if (asOf < entry.asOf) entry.asOf = asOf;
      }
    }
    return [...found].map(([itemCode, e]) => ({ itemCode, unitCost: Math.round(median(e.costs) * 1e4) / 1e4, asOf: e.asOf }));
  } catch (err) {
    console.error('Supplier prices could not be read', err);
    return [];
  }
}

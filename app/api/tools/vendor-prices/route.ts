import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { REGIONS } from '@/lib/costbook';
import { isSupplierId } from '@/lib/suppliers';
import { loadVendorPricesDetailed, vendorPricesEnabled } from '@/lib/vendor-price-store';

export const dynamic = 'force-dynamic';

/**
 * Supplier prices for one region, for the public calculators. Empty until VENDOR_PRICES_ENABLED
 * is true. No supplier names: each price carries only its item, cost and the day it was seen,
 * and the response says when a province-wide price stands in for a city with none of its own.
 * `supplier` (optional) narrows it to one supplier the visitor chose.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const region = params.get('region');
  if (!REGIONS.some((r) => r.code === region)) return jsonError(400, 'Unknown region');
  const supplier = params.get('supplier') || null;
  if (supplier !== null && !isSupplierId(supplier)) return jsonError(400, 'Unknown supplier');
  const load = await loadVendorPricesDetailed(region, { supplier });
  const prices = load.prices.map(({ itemCode, unitCost, asOf }) => ({ itemCode, unitCost, asOf }));
  // Prices change every two weeks; an empty answer is kept only briefly so switching on or recovering shows quickly
  const seconds = vendorPricesEnabled() && prices.length ? 3600 : 60;
  return NextResponse.json(
    { prices, region, provinceFallback: load.provinceFallback, truncated: load.truncated },
    { headers: { 'Cache-Control': `public, s-maxage=${seconds}` } }
  );
}

import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { REGIONS } from '@/lib/costbook';
import { isSupplierId } from '@/lib/suppliers';
import { loadVendorPrices, vendorPricesEnabled } from '@/lib/vendor-price-store';

export const dynamic = 'force-dynamic';

/** Supplier prices for one region, for the public calculators. Empty until VENDOR_PRICES_ENABLED is true. No supplier names.
 * `supplier` (optional) narrows it to one supplier the visitor chose. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const region = params.get('region');
  if (!REGIONS.some((r) => r.code === region)) return jsonError(400, 'Unknown region');
  const supplier = params.get('supplier') || null;
  if (supplier !== null && !isSupplierId(supplier)) return jsonError(400, 'Unknown supplier');
  const prices = await loadVendorPrices(region, { supplier });
  // Prices change every two weeks; an empty answer is kept only briefly so switching on or recovering shows quickly
  const seconds = vendorPricesEnabled() && prices.length ? 3600 : 60;
  return NextResponse.json({ prices }, { headers: { 'Cache-Control': `public, s-maxage=${seconds}` } });
}

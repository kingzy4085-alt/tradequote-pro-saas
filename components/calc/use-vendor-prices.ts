'use client';

import { useEffect, useState } from 'react';
import type { VendorQuote } from '@/lib/costbook';
import type { SupplierId } from '@/lib/suppliers';

const NONE: VendorQuote[] = [];

/**
 * Supplier prices for a region, optionally from one chosen supplier. Empty while loading, when switched off,
 * or on any failure: reference prices are used.
 */
export function useVendorPrices(region: string, supplier: SupplierId | null = null): VendorQuote[] {
  const key = `${region}|${supplier ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; prices: VendorQuote[] }>({ key: '', prices: NONE });
  useEffect(() => {
    const stop = new AbortController();
    const query = new URLSearchParams({ region });
    if (supplier) query.set('supplier', supplier);
    fetch(`/api/tools/vendor-prices?${query}`, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { prices?: VendorQuote[] } | null) => setLoaded({ key, prices: Array.isArray(body?.prices) ? body.prices : NONE }))
      .catch(() => {});
    return () => stop.abort();
  }, [key, region, supplier]);
  // Never price one region or supplier with another's figures while the new ones load
  return loaded.key === key ? loaded.prices : NONE;
}

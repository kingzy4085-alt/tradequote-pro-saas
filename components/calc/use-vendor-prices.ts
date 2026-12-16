'use client';

import { useEffect, useState } from 'react';
import type { VendorQuote } from '@/lib/costbook';

const NONE: VendorQuote[] = [];

/** Supplier prices for a region. Empty while loading, when switched off, or on any failure: reference prices are used. */
export function useVendorPrices(region: string): VendorQuote[] {
  const [loaded, setLoaded] = useState<{ region: string; prices: VendorQuote[] }>({ region: '', prices: NONE });
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/tools/vendor-prices?region=${encodeURIComponent(region)}`, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { prices?: VendorQuote[] } | null) => setLoaded({ region, prices: Array.isArray(body?.prices) ? body.prices : NONE }))
      .catch(() => {});
    return () => stop.abort();
  }, [region]);
  // Never price one region with another's figures while the new ones load
  return loaded.region === region ? loaded.prices : NONE;
}

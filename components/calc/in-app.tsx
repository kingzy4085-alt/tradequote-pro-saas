'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { CoreTrade } from '@/lib/core-trades';

interface InApp {
  province: string;
  setProvince: (code: string) => void;
  trade: CoreTrade | null;
  /** May open estimates, so the company's own prices can be used. */
  seesPrices: boolean;
  /** May make an estimate, and the company can still edit. */
  canEstimate: boolean;
}

// Null on the public site. The calculators are the same in both places, but inside the app they start on the
// company's province and leave out the trial, email and visitor-counting parts.
const Context = createContext<InApp | null>(null);

export const useInApp = () => useContext(Context);

export function InAppCalculators({ province: start, trade, seesPrices, canEstimate, children }: { province: string; trade: CoreTrade | null; seesPrices: boolean; canEstimate: boolean; children: ReactNode }) {
  const [province, setProvince] = useState(start);
  const value = useMemo(() => ({ province, setProvince, trade, seesPrices, canEstimate }), [province, trade, seesPrices, canEstimate]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

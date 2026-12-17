// The four trades Scope Iron Pro is built for, in the order every list shows them.
import type { Trade } from '@/lib/costbook/types';

export const CORE_TRADES = [
  { id: 'electrical', name: 'Electrical' },
  { id: 'plumbing', name: 'Plumbing' },
  { id: 'hvac', name: 'HVAC' },
  { id: 'carpentry', name: 'General carpentry' },
] as const;
export type CoreTrade = (typeof CORE_TRADES)[number]['id'];

export const isCoreTrade = (v: unknown): v is CoreTrade => CORE_TRADES.some((t) => t.id === v);

/** Which of the four a calculator belongs under. Drywall, concrete, roofing and the rest are general carpentry work. */
export const coreTrade = (trade: Trade): CoreTrade => (isCoreTrade(trade) ? trade : 'carpentry');

/** The main trade saved with someone's sign-in, or null. They can edit it themselves, so it only ever sets a starting choice. */
export const savedTrade = (metadata: unknown): CoreTrade | null => {
  const trade = (metadata as { trade?: unknown } | null | undefined)?.trade;
  return isCoreTrade(trade) ? trade : null;
};

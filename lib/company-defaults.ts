// What a new company's estimates start with: the sales tax its province charges on a contract, and a
// typical charge-out rate for its trade there. Both are only starting points the owner can change.
import type { CoreTrade } from './core-trades';
import { defaultLabourClass, labourSuggestion, salesTaxFor } from './estimate-helpers';

export const provinceTax = (province: string, trade: CoreTrade): number => salesTaxFor(province, trade).total;

/** A typical hourly charge for an open shop in the trade, to the dollar. */
export const typicalRate = (province: string, trade: CoreTrade): number => Math.round(labourSuggestion(defaultLabourClass(trade), province, 'open').charge);

export const startingRates = (province: string, trade: CoreTrade) => ({ default_tax: provinceTax(province, trade), default_labour_rate: typicalRate(province, trade) });

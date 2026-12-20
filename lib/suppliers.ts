// The construction outfitters a contractor can choose to price from. Shared by the client and the server.
//
// Choosing a supplier never invents a price: a line shows that supplier's figure only when a synced price
// from it is on file for the region (lib/vendor-price-store.ts). Otherwise the line keeps the regional
// reference price and says so. Supplier prices are not quotes: each supplier prices per account.
import type { CalcTradeGroup } from '@/lib/calc/registry';

export const SUPPLIER_IDS = ['home-depot', 'rona', 'home-hardware', 'eecol', 'westburne'] as const;
export type SupplierId = (typeof SUPPLIER_IDS)[number];

export interface Supplier {
  id: SupplierId;
  name: string;
  /** Building supply sells to every trade; an electrical distributor sells electrical. */
  kind: 'building' | 'electrical';
  trades: readonly CalcTradeGroup[];
  website: string;
}

const ALL: readonly CalcTradeGroup[] = ['electrical', 'plumbing', 'hvac', 'general'];

export const SUPPLIERS: readonly Supplier[] = [
  { id: 'home-depot', name: 'Home Depot', kind: 'building', trades: ALL, website: 'homedepot.ca' },
  { id: 'rona', name: 'RONA', kind: 'building', trades: ALL, website: 'rona.ca' },
  { id: 'home-hardware', name: 'Home Hardware', kind: 'building', trades: ALL, website: 'homehardware.ca' },
  { id: 'eecol', name: 'EECOL Electric', kind: 'electrical', trades: ['electrical'], website: 'eecol.com' },
  { id: 'westburne', name: 'Westburne', kind: 'electrical', trades: ['electrical'], website: 'westburne.ca' },
];

export const isSupplierId = (x: unknown): x is SupplierId => typeof x === 'string' && (SUPPLIER_IDS as readonly string[]).includes(x);

export const getSupplier = (id: string | null | undefined): Supplier | undefined => SUPPLIERS.find((s) => s.id === id);

/** The suppliers that sell a trade group's materials. */
export const suppliersForTrade = (group: CalcTradeGroup): Supplier[] => SUPPLIERS.filter((s) => s.trades.includes(group));

const squash = (x: string) => x.toLowerCase().replace(/^the\s+/, '').replace(/\.(ca|com)$/, '').replace(/[^a-z0-9]/g, '');

/**
 * Whether a synced price's vendor name is this supplier. The sync writes free text, so 'The Home Depot',
 * 'homedepot.ca' and 'home-depot' all match Home Depot, and 'EECOL' matches EECOL Electric.
 */
export function vendorIsSupplier(vendor: string, id: SupplierId): boolean {
  const s = getSupplier(id);
  if (!s) return false;
  const v = squash(vendor);
  return v.length > 0 && [s.id, s.name, s.website].map(squash).some((k) => v === k || (k.startsWith(v) && v.length >= 5) || (v.startsWith(k) && k.length >= 4));
}

/** The known supplier a free-text vendor name belongs to, if any. Unknown feed vendors return undefined. */
export function supplierForVendor(vendor: string): Supplier | undefined {
  return SUPPLIERS.find((s) => vendorIsSupplier(vendor, s.id));
}

/**
 * Whether a supplier sells a catalog item's trade. Catalog trades beyond the four core groups
 * (carpentry, drywall, concrete, ...) file under General, so only building suppliers sell them:
 * an electrical distributor's price for a plumbing or carpentry item is a feed error, not a price.
 */
export function supplierSellsCatalogTrade(supplier: Supplier, catalogTrade: string): boolean {
  const group = catalogTrade === 'electrical' || catalogTrade === 'plumbing' || catalogTrade === 'hvac' ? catalogTrade : 'general';
  return supplier.trades.includes(group as CalcTradeGroup);
}

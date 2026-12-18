'use client';

// The always-visible bar above the estimate's pricing tools: which trade, where the job is, and who the
// contractor buys from. The calculators, the price book and the AI draft all price from these choices.
import { useId } from 'react';
import { Label, Select } from '@/components/ui';
import { useVendorPrices } from '@/components/calc/use-vendor-prices';
import { CALC_TRADE_GROUPS, CALC_TRADE_GROUP_LABEL, calculatorsForGroup, type CalcTradeGroup } from '@/lib/calc/registry';
import { COSTBOOK_AS_OF, getRegion, regionsForProvince } from '@/lib/costbook';
import { headlineTax } from '@/lib/costbook/tax';
import { PROVINCES } from '@/lib/provinces';
import { getSupplier, suppliersForTrade, type SupplierId } from '@/lib/suppliers';

export default function PricingBar({
  region,
  onRegion,
  trade,
  onTrade,
  supplier,
  onSupplier,
}: {
  region: string;
  onRegion: (code: string) => void;
  trade: CalcTradeGroup;
  onTrade: (group: CalcTradeGroup) => void;
  supplier: SupplierId | null;
  onSupplier: (id: SupplierId | null) => void;
}) {
  const id = useId();
  const current = getRegion(region);
  const province = current.province;
  const cities = regionsForProvince(province);
  const chosen = getSupplier(supplier);
  const vendorPrices = useVendorPrices(region, supplier);

  const pricing = chosen
    ? vendorPrices.length
      ? `${vendorPrices.length} synced ${chosen.name} ${vendorPrices.length === 1 ? 'price' : 'prices'} for ${current.name}; other items use reference prices.`
      : `No synced ${chosen.name} prices for ${current.name} yet, so lines use regional reference prices (${COSTBOOK_AS_OF}), not ${chosen.name} prices.`
    : `Regional reference prices (${COSTBOOK_AS_OF}), with synced supplier prices where on file.`;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3" data-testid="pricing-bar">
      <div role="group" aria-label="Trade" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CALC_TRADE_GROUPS.map((g) => {
          const on = g === trade;
          return (
            <button
              key={g}
              type="button"
              aria-pressed={on}
              onClick={() => onTrade(g)}
              className={`min-h-[48px] lg:min-h-0 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${on ? 'border-amber-500 bg-amber-500/10 text-amber-200' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'}`}
            >
              {CALC_TRADE_GROUP_LABEL[g]}
              <span className="ml-1.5 text-xs font-normal text-slate-500">{calculatorsForGroup(g).length}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="min-w-0">
          <Label htmlFor={`${id}-province`}>Province</Label>
          <Select
            id={`${id}-province`}
            value={province}
            onChange={(e) => onRegion(e.target.value)}
            options={PROVINCES.map((p) => ({ value: p.code, label: p.name }))}
          />
        </div>
        <div className="min-w-0">
          <Label htmlFor={`${id}-region`}>Price for</Label>
          <Select className="w-full min-w-0 max-w-full"
            id={`${id}-region`}
            value={current.code}
            onChange={(e) => onRegion(e.target.value)}
            disabled={cities.length < 2}
            options={cities.map((r) => ({ value: r.code, label: r.code === province ? `${r.name} (all)` : r.name }))}
          />
        </div>
        <div className="min-w-0">
          <Label htmlFor={`${id}-supplier`}>Buy from</Label>
          <Select
            id={`${id}-supplier`}
            value={supplier ?? ''}
            onChange={(e) => onSupplier((e.target.value || null) as SupplierId | null)}
            options={[{ value: '', label: 'Any supplier' }, ...suppliersForTrade(trade).map((s) => ({ value: s.id, label: s.name }))]}
          />
        </div>
      </div>

      <p className="text-xs text-slate-400" role="status">
        Sales tax in {PROVINCES.find((p) => p.code === province)?.name ?? province}: {headlineTax(province).label}. {pricing} Your saved prices always win.
      </p>
    </div>
  );
}

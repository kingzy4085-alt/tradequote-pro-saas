'use client';

import { useMemo, useState } from 'react';
import { Alert, Button, Label } from '@/components/ui';
import { CalcResultView, CalculatorFields, useCalculator } from '@/components/calc/calculator-form';
import { useVendorPrices } from '@/components/calc/use-vendor-prices';
import { CALC_TRADE_GROUP_LABEL, calculatorsForGroup, type CalcTradeGroup } from '@/lib/calc/registry';
import { COSTBOOK_AS_OF, getRegion, type CompanyPrice } from '@/lib/costbook';
import type { EstimateLine } from '@/lib/estimate-math';
import { money } from '@/components/marketing/ui';
import { TRADE_LABEL, addedNote, buildEstimateLines, isLabourOnlyLine, isPricePendingLine, priceSourceLabel } from '@/lib/estimate-helpers';
import { trimNumber } from '@/lib/calc/common';
import { getSupplier, type SupplierId } from '@/lib/suppliers';

/** A calculator's answer in a few words, for the AI draft to build on. */
export interface CalculatedResult {
  calculator: string;
  results: string[];
}

function CalculatorBody({
  calcId,
  region,
  supplier,
  prices,
  onAdd,
  onCalculated,
  addLabel,
  readOnly,
}: {
  calcId: string;
  region: string;
  supplier: SupplierId | null;
  prices: CompanyPrice[];
  onAdd: (lines: EstimateLine[], note: string) => void;
  onCalculated?: (result: CalculatedResult) => void;
  addLabel?: (count: number) => string;
  readOnly?: boolean;
}) {
  const { calc, input, setInput, result } = useCalculator(calcId);
  const vendorPrices = useVendorPrices(region, supplier);
  const supplierName = getSupplier(supplier)?.name;
  if (!calc || !result) return null;

  const built = buildEstimateLines(result.takeoff, region, prices, vendorPrices);
  const regionName = getRegion(region).name;
  const materialTotal = built.priced.reduce((sum, l) => sum + l.quantity * l.materialUnitCost, 0);
  const labourHoursTotal = built.priced.reduce((sum, l) => sum + l.quantity * l.labourHoursPerUnit, 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">{calc.summary}</p>
      <CalculatorFields calcId={calcId} input={input} onChange={setInput} />
      <CalcResultView result={result} showTakeoff={false} trade={calc.trade} />

      {built.priced.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Priced takeoff ({regionName})
            </p>
            <p className="text-xs text-slate-400 tabular-nums">
              Materials{built.unpriced > 0 ? ' (priced lines only)' : ''}: <span className="text-slate-200 font-semibold">{money(materialTotal)}</span>
              {built.unpriced > 0 ? <span className="text-amber-300"> · {built.unpriced} {built.unpriced === 1 ? 'line' : 'lines'} price pending</span> : ''}
              {labourHoursTotal > 0 ? ` · Labour: ${Math.round(labourHoursTotal * 100) / 100} h` : ''}
            </p>
          </div>

          <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800/80 bg-slate-950">
            {built.priced.map((l, i) => {
              const extMat = l.quantity * l.materialUnitCost;
              const extHrs = Math.round(l.quantity * l.labourHoursPerUnit * 100) / 100;
              return (
                <li key={`${l.code}-${i}`} className="grid grid-cols-[1fr_auto] gap-x-4 px-3 py-2 text-sm">
                  <span className="min-w-0 text-slate-200">{l.description}</span>
                  <span className="text-right font-semibold tabular-nums text-white">
                    {l.materialUnitCost > 0 ? money(extMat) : isLabourOnlyLine(l) ? 'Labour only' : isPricePendingLine(l) ? 'Price pending' : money(0)}
                  </span>
                  <span className="text-xs text-slate-500">
                    {trimNumber(l.quantity)} {l.unit}
                    {l.materialUnitCost > 0 ? ` @ ${money(l.materialUnitCost)}` : ''}
                    {isLabourOnlyLine(l)
                      ? ' · hours only, no material cost'
                      : isPricePendingLine(l)
                        ? ' · enter the material cost after adding'
                        : ` · ${l.priceSource === 'vendor' && supplierName ? `${supplierName} price` : priceSourceLabel(l.priceSource)}`}
                  </span>
                  <span className="text-right text-xs text-slate-500 tabular-nums">
                    {extHrs > 0 ? `${extHrs} h` : ''}
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="text-xs text-slate-500">
            Reference costs baseline {COSTBOOK_AS_OF} for {regionName}; saved company prices override reference rates when present. Estimate markup and tax apply when added.
          </p>
        </div>
      )}

      {built.lines.length === 0 && (
        <Alert tone="info">
          No takeoff lines yet, so there is nothing to add. Some calculators only price once you enter the code-book figure and pick a size, length or box for pricing above.
        </Alert>
      )}

      {!readOnly && (
        <Button
          disabled={built.lines.length === 0}
          onClick={() => {
            onAdd(built.lines, addedNote(built, regionName, calc.name));
            onCalculated?.({ calculator: calc.name, results: result.summary.map((s) => `${s.label}: ${s.value}`) });
          }}
        >
          {addLabel ? addLabel(built.lines.length) : `Add ${built.lines.length} ${built.lines.length === 1 ? 'line' : 'lines'} to the estimate`}
        </Button>
      )}
    </div>
  );
}

export default function CalculatorPanel({
  region,
  trade,
  supplier,
  prices,
  onNeedPrices,
  onAdd,
  onCalculated,
  addLabel,
  readOnly,
}: {
  region: string;
  /** Only this trade group's calculators are offered. The parent remounts the panel when it changes. */
  trade: CalcTradeGroup;
  supplier: SupplierId | null;
  prices: CompanyPrice[];
  onNeedPrices: () => void;
  onAdd: (lines: EstimateLine[], note: string) => void;
  onCalculated?: (result: CalculatedResult) => void;
  /** What the add button says, given the number of lines. */
  addLabel?: (count: number) => string;
  /** Work it out without adding: for people who can't write estimates. */
  readOnly?: boolean;
}) {
  const [calcId, setCalcId] = useState('');
  const list = useMemo(() => calculatorsForGroup(trade), [trade]);
  // General covers several building trades, so it keeps a heading per trade
  const groups = useMemo(() => {
    const by = new Map<string, typeof list>();
    for (const c of list) by.set(c.trade, [...(by.get(c.trade) ?? []), c]);
    return [...by.entries()];
  }, [list]);

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="calc-pick">{CALC_TRADE_GROUP_LABEL[trade]} calculator ({list.length})</Label>
        <select
          id="calc-pick"
          value={calcId}
          onChange={(e) => {
            setCalcId(e.target.value);
            if (e.target.value) onNeedPrices();
          }}
          data-testid="calc-pick"
          className="w-full min-h-[48px] lg:min-h-0 bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-amber-500 outline-none"
        >
          <option value="">Choose a calculator</option>
          {groups.length === 1
            ? list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            : groups.map(([t, calcs]) => (
                <optgroup key={t} label={TRADE_LABEL[t as keyof typeof TRADE_LABEL] ?? t}>
                  {calcs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
        </select>
      </div>
      {calcId ? (
        <CalculatorBody key={calcId} calcId={calcId} region={region} supplier={supplier} prices={prices} onAdd={onAdd} onCalculated={onCalculated} addLabel={addLabel} readOnly={readOnly} />
      ) : (
        <Alert tone="info">Pick a calculator to work out quantities, then add them as priced lines.</Alert>
      )}
    </div>
  );
}


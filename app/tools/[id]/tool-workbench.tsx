'use client';

// One calculator, live, with its takeoff priced for a region. The form and the answer come from the
// shared calculator components; pricing comes from the cost engine, so it matches a real estimate.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { CalcResultView, CalculatorFields, useCalculator } from '@/components/calc/calculator-form';
import { useInApp } from '@/components/calc/in-app';
import { useVendorPrices } from '@/components/calc/use-vendor-prices';
import { usePriceBook } from '@/components/estimates/use-price-book';
import { money } from '@/components/marketing/ui';
import { COSTBOOK_AS_OF, REGIONS, billingRate, getRegion, priceTakeoff, toEstimateLines, type LabourClass } from '@/lib/costbook';
import { REGION_STORAGE_KEY, resolveRegion } from '@/lib/estimate-helpers';
import { estimateTotals } from '@/lib/estimate-math';

const field = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white focus:outline-none focus:border-amber-500 min-h-[48px] lg:min-h-0';

export default function ToolWorkbench({ calcId }: { calcId: string }) {
  const { calc, input, setInput, result } = useCalculator(calcId);
  const app = useInApp();
  const [region, setRegion] = useState(() => resolveRegion(null, app?.province ?? 'ON'));
  const [rate, setRate] = useState<number | null>(null);

  // Inside the app it starts on the company's province, or the one picked on the calculators page
  const inApp = app !== null;
  useEffect(() => {
    if (inApp) return;
    try {
      const saved = window.localStorage.getItem(REGION_STORAGE_KEY);
      if (saved) setRegion(resolveRegion(saved, saved));
    } catch {
      // Private mode or blocked storage: keep current region
    }
  }, [inApp]);

  const pickRegion = (code: string) => {
    const resolved = resolveRegion(code, code);
    setRegion(resolved);
    setRate(null);
    if (inApp) return;
    try {
      window.localStorage.setItem(REGION_STORAGE_KEY, resolved);
    } catch {
      // Ignore storage write errors
    }
  };

  const { prices: companyPrices, load: loadPrices } = usePriceBook();
  useEffect(() => {
    if (app?.seesPrices) void loadPrices();
  }, [app?.seesPrices, loadPrices]);
  const vendorPrices = useVendorPrices(region);
  const priced = useMemo(() => (result ? priceTakeoff(result.takeoff, { region, companyPrices, vendorPrices }) : []), [result, region, companyPrices, vendorPrices]);
  const ownLines = priced.filter((l) => l.priceSource === 'company').length;
  const supplierLines = priced.filter((l) => l.priceSource === 'vendor').length;
  const province = getRegion(region).province;
  const labourClass: LabourClass = priced.find((l) => l.labourClass)?.labourClass ?? 'labourer';
  const suggested = billingRate(labourClass, province);
  const labourRate = rate ?? suggested;
  const totals = useMemo(() => estimateTotals(toEstimateLines(priced), labourRate, 0, 0), [priced, labourRate]);

  if (!calc || !result) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
        <p className="mb-3 text-sm font-semibold text-white">Your job</p>
        <CalculatorFields calcId={calcId} input={input} onChange={setInput} />
      </div>

      <div className="min-w-0 space-y-6">
        <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5" aria-live="polite">
          <p className="mb-3 text-sm font-semibold text-white">Answer</p>
          <CalcResultView result={result} showTakeoff={false} />
        </div>

        {result.takeoff.length > 0 && (
          <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <p className="text-sm font-semibold text-white">Priced takeoff</p>
              <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-[14rem_8rem]">
                <div>
                  <label htmlFor="tool-region" className="mb-1 block text-xs font-semibold text-slate-400">Region</label>
                  <select id="tool-region" value={region} onChange={(e) => pickRegion(e.target.value)} className={field}>
                    {REGIONS.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="tool-rate" className="mb-1 block text-xs font-semibold text-slate-400">Labour $/h</label>
                  <input id="tool-rate" type="number" min={0} max={500} step={5} value={rate ?? suggested} onChange={(e) => setRate(Number(e.target.value))} className={field} />
                </div>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              {ownLines > 0 && `Your own saved prices used on ${ownLines} of ${priced.length} lines. `}
              {supplierLines > 0 && `Recent supplier prices used on ${supplierLines} of ${priced.length} lines. `}
              Reference prices are dated baselines ({COSTBOOK_AS_OF}) for {getRegion(region).name}. Confirm them with your supplier.{!app && ' In Scope Iron Pro your own saved prices replace these.'}
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <th className="py-2 pr-3">Item</th>
                    <th className="py-2 px-2 text-right">Qty</th>
                    <th className="py-2 px-2 text-right">Material</th>
                    <th className="py-2 px-2 text-right">Labour</th>
                    <th className="py-2 pl-2 text-right">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {priced.map((line) => (
                    <tr key={line.code} className="border-b border-slate-800/60">
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-white">{line.description}</p>
                        <p className="text-xs text-slate-400">{line.code} · {line.labourHoursPerUnit} h/{line.unit}{line.priceSource === 'vendor' && ' · Supplier price'}{line.priceSource === 'company' && ' · Your price'}</p>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-200">{line.quantity} {line.unit}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-200">{money((line.quantity * line.materialUnitCost))}</td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-300">{money(line.quantity * line.labourHoursPerUnit * labourRate)}</td>
                      <td className="py-2.5 pl-2 text-right tabular-nums font-semibold text-white">{money((line.quantity * line.materialUnitCost) + line.quantity * line.labourHoursPerUnit * labourRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="mt-4 grid gap-2 border-t border-slate-800 pt-4 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-slate-400">Materials</dt><dd className="text-base font-semibold text-white tabular-nums">{money(totals.material)}</dd></div>
              <div><dt className="text-xs text-slate-400">Labour ({totals.labourHours.toFixed(1)} h @ ${labourRate}/h)</dt><dd className="text-base font-semibold text-white tabular-nums">{money(totals.labour)}</dd></div>
              <div><dt className="text-xs text-slate-400">Your cost, before markup and tax</dt><dd className="text-base font-bold text-amber-400 tabular-nums">{money(totals.subtotal)}</dd></div>
            </dl>
            {app?.canEstimate && (
              <p className="mt-4 text-sm text-slate-300">
                To quote this, open an <Link href="/estimates" className="font-semibold text-amber-400 hover:underline">estimate</Link> and press Calculators. The same takeoff is added as priced lines.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}



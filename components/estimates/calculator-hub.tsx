'use client';

// The calculators at the top of the Estimates page: pick the trade, the province and one of that trade's
// ten calculators. Its priced lines start a new estimate, which opens with them already added.
import { useEffect, useRef, useState } from 'react';
import { Alert, Panel } from '@/components/ui';
import CalculatorPanel from '@/components/estimates/calculator-panel';
import PricingBar from '@/components/estimates/pricing-bar';
import { usePriceBook } from '@/components/estimates/use-price-book';
import { isCalcTradeGroup, type CalcTradeGroup } from '@/lib/calc/registry';
import type { EstimateLine } from '@/lib/estimate-math';
import { REGION_STORAGE_KEY, SUPPLIER_STORAGE_KEY, TRADE_STORAGE_KEY, calcHandoffKey, defaultLabourClass, labourSuggestion, resolveJobRegion, salesTaxFor } from '@/lib/estimate-helpers';
import { getRegion } from '@/lib/costbook';
import { getSupplier, isSupplierId, type SupplierId } from '@/lib/suppliers';

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: the choice lasts for this visit only
  }
}

export default function CalculatorHub({ province, canWrite }: { province: string | null; canWrite: boolean }) {
  const [region, setRegion] = useState(() => resolveJobRegion(null, province));
  const [trade, setTrade] = useState<CalcTradeGroup>('electrical');
  const [supplier, setSupplier] = useState<SupplierId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastCalc = useRef('');
  const priceBook = usePriceBook();

  // The same trade, place and supplier as the last estimate
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(REGION_STORAGE_KEY);
      if (saved) setRegion(resolveJobRegion(saved, province));
      const savedTrade = window.localStorage.getItem(TRADE_STORAGE_KEY);
      if (isCalcTradeGroup(savedTrade)) setTrade(savedTrade);
      const savedSupplier = window.localStorage.getItem(SUPPLIER_STORAGE_KEY);
      if (isSupplierId(savedSupplier) && (!isCalcTradeGroup(savedTrade) || getSupplier(savedSupplier)!.trades.includes(savedTrade))) setSupplier(savedSupplier);
    } catch {
      // Blocked storage: the company's province stays
    }
  }, [province]);

  const pickRegion = (code: string) => {
    setRegion(code);
    remember(REGION_STORAGE_KEY, code);
  };
  const pickSupplier = (id: SupplierId | null) => {
    setSupplier(id);
    remember(SUPPLIER_STORAGE_KEY, id ?? '');
  };
  const pickTrade = (group: CalcTradeGroup) => {
    setTrade(group);
    remember(TRADE_STORAGE_KEY, group);
    if (supplier && !getSupplier(supplier)!.trades.includes(group)) pickSupplier(null);
  };

  // Coming back with the browser's Back button can restore the page as it was, still busy
  useEffect(() => {
    const back = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  async function startEstimate(lines: EstimateLine[], note: string) {
    setBusy(true);
    setError('');
    try {
      // Carry the job's tax and a suggested labour rate; markup stays the company's saved default.
      const jobProvince = getRegion(region).province;
      const res = await fetch('/api/modules/estimates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: lastCalc.current || 'New estimate',
          status: 'Draft',
          tax_percentage: salesTaxFor(jobProvince, trade).total,
          labour_rate: labourSuggestion(defaultLabourClass(trade), jobProvince, 'open').charge,
        }),
      });
      if (res.status === 401) {
        window.location.assign(`/login?next=${encodeURIComponent('/estimates')}`);
        return;
      }
      const json = await res.json().catch(() => ({}));
      const id = json?.data?.id;
      if (!res.ok || typeof id !== 'string') {
        setError(json?.error ?? 'Could not start the estimate. Try again.');
        setBusy(false);
        return;
      }
      // Persist the lines server-side now, so they survive reload/device change before any manual Save.
      // Session storage is only a fallback if that write fails.
      let persisted = false;
      try {
        const itemsRes = await fetch(`/api/estimates/${id}/items`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: lines }),
        });
        persisted = itemsRes.ok;
      } catch {
        persisted = false;
      }
      if (!persisted) {
        try {
          window.sessionStorage.setItem(calcHandoffKey(id), JSON.stringify({ lines, note }));
        } catch {
          setError('Estimate started, but its calculator lines could not be saved. Add them again inside the estimate.');
          setBusy(false);
          return;
        }
      }
      // Stays busy until the estimate opens, so a second press can't start another
      window.location.assign(`/estimates/${id}`);
    } catch {
      setError('No connection. Check your signal and try again.');
      setBusy(false);
    }
  }

  return (
    <Panel title="Calculators" className="mb-8">
      <div className="space-y-4" data-testid="calculator-hub">
        <p className="text-sm text-slate-300">Pick your trade and province, then a calculator. Its materials and labour come out priced for that province, ready to start an estimate.</p>
        <PricingBar region={region} onRegion={pickRegion} trade={trade} onTrade={pickTrade} supplier={supplier} onSupplier={pickSupplier} />
        {error && <Alert>{error}</Alert>}
        {busy && <Alert tone="info">Starting the estimate…</Alert>}
        <CalculatorPanel
          key={trade}
          region={region}
          trade={trade}
          supplier={supplier}
          prices={priceBook.prices}
          onNeedPrices={() => void priceBook.load()}
          onCalculated={(c) => {
            lastCalc.current = c.calculator;
          }}
          onAdd={(lines, note) => {
            if (!canWrite || busy) return;
            // The calculator's name arrives right after, as the estimate's title
            setTimeout(() => void startEstimate(lines, note), 0);
          }}
          addLabel={canWrite ? (n) => `Start an estimate with ${n} ${n === 1 ? 'line' : 'lines'}` : undefined}
          readOnly={!canWrite}
        />
      </div>
    </Panel>
  );
}

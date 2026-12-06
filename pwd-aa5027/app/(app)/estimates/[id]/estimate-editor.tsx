'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Input, Label, PageHeader, Panel, Select, Textarea } from '@/components/ui';
import { estimateTotals, type EstimateLine } from '@/lib/estimate-math';
import { formatMoney } from '@/lib/format';
import {
  TRADES,
  TRADE_CATALOG,
  calcAmpsFromPower,
  calcVoltageDropPct,
  toEstimateLineFromCatalog,
  type TradeCategory,
} from '@/lib/trade-catalog';

const BLANK: EstimateLine = { description: '', quantity: 1, unit: 'ea', material_unit_cost: 0, labour_hours_per_unit: 0 };
const HEADER_KEYS = ['title', 'status', 'client_name', 'client_address', 'labour_rate', 'markup_percentage', 'tax_percentage', 'scope', 'terms'] as const;
type Header = Record<(typeof HEADER_KEYS)[number], string>;

const toHeader = (e: Record<string, unknown>): Header =>
  Object.fromEntries(HEADER_KEYS.map((k) => [k, e[k] === null || e[k] === undefined ? '' : String(e[k])])) as Header;

const cell = 'px-3 py-2 rounded-lg';

export default function EstimateEditor({
  estimate,
  initialItems,
  statuses,
  canWrite,
}: {
  estimate: Record<string, unknown> & { id: string };
  initialItems: EstimateLine[];
  statuses: string[];
  canWrite: boolean;
}) {
  const [header, setHeader] = useState<Header>(() => toHeader(estimate));
  const [items, setItems] = useState<EstimateLine[]>(() => (initialItems.length ? initialItems : [{ ...BLANK }]));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Trade catalog & calculators state
  const [selectedTrade, setSelectedTrade] = useState<TradeCategory>('All');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [vdVoltage, setVdVoltage] = useState('600');
  const [vdAmps, setVdAmps] = useState('45');
  const [vdLengthM, setVdLengthM] = useState('65');
  const [vdOhmsPerKm, setVdOhmsPerKm] = useState('0.51');
  const [vdThreePhase, setVdThreePhase] = useState(true);
  const [pwrWatts, setPwrWatts] = useState('15000');
  const [pwrPf, setPwrPf] = useState('0.85');

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const t = estimateTotals(items, header.labour_rate, header.markup_percentage, header.tax_percentage);
  const editHeader = (k: keyof Header, v: string) => {
    setHeader((h) => ({ ...h, [k]: v }));
    setDirty(true);
  };
  const editItems = (next: EstimateLine[]) => {
    setItems(next);
    setDirty(true);
  };
  const setItem = (i: number, k: keyof EstimateLine, v: string) => editItems(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));

  const appendLine = (line: EstimateLine) => {
    const hasOnlyBlank = items.length === 1 && !items[0].description.trim() && Number(items[0].material_unit_cost) === 0 && Number(items[0].labour_hours_per_unit) === 0;
    editItems(hasOnlyBlank ? [line] : [...items, line]);
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return TRADE_CATALOG.filter((entry) => {
      const tradeOk = selectedTrade === 'All' || entry.trade === selectedTrade;
      const searchOk = !q || entry.description.toLowerCase().includes(q) || entry.trade.toLowerCase().includes(q) || entry.category.toLowerCase().includes(q);
      return tradeOk && searchOk;
    });
  }, [selectedTrade, catalogSearch]);

  const vdResult = calcVoltageDropPct({
    voltage: Number(vdVoltage) || 0,
    currentAmps: Number(vdAmps) || 0,
    oneWayLengthMeters: Number(vdLengthM) || 0,
    ohmsPerKm: Number(vdOhmsPerKm) || 0,
    threePhase: vdThreePhase,
  });

  const ampResult = calcAmpsFromPower({
    powerWatts: Number(pwrWatts) || 0,
    voltage: Number(vdVoltage) || 0,
    powerFactor: Number(pwrPf) || 0.85,
    threePhase: vdThreePhase,
  });

  async function save() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      // Rates first: the server computes the stored total from the saved rates
      const res = await fetch(`/api/modules/estimates/${estimate.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(header),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const details = json.details ? Object.values(json.details as Record<string, string>).join(' ') : '';
        throw new Error([json.error ?? 'Could not save', details].filter(Boolean).join(': '));
      }
      const lines = items.filter((it) => String(it.description).trim() || Number(it.material_unit_cost) || Number(it.labour_hours_per_unit));
      const res2 = await fetch(`/api/estimates/${estimate.id}/items`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: lines }),
      });
      const json2 = await res2.json().catch(() => ({}));
      if (!res2.ok) throw new Error(json2.error ?? 'Could not save the lines');
      setDirty(false);
      setNotice('Saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error — check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  const field = (k: keyof Header, label: string, type = 'text') => (
    <div>
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} type={type} min={type === 'number' ? 0 : undefined} step="any" value={header[k]} disabled={!canWrite} onChange={(e) => editHeader(k, e.target.value)} />
    </div>
  );

  return (
    <>
      <PageHeader
        title={header.title || 'Untitled estimate'}
        subtitle={header.client_name || undefined}
        back={{ href: '/estimates', label: 'Back to Estimates' }}
        actions={
          <>
            {dirty && <span className="text-sm text-amber-400">Unsaved changes</span>}
            <Link
              href={`/print/estimate/${estimate.id}`}
              onClick={(e) => {
                if (dirty && !window.confirm('You have unsaved changes. The proposal shows the last saved version. Open it anyway?')) e.preventDefault();
              }}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold border border-slate-700 px-4 py-2.5 rounded-lg"
            >
              Proposal
            </Link>
            {canWrite && (
              <Button onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            )}
          </>
        }
      />

      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}
        {notice && !dirty && <Alert tone="success">{notice}</Alert>}
        {!canWrite && <Alert tone="info">You can view this estimate but not change it.</Alert>}

        <Panel>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {field('title', 'Project')}
            {field('client_name', 'Client')}
            {field('client_address', 'Client / site address')}
            {field('labour_rate', 'Labour rate ($/hr)', 'number')}
            {field('markup_percentage', 'Markup %', 'number')}
            {field('tax_percentage', 'Tax %', 'number')}
            <div>
              <Label htmlFor="status">Status</Label>
              <Select id="status" options={statuses} value={header.status} disabled={!canWrite} onChange={(e) => editHeader('status', e.target.value)} />
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Trade Calculators</h2>
              <p className="text-xs text-slate-400">Voltage drop, full-load current, and quick line-item insertion.</p>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={vdThreePhase} onChange={(e) => setVdThreePhase(e.target.checked)} />
              3-Phase (unchecked = 1-Phase)
            </label>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-sm">
            <div>
              <Label htmlFor="vd-v">Voltage (V)</Label>
              <Input id="vd-v" type="number" step="any" value={vdVoltage} onChange={(e) => setVdVoltage(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="vd-i">Current (A)</Label>
              <Input id="vd-i" type="number" step="any" value={vdAmps} onChange={(e) => setVdAmps(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="vd-l">Run Length (m)</Label>
              <Input id="vd-l" type="number" step="any" value={vdLengthM} onChange={(e) => setVdLengthM(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="vd-r">Res (Ω/km)</Label>
              <Input id="vd-r" type="number" step="any" value={vdOhmsPerKm} onChange={(e) => setVdOhmsPerKm(e.target.value)} />
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between">
              <div>
                <div className="text-xs text-slate-400">Voltage Drop</div>
                <div className="text-base font-bold text-amber-400">{vdResult.voltsDrop.toFixed(2)} V ({vdResult.percentDrop.toFixed(2)}%)</div>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() =>
                    appendLine({
                      description: `Feeder run (${vdLengthM}m @ ${vdVoltage}V, ${vdThreePhase ? '3Ph' : '1Ph'}, VD ${vdResult.percentDrop.toFixed(2)}%)`,
                      quantity: Number(vdLengthM) || 1,
                      unit: 'm',
                      material_unit_cost: 0,
                      labour_hours_per_unit: 0.1,
                    })
                  }
                  className="mt-2 text-xs font-semibold text-amber-300 hover:text-amber-200 text-left"
                >
                  + Add run to estimate
                </button>
              )}
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3 text-sm mt-4 pt-4 border-t border-slate-800/80">
            <div>
              <Label htmlFor="pwr-w">Load Power (W)</Label>
              <Input id="pwr-w" type="number" step="any" value={pwrWatts} onChange={(e) => setPwrWatts(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="pwr-pf">Power Factor</Label>
              <Input id="pwr-pf" type="number" step="0.01" min="0.1" max="1" value={pwrPf} onChange={(e) => setPwrPf(e.target.value)} />
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-400">Calculated Current</div>
                <div className="text-base font-bold text-emerald-400">{ampResult.amps.toFixed(2)} A</div>
              </div>
              <button
                type="button"
                onClick={() => setVdAmps(String(ampResult.amps))}
                className="text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 px-2.5 py-1.5 rounded-lg"
              >
                Use in VD
              </button>
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Trade Materials & Assemblies</h2>
              <p className="text-xs text-slate-400">Filter by trade or search items to insert straight into your estimate.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {TRADES.map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => setSelectedTrade(tr)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    selectedTrade === tr ? 'bg-amber-500 text-slate-950 border-amber-400' : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {tr}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-4 max-w-md">
            <Input placeholder="Search conduit, cable, PEX, duct, assembly..." value={catalogSearch} onChange={(e) => setCatalogSearch(e.target.value)} />
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 uppercase tracking-wider">
                  <th className="p-2.5">Trade</th>
                  <th className="p-2.5">Type</th>
                  <th className="p-2.5">Item / Assembly</th>
                  <th className="p-2.5">Unit</th>
                  <th className="p-2.5 text-right">Mat $/unit</th>
                  <th className="p-2.5 text-right">Hrs/unit</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredCatalog.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-900/60">
                    <td className="p-2.5 text-slate-300">{row.trade}</td>
                    <td className="p-2.5 text-slate-400">{row.category}</td>
                    <td className="p-2.5 text-white font-medium">{row.description}</td>
                    <td className="p-2.5 text-slate-300">{row.unit}</td>
                    <td className="p-2.5 text-right text-slate-300">{formatMoney(row.material_unit_cost)}</td>
                    <td className="p-2.5 text-right text-slate-300">{row.labour_hours_per_unit.toFixed(2)}</td>
                    <td className="p-2.5 text-right">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => appendLine(toEstimateLineFromCatalog(row, 1))}
                          className="text-amber-400 hover:text-amber-300 font-semibold"
                        >
                          + Insert
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <section className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[860px]">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 text-xs uppercase tracking-wider">
                  <th className="p-3 w-[34%]">Description</th>
                  <th className="p-3">Qty</th>
                  <th className="p-3">Unit</th>
                  <th className="p-3">Material $/unit</th>
                  <th className="p-3">Labour hrs/unit</th>
                  <th className="p-3 text-right">Material</th>
                  <th className="p-3 text-right">Hours</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {items.map((it, i) => (
                  <tr key={i}>
                    <td className="p-2">
                      <Input aria-label={`Line ${i + 1} description`} className={cell} value={it.description} disabled={!canWrite} maxLength={500} placeholder="e.g. 3/4in EMT conduit" onChange={(e) => setItem(i, 'description', e.target.value)} />
                    </td>
                    <td className="p-2">
                      <Input aria-label={`Line ${i + 1} quantity`} className={cell} type="number" min={0} step="any" value={it.quantity} disabled={!canWrite} onChange={(e) => setItem(i, 'quantity', e.target.value)} />
                    </td>
                    <td className="p-2">
                      <Input aria-label={`Line ${i + 1} unit`} className={cell} value={it.unit} disabled={!canWrite} maxLength={20} onChange={(e) => setItem(i, 'unit', e.target.value)} />
                    </td>
                    <td className="p-2">
                      <Input aria-label={`Line ${i + 1} material cost per unit`} className={cell} type="number" min={0} step="any" value={it.material_unit_cost} disabled={!canWrite} onChange={(e) => setItem(i, 'material_unit_cost', e.target.value)} />
                    </td>
                    <td className="p-2">
                      <Input aria-label={`Line ${i + 1} labour hours per unit`} className={cell} type="number" min={0} step="any" value={it.labour_hours_per_unit} disabled={!canWrite} onChange={(e) => setItem(i, 'labour_hours_per_unit', e.target.value)} />
                    </td>
                    <td className="p-3 text-right text-slate-300">{formatMoney(t.lines[i].material)}</td>
                    <td className="p-3 text-right text-slate-300">{t.lines[i].hours.toFixed(2)}</td>
                    <td className="p-2 text-right">
                      {canWrite && (
                        <button type="button" onClick={() => editItems(items.filter((_, j) => j !== i))} className="text-slate-500 hover:text-red-400 px-2" aria-label={`Remove line ${i + 1}`}>
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canWrite && (
            <div className="p-3 border-t border-slate-800">
              <button type="button" onClick={() => editItems([...items, { ...BLANK }])} className="text-amber-400 hover:text-amber-300 font-semibold text-sm">
                + Add line
              </button>
            </div>
          )}
        </section>

        <div className="grid lg:grid-cols-2 gap-6">
          <Panel>
            <div className="space-y-4">
              <div>
                <Label htmlFor="scope">Scope of work</Label>
                <Textarea id="scope" rows={5} value={header.scope} disabled={!canWrite} onChange={(e) => editHeader('scope', e.target.value)} />
              </div>
              <div>
                <Label htmlFor="terms">Terms (blank uses your company terms)</Label>
                <Textarea id="terms" rows={4} value={header.terms} disabled={!canWrite} onChange={(e) => editHeader('terms', e.target.value)} />
              </div>
            </div>
          </Panel>
          <Panel>
            <dl className="space-y-2 text-sm">
              {[
                ['Material', formatMoney(t.material)],
                ['Labour hours', t.labourHours.toFixed(2)],
                ['Labour cost', formatMoney(t.labour)],
                ['Subtotal', formatMoney(t.subtotal)],
                [`Markup (${Number(header.markup_percentage) || 0}%)`, formatMoney(t.markup)],
                [`Tax (${Number(header.tax_percentage) || 0}%)`, formatMoney(t.tax)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between text-slate-300">
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
              <div className="flex justify-between text-white text-xl font-bold border-t border-slate-800 pt-3">
                <dt>Total</dt>
                <dd>{formatMoney(t.total)}</dd>
              </div>
            </dl>
            <p className="text-xs text-slate-500 mt-4">Markup is added to material and labour; tax is charged on the marked-up price.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
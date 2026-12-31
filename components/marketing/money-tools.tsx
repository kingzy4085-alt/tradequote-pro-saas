'use client';

// The three public money calculators. The sums are lib/money-tools.ts; nothing is worked out here.
import { useEffect, useState } from 'react';
import { ArrowRight, Printer } from 'lucide-react';
import { noteAttribution } from '@/lib/attribution';
import { changeOrderTotals } from '@/lib/billing-math';
import { BILLING_DEFAULTS, labourCost, salesTax } from '@/lib/costbook';
import type { LabourClass } from '@/lib/costbook/types';
import { HOLDBACK_RULES, holdbackBreakdown, hourlyBreakdown, markupBreakdown, markupForMargin, progressClaim } from '@/lib/money-tools';
import { planPriceLabel } from '@/lib/plan';
import { PROVINCES, provinceFromParams } from '@/lib/provinces';
import EmailBreakdown from './email-breakdown';
import { BTN_GHOST, BTN_PRIMARY, money } from './ui';
import { TrialCta } from './trial-cta';

const field = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white focus:outline-none focus:border-amber-500 min-h-[48px]';
const card = 'rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-6';
const oneDp = (x: number) => `${Math.round(x * 10) / 10}%`;

function Num({ id, label, value, set, hint, min = 0 }: { id: string; label: string; value: string; set: (v: string) => void; hint?: string; min?: number }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-300">{label}</label>
      <input id={id} type="number" inputMode="decimal" min={min} step="any" value={value} onChange={(e) => set(e.target.value)} className={field} />
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function Province({ id, value, set }: { id: string; value: string; set: (v: string) => void }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-300">Province or territory</label>
      <select id={id} value={value} onChange={(e) => set(e.target.value)} className={field}>
        {PROVINCES.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
      </select>
    </div>
  );
}

function Rows({ rows, total }: { rows: [string, string][]; total: [string, string] }) {
  return (
    <dl className="mt-5 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t border-slate-800 pt-4 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-300">{k}</dt>
          <dd className="text-right tabular-nums text-white">{v}</dd>
        </div>
      ))}
      <div aria-hidden className="col-span-2 mt-1 border-t border-slate-700" />
      <dt className="self-end font-semibold text-white">{total[0]}</dt>
      <dd className="text-right text-2xl font-extrabold tabular-nums text-amber-400 sm:text-3xl" data-testid="tool-total">{total[1]}</dd>
    </dl>
  );
}

function Trial({ children }: { children: string }) {
  return (
    <div className="mt-4">
      <TrialCta placement="money-tool" className={`${BTN_PRIMARY} w-full`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></TrialCta>
      <p className="mt-2 text-center text-sm text-slate-400">{children} 7 days free, no credit card, then {planPriceLabel()} CAD a month for the whole crew if you subscribe.</p>
    </div>
  );
}

const v = (s: string) => (Number.isFinite(Number(s)) ? Number(s) : 0);
const pos = (s: string, max = 1e9) => Math.min(Math.max(v(s), 0), max);
/** Tax on electrical, plumbing and HVAC work, which is the same as general trades everywhere but Manitoba. */
const taxFor = (province: string) => salesTax(province, { trade: 'electrical' }).total;
const rule = (province: string) => HOLDBACK_RULES.find((r) => r.province === province);

function useNote(tool: string, province?: string) {
  useEffect(() => {
    noteAttribution({ tool, ...(province ? { province } : {}) });
  }, [tool, province]);
}

/** Opens on the province the link names, which an outreach email knows. Read after mount: the page itself is static. */
function useLinkProvince(choose: (province: string) => void) {
  useEffect(() => {
    const province = provinceFromParams(new URLSearchParams(window.location.search));
    if (province) choose(province);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

function TaxChoice({ value, set }: { value: boolean; set: (v: boolean) => void }) {
  return (
    <label className="mt-2 flex min-h-[48px] items-center gap-3 text-sm text-slate-300">
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} className="h-5 !min-h-0 w-5 !min-w-0 shrink-0 accent-amber-500" />
      <span>Charge tax on the holdback now instead of when it is released</span>
    </label>
  );
}

export function HoldbackTool() {
  const [province, setProvince] = useState('SK');
  const [billed, setBilled] = useState('25000');
  const [holdbackPct, setHoldback] = useState('10');
  const [taxPct, setTax] = useState(String(taxFor('SK')));
  const [taxHoldbackNow, setTaxNow] = useState(false);
  const known = rule(province);
  const i = { billed: pos(billed), holdbackPct: pos(holdbackPct, 100), taxPct: pos(taxPct, 100), taxHoldbackNow };
  const r = holdbackBreakdown(i);
  function chooseProvince(p: string) {
    setProvince(p);
    setTax(String(taxFor(p)));
    const k = rule(p);
    if (k) setHoldback(String(k.pct));
  }
  useLinkProvince(chooseProvince);
  useNote('holdback', province);
  return (
    <div className={card} data-testid="holdback-tool">
      <div className="tq-pin -mx-4 -mt-4 mb-4 flex items-end justify-between gap-3 rounded-t-2xl border-b border-slate-700 bg-slate-900 px-4 py-3 sm:-mx-6 sm:-mt-6 sm:px-6">
        <span className="text-sm font-semibold text-slate-300">Due now</span>
        <span className="text-3xl font-extrabold leading-none tabular-nums text-amber-400">{money(r.dueNow)}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Province id="hb-prov" value={province} set={chooseProvince} />
        <Num id="hb-billed" label="Work on this bill, before tax ($)" value={billed} set={setBilled} />
        <Num id="hb-pct" label="Holdback (%)" value={holdbackPct} set={setHoldback} hint={known ? `${known.pct}% under the ${known.act.replace(/^The /, '')}, ${known.section}.` : 'Enter the percentage in your contract or your province’s lien Act.'} />
        <Num id="hb-tax" label="Sales tax (%)" value={taxPct} set={setTax} hint="Set from the province. Change it if your job is taxed differently." />
      </div>
      <TaxChoice value={taxHoldbackNow} set={setTaxNow} />
      <Rows
        rows={[
          ['Work on this bill', money(r.billed)],
          ['Holdback kept by the client', money(r.holdback)],
          ['Tax now', money(r.taxNow)],
          ['Owed when the holdback is released, with tax', money(r.dueLater)],
          ['Whole bill with tax', money(r.total)],
        ]}
        total={['Due now', money(r.dueNow)]}
      />
      {known && <p className="mt-4 text-sm text-slate-300"><span className="font-semibold text-white">Release in {known.name}:</span> {known.release}.</p>}
      <EmailBreakdown request={{ kind: 'holdback', ...i }} />
      <Trial>Every progress bill keeps its own holdback, so the money held back doesn’t get forgotten.</Trial>
    </div>
  );
}

const TRADES: { id: LabourClass; name: string }[] = [
  { id: 'electrician', name: 'Electrician' },
  { id: 'plumber', name: 'Plumber' },
  { id: 'hvac_mechanic', name: 'HVAC mechanic' },
  { id: 'carpenter', name: 'Carpenter' },
];

export function MarkupTool() {
  const [cost, setCost] = useState('5000');
  const [markupPct, setMarkup] = useState('20');
  const [marginPct, setMargin] = useState('20');
  const i = { cost: pos(cost), markupPct: pos(markupPct, 1000), marginPct: pos(marginPct, 95) };
  const r = markupBreakdown(i.cost, i.markupPct);
  const need = markupForMargin(i.marginPct);
  const at = markupBreakdown(i.cost, need);
  return (
    <div className={card} data-testid="markup-tool">
      <h2 className="text-xl font-bold text-white">Markup and margin</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Num id="mk-cost" label="Your cost on the job ($)" value={cost} set={setCost} />
        <Num id="mk-markup" label="Markup you add (%)" value={markupPct} set={setMarkup} />
        <Num id="mk-margin" label="Margin you want (%)" value={marginPct} set={setMargin} />
      </div>
      <Rows
        rows={[
          [`Price at ${i.markupPct}% markup`, money(r.price)],
          ['Profit at that price', money(r.profit)],
          ['Margin you actually keep', oneDp(r.marginPct)],
          [`Price for a ${i.marginPct}% margin`, money(at.price)],
          ['Short of that margin by', money(Math.max(at.price - r.price, 0))],
        ]}
        total={[`Markup for a ${i.marginPct}% margin`, oneDp(need)]}
      />
      <EmailBreakdown request={{ kind: 'markup', ...i }} />
    </div>
  );
}

export function HourlyTool() {
  const [trade, setTrade] = useState<LabourClass>('electrician');
  const [province, setProvince] = useState('SK');
  const start = labourCost('electrician', 'SK');
  const [wage, setWage] = useState(String(start.wage));
  const [burdenPct, setBurden] = useState(String(start.burdenPct));
  const [billablePct, setBillable] = useState(String(BILLING_DEFAULTS.utilizationPct));
  const [overheadPct, setOverhead] = useState(String(BILLING_DEFAULTS.overheadPct));
  const [profitPct, setProfit] = useState(String(BILLING_DEFAULTS.profitPct));
  const load = (t: LabourClass, p: string) => {
    const c = labourCost(t, p);
    setTrade(t);
    setProvince(p);
    setWage(String(c.wage));
    setBurden(String(c.burdenPct));
  };
  const i = { wage: pos(wage, 1000), burdenPct: pos(burdenPct, 300), billablePct: pos(billablePct, 100), overheadPct: pos(overheadPct, 500), profitPct: pos(profitPct, 500) };
  const r = hourlyBreakdown(i);
  useNote('hourly', province);
  return (
    <div className={card} data-testid="hourly-tool">
      <h2 className="text-xl font-bold text-white">Your true hourly rate</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hr-trade" className="mb-1 block text-sm font-semibold text-slate-300">Trade</label>
          <select id="hr-trade" value={trade} onChange={(e) => load(e.target.value as LabourClass, province)} className={field}>
            {TRADES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <Province id="hr-prov" value={province} set={(p) => load(trade, p)} />
        <Num id="hr-wage" label="Wage ($/h)" value={wage} set={setWage} hint={`Starts at the typical wage we have on file (${start.asOf}). Changing trade or province resets it.`} />
        <Num id="hr-burden" label="CPP, EI, WCB, vacation and holidays (%)" value={burdenPct} set={setBurden} />
        <Num id="hr-bill" label="Paid hours you can bill (%)" value={billablePct} set={setBillable} hint="Driving, shop time and callbacks are paid but not billed." />
        <Num id="hr-over" label="Overhead (%)" value={overheadPct} set={setOverhead} hint="Truck, tools, insurance, phone, office." />
        <Num id="hr-profit" label="Profit (%)" value={profitPct} set={setProfit} />
      </div>
      <Rows
        rows={[
          ['Wage', `${money(r.wage)}/h`],
          ['What that hour costs you', `${money(r.cost)}/h`],
          ['Spread over billable hours only', `${money(r.perBillable)}/h`],
          ['With overhead: your break-even', `${money(r.withOverhead)}/h`],
        ]}
        total={['Charge at least', `${money(r.rate)}/h`]}
      />
      <EmailBreakdown request={{ kind: 'hourly', ...i }} />
      <Trial>Set this rate once and every quote uses it.</Trial>
    </div>
  );
}

export function ProgressTool() {
  const [province, setProvince] = useState('SK');
  const [contract, setContract] = useState('80000');
  const [changeOrders, setChangeOrders] = useState('4500');
  const [percentComplete, setPercent] = useState('60');
  const [previouslyBilled, setPrevious] = useState('25000');
  const [holdbackPct, setHoldback] = useState('10');
  const [taxPct, setTax] = useState(String(taxFor('SK')));
  const [taxHoldbackNow, setTaxNow] = useState(false);
  const i = {
    contract: pos(contract),
    changeOrders: v(changeOrders),
    percentComplete: pos(percentComplete, 100),
    previouslyBilled: pos(previouslyBilled),
    holdbackPct: pos(holdbackPct, 100),
    taxPct: pos(taxPct, 100),
    taxHoldbackNow,
  };
  const r = progressClaim(i);
  useNote('progress', province);
  return (
    <div className={card} data-testid="progress-tool">
      <h2 className="text-xl font-bold text-white">Progress claim</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Num id="pg-contract" label="Contract, before tax ($)" value={contract} set={setContract} />
        <Num id="pg-co" label="Signed change orders, before tax ($)" value={changeOrders} set={setChangeOrders} min={-1e9} hint="Use a minus for a credit." />
        <Num id="pg-pct" label="Work complete to date (%)" value={percentComplete} set={setPercent} />
        <Num id="pg-prev" label="Already billed, before tax and holdback ($)" value={previouslyBilled} set={setPrevious} />
        <Province id="pg-prov" value={province} set={(p) => { setProvince(p); setTax(String(taxFor(p))); const k = rule(p); if (k) setHoldback(String(k.pct)); }} />
        <Num id="pg-hold" label="Holdback (%)" value={holdbackPct} set={setHoldback} hint={rule(province) ? undefined : 'Enter the percentage in your contract or your province’s lien Act.'} />
        <Num id="pg-tax" label="Sales tax (%)" value={taxPct} set={setTax} />
      </div>
      <TaxChoice value={taxHoldbackNow} set={setTaxNow} />
      {r.overbilled && <p role="alert" className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">You have already billed more than the work done so far, so there is nothing to claim yet.</p>}
      <Rows
        rows={[
          ['Contract with change orders', money(r.contractNow)],
          ['Earned to date', money(r.earned)],
          ['This claim', money(r.billed)],
          ['Less holdback', money(r.holdback)],
          ['Tax now', money(r.taxNow)],
          ['Left to bill on the contract', money(r.leftToBill)],
        ]}
        total={['Due on this claim', money(r.dueNow)]}
      />
      <EmailBreakdown request={{ kind: 'progress', ...i }} />
    </div>
  );
}

export function ChangeOrderTool() {
  const [job, setJob] = useState('');
  const [description, setDescription] = useState('');
  const [material, setMaterial] = useState('650');
  const [hours, setHours] = useState('6');
  const [rate, setRate] = useState('110');
  const [markup, setMarkup] = useState('15');
  const [tax, setTax] = useState(String(taxFor('SK')));
  const i = { material_cost: pos(material), labour_hours: pos(hours, 1e5), labour_rate: pos(rate, 1000), markup_pct: pos(markup, 1000), tax_pct: pos(tax, 100) };
  const r = changeOrderTotals(i);
  const line = 'border-t border-slate-500 pt-1';
  return (
    <div className={card} data-testid="change-order-tool">
      <h2 className="text-xl font-bold text-white">Change order</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="co-job" className="mb-1 block text-sm font-semibold text-slate-300">Job</label>
          <input id="co-job" value={job} maxLength={120} onChange={(e) => setJob(e.target.value)} placeholder="Job name or address" className={field} />
        </div>
        <div>
          <label htmlFor="co-desc" className="mb-1 block text-sm font-semibold text-slate-300">What changed</label>
          <input id="co-desc" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} placeholder="Add two 20 A circuits in the garage" className={field} />
        </div>
        <Num id="co-mat" label="Materials ($)" value={material} set={setMaterial} />
        <Num id="co-hrs" label="Labour (hours)" value={hours} set={setHours} />
        <Num id="co-rate" label="Labour rate ($/h)" value={rate} set={setRate} />
        <Num id="co-mk" label="Markup (%)" value={markup} set={setMarkup} />
        <Num id="co-tax" label="Sales tax (%)" value={tax} set={setTax} hint={`Starts at Saskatchewan’s ${taxFor('SK')}%.`} />
      </div>
      <div className="tq-print mt-5 rounded-xl bg-white p-5 text-slate-900">
        <p className="text-lg font-bold">Change order</p>
        <p className="mt-2 break-words text-sm"><b>Job:</b> {job || '____________________'}</p>
        <p className="mt-1 break-words text-sm"><b>Change:</b> {description || '____________________'}</p>
        <table className="mt-3 w-full text-sm">
          <tbody>
            <tr><td className="py-1">Price before tax</td><td className="text-right tabular-nums">{money(r.price)}</td></tr>
            <tr><td className="py-1">Tax {i.tax_pct}%</td><td className="text-right tabular-nums">{money(r.tax)}</td></tr>
            <tr className="border-t border-slate-400 font-bold"><td className="py-1">Total added to the contract</td><td className="text-right tabular-nums">{money(r.total)}</td></tr>
          </tbody>
        </table>
        <p className="mt-4 text-sm">I approve this change and its price. The work above is added to our contract.</p>
        <div className="mt-12 grid grid-cols-2 gap-x-6 gap-y-12 text-xs">
          <p className={line}>Client name and signature</p><p className={line}>Date</p>
          <p className={line}>Contractor name and signature</p><p className={line}>Date</p>
        </div>
      </div>
      <button type="button" onClick={() => window.print()} className={`${BTN_GHOST} mt-4 w-full`}><Printer className="h-4 w-4" aria-hidden /> Print it or save a PDF</button>
      <p className="mt-2 text-sm text-slate-400">The client copy leaves out your cost and markup. It is a starting template, not legal advice.</p>
      <EmailBreakdown request={{ kind: 'change-order', ...i }} />
      <Trial>Send change orders for signature from your phone, and bill them on the next claim.</Trial>
    </div>
  );
}

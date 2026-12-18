// Small product pictures for the landing page. They are drawn from the real engine (the same
// buildQuote the quote builder uses), so a figure here is a figure the product would show.
// Where a picture needs numbers the engine cannot know (progress to date), it says "sample".
import { CheckCircle2, Circle, FileSignature, Lock } from 'lucide-react';
import { cents, invoiceTotals } from '@/lib/billing-math';
import { buildQuote } from './quote-math';
import { money, money0 } from './ui';

const card = 'rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 shadow-xl shadow-black/30';
const tag = 'rounded-md bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300';

/** Unsigned proposals and change orders: a proposal with its signature and an approved change order. */
export function ProposalSigned() {
  const base = buildQuote({ templateId: 'ev-charger', region: 'SK', markupPct: 20 });
  const extra = buildQuote({ templateId: 'ev-charger', region: 'SK', markupPct: 20, size: 6 });
  return (
    <div className="relative rounded-2xl border border-slate-300 bg-slate-50 p-4 sm:p-5 text-slate-800 shadow-xl shadow-black/30">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-500">Sample proposal for Sample Client</p>
          <p className="text-base font-bold text-slate-900">EV charger install</p>
        </div>
        <p className="text-xl font-extrabold tabular-nums text-slate-900">{money0(base.totals.total)}</p>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-slate-300 pt-3">
        <div>
          <p className="font-[cursive] text-xl text-slate-700">Sample Client</p>
          <p className="text-[11px] text-slate-500">Signed on the client&apos;s phone</p>
        </div>
        <span className="tq-stamp inline-flex items-center gap-1 rounded-md border-2 border-emerald-600 px-2 py-1 text-xs font-extrabold text-emerald-700 -rotate-[8deg]">
          <FileSignature className="h-3.5 w-3.5" aria-hidden /> SIGNED
        </span>
      </div>
      <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
        <p className="font-semibold text-amber-900">Change order 1: second charger circuit</p>
        <p className="text-amber-800 tabular-nums">Adds {money0(extra.totals.total)}. Approved by the client, contract updated.</p>
      </div>
    </div>
  );
}

/** Cash tied up in holdbacks: a progress billing schedule where the holdback is shown, not lost. */
export function HoldbackLedger() {
  const q = buildQuote({ templateId: 'basement-finish', region: 'SK', markupPct: 18 });
  const contract = q.totals.beforeTax;
  const first = cents(contract * 0.4);
  // The last draw is whatever is left, so the draws always add up to the contract
  const draws = [
    { name: 'Draw 1, framing and rough-in, 40%', amount: first },
    { name: 'Draw 2, drywall and finish, 40%', amount: first },
    { name: 'Final draw, 20%', amount: cents(contract - 2 * first) },
  ].map((d) => {
    // The same sums as a real draw invoice: tax on the full draw, then the holdback comes off
    const bill = invoiceTotals([{ amount: d.amount }], q.taxPct, 10);
    return { ...d, holdback: bill.holdback, due: bill.total };
  });
  const sum = (key: 'amount' | 'holdback' | 'due') => cents(draws.reduce((s, d) => s + d[key], 0));
  const rows = [...draws, { name: 'Total', amount: sum('amount'), holdback: sum('holdback'), due: sum('due') }];
  return (
    <div className={card}>
      <p className="text-sm font-semibold text-white">Basement finish, progress billing</p>
      <p className="text-xs text-slate-400">Sample schedule on a {money(contract)} contract before tax, with 10% holdback. Set your own.</p>
      <table className="mt-3 block w-full text-sm sm:table">
        <thead className="block sm:table-header-group">
          <tr className="grid grid-cols-3 gap-x-3 text-xs text-slate-400 sm:table-row">
            <th scope="col" className="hidden pb-1 text-left font-semibold sm:table-cell">Draw</th>
            <th scope="col" className="pb-1 text-left font-semibold sm:text-right">Draw amount</th>
            <th scope="col" className="pb-1 text-right font-semibold">Holdback</th>
            <th scope="col" className="pb-1 text-right font-semibold">Due with tax</th>
          </tr>
        </thead>
        <tbody className="block sm:table-row-group">
          {rows.map((r, i) => (
            <tr key={r.name} className={`grid grid-cols-3 gap-x-3 border-t py-2 tabular-nums sm:table-row sm:py-0 ${i === rows.length - 1 ? 'border-slate-600 font-semibold' : 'border-slate-800'}`}>
              <th scope="row" className="col-span-3 text-left font-[inherit] text-slate-200 sm:py-2">{r.name}</th>
              <td className="text-left text-white sm:pl-3 sm:text-right">{money(r.amount)}</td>
              <td className="text-right text-amber-300 sm:pl-3">{money(r.holdback)}</td>
              <td className="text-right text-white sm:pl-3">{money(r.due)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-400">Holdback you are owed stays on the books until it is released, so it is never forgotten.</p>
    </div>
  );
}

/** A LOTO permit on a phone, part-way through: locked on and verified, waiting for lock-off. A sample, not a real permit. */
export function LotoSignoff() {
  const steps = [
    { label: 'Lock-on', who: 'D. Ruiz', when: '7:04 AM', done: true },
    { label: 'Zero energy verified', who: 'D. Ruiz', when: '7:11 AM', done: true },
    { label: 'Lock-off', who: 'Waiting for work complete', when: '', done: false },
  ];
  return (
    <div className="mx-auto w-full max-w-[19rem] rounded-[2.2rem] border-[6px] border-slate-700 bg-slate-950 p-2 shadow-2xl shadow-black/50" data-testid="loto-mockup">
      <div className="rounded-[1.7rem] bg-slate-900 px-4 pb-5 pt-6">
        <div className="flex items-center justify-between">
          <span className={tag}>Sample permit</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-red-500/50 bg-red-500/10 px-2 py-0.5 text-[11px] font-bold text-red-200">
            <Lock className="h-3 w-3" aria-hidden /> Locked out
          </span>
        </div>
        <p className="mt-3 text-base font-bold text-white">LOTO-0412 · Conveyor 7 drive</p>
        <p className="text-xs text-slate-300">Breaker 14, MCC-2 · Lock L-22 · Electrical, gravity</p>
        <ol className="mt-4 space-y-2">
          {steps.map((s) => (
            <li key={s.label} className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${s.done ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-slate-700 bg-slate-950'}`}>
              {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{s.label}</p>
                <p className="text-[11px] text-slate-300">{s.who}{s.when ? ` · ${s.when}` : ''}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-4 rounded-lg border border-dashed border-slate-600 bg-slate-950 px-3 py-3">
          <p className="font-[cursive] text-lg text-slate-200">D. Ruiz</p>
          <p className="text-[11px] text-slate-300">Signed on the phone, in order, with the time recorded</p>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useId, useState } from 'react';
import { monthlyLeak, type LeakInput } from '@/lib/money-tools';
import { PLAN_PRICE_MONTHLY_CAD, planPriceLabel, plusTax } from '@/lib/plan';
import { money0 } from './ui';

const FIELDS: { key: keyof LeakInput; label: string; unit: string; max: number; step: number }[] = [
  { key: 'jobsPerMonth', label: 'Jobs a month', unit: 'jobs', max: 500, step: 1 },
  { key: 'extrasPerJob', label: 'Extra work per job you never bill', unit: '$', max: 100_000, step: 25 },
  { key: 'billedPerMonth', label: 'What you bill in a month', unit: '$', max: 10_000_000, step: 1000 },
  { key: 'daysLate', label: 'Days clients pay late', unit: 'days', max: 365, step: 1 },
  { key: 'borrowPct', label: 'Interest on your line of credit', unit: '% a year', max: 60, step: 0.5 },
];

/** Unbilled extras and late payment against the plan price, in the visitor's own numbers. */
export default function LeakCalculator() {
  const id = useId();
  const [text, setText] = useState<Record<keyof LeakInput, string>>({ jobsPerMonth: '8', extrasPerJob: '100', billedPerMonth: '40000', daysLate: '20', borrowPct: '8' });
  const input = Object.fromEntries(FIELDS.map((f) => [f.key, Math.min(f.max, Math.max(0, Number(text[f.key]) || 0))])) as unknown as LeakInput;
  const leak = monthlyLeak(input, PLAN_PRICE_MONTHLY_CAD);
  const jobs = input.jobsPerMonth;
  return (
    <div className="grid overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 lg:grid-cols-2" data-testid="leak-calculator">
      <div className="space-y-4 p-5 sm:p-8">
        {FIELDS.map((f) => (
          <div key={f.key} className="grid items-center gap-1.5 sm:grid-cols-[1fr_10rem] sm:gap-4">
            <label htmlFor={`${id}-${f.key}`} className="text-sm font-semibold text-slate-200">
              {f.label} <span className="font-normal text-slate-400">({f.unit})</span>
            </label>
            <input
              id={`${id}-${f.key}`}
              type="number"
              inputMode="decimal"
              min={0}
              max={f.max}
              step={f.step}
              value={text[f.key]}
              onChange={(e) => setText({ ...text, [f.key]: e.target.value })}
              className="min-h-[48px] w-full rounded-lg border border-slate-600 bg-slate-950 px-3 text-right text-lg tabular-nums text-white focus:border-amber-500 focus:outline-none"
            />
          </div>
        ))}
        <p className="text-xs text-slate-400">The starting numbers are examples. Put in your own. Nothing is saved or sent.</p>
      </div>
      <div className="border-t border-slate-700 bg-slate-950/50 p-5 sm:p-8 lg:border-l lg:border-t-0" aria-live="polite">
        <p className="text-sm font-semibold text-slate-300">What slips away each month</p>
        <p className="mt-1 text-5xl font-extrabold tabular-nums text-amber-400" data-testid="leak-total">{money0(leak.total)}</p>
        <dl className="mt-5 space-y-2 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-slate-300">Extras nobody billed</dt><dd className="font-semibold tabular-nums text-white">{money0(leak.extras)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate-300">Interest while you wait to be paid</dt><dd className="font-semibold tabular-nums text-white">{money0(leak.waiting)}</dd></div>
          <div className="flex justify-between gap-4 border-t border-slate-700 pt-2"><dt className="text-slate-300">Scope Iron Pro</dt><dd className="font-semibold tabular-nums text-white">{planPriceLabel()}{plusTax()}</dd></div>
        </dl>
        <p className="mt-5 text-slate-100">
          {leak.extrasToCover === null
            ? 'Enter what an unbilled extra is usually worth to see how many it takes to cover the plan.'
            : leak.extrasToCover <= jobs
              ? `Bill ${leak.extrasToCover} of those ${jobs} extras and the month is paid for.`
              : `It takes ${leak.extrasToCover} extras like that to cover a month. At ${jobs} ${jobs === 1 ? 'job' : 'jobs'} a month, the plan may not pay for itself on extras alone.`}
        </p>
        <p className="mt-3 text-xs text-slate-400">This is arithmetic on your numbers, not a promise of savings.</p>
      </div>
    </div>
  );
}

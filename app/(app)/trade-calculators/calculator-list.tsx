'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useInApp } from '@/components/calc/in-app';
import { Input, Label, Select } from '@/components/ui';
import { CORE_TRADES, type CoreTrade } from '@/lib/core-trades';
import { PROVINCES } from '@/lib/provinces';
import type { CalculatorCard } from './cards';

const KINDS = [
  { id: 'job', name: 'Price a job' },
  { id: 'size', name: 'Sizes and takeoffs' },
] as const;

function Cards({ cards }: { cards: CalculatorCard[] }) {
  return (
    <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((c) => (
        <li key={c.id}>
          <Link href={`/trade-calculators/${c.id}`} className="flex h-full min-h-[48px] flex-col rounded-xl border border-slate-800 bg-slate-900 p-4 transition-colors hover:border-amber-500/60">
            <span className="font-semibold text-white">{c.name}</span>
            <span className="mt-1 text-sm text-slate-400">{c.note}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function CalculatorList({ cards }: { cards: CalculatorCard[] }) {
  const app = useInApp()!;
  const [trade, setTrade] = useState<CoreTrade | ''>('');
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = cards.filter((c) => words.every((w) => `${c.name} ${c.note} ${c.words}`.toLowerCase().includes(w)));
  const shown = found.filter((c) => !trade || !c.trade || c.trade === trade);
  // Everything is listed, with this person's own trade first
  const trades = [...CORE_TRADES].sort((a, b) => Number(b.id === app.trade) - Number(a.id === app.trade));
  const money = shown.filter((c) => c.kind === 'money');

  return (
    <div>
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <Label htmlFor="calc-province">Province or territory</Label>
          <Select id="calc-province" value={app.province} onChange={(e) => app.setProvince(e.target.value)} options={PROVINCES.map((p) => ({ value: p.code, label: p.name }))} />
        </div>
        <div>
          <Label htmlFor="calc-trade">Trade</Label>
          <Select id="calc-trade" value={trade} onChange={(e) => setTrade(e.target.value as CoreTrade | '')} options={[{ value: '', label: 'All four trades' }, ...CORE_TRADES.map((t) => ({ value: t.id, label: t.name }))]} />
        </div>
        <div>
          <Label htmlFor="calc-search">Search</Label>
          <Input id="calc-search" type="search" value={query} placeholder="e.g. voltage drop, furnace, drywall" onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      <p className="mt-3 text-sm text-slate-400" aria-live="polite">
        {`${shown.length} of ${cards.length} calculators.`} Prices, labour rates and tax start on the province you pick.
      </p>

      {shown.length === 0 && <p className="mt-8 text-slate-300">Nothing matches that search{trade ? ' in this trade' : ''}.</p>}

      <div className="mt-8 space-y-10">
        {trades.filter((t) => shown.some((c) => c.trade === t.id)).map((t) => (
          <section key={t.id} aria-labelledby={`calc-${t.id}`}>
            <h2 id={`calc-${t.id}`} className="text-2xl font-bold text-white">{t.name}</h2>
            {KINDS.map((k) => {
              const list = shown.filter((c) => c.trade === t.id && c.kind === k.id);
              return list.length > 0 && (
                <div key={k.id} className="mt-5">
                  <h3 className="text-sm font-semibold text-amber-400">{k.name}</h3>
                  <Cards cards={list} />
                </div>
              );
            })}
          </section>
        ))}
        {money.length > 0 && (
          <section aria-labelledby="calc-money">
            <h2 id="calc-money" className="text-2xl font-bold text-white">Money, for every trade</h2>
            <Cards cards={money} />
          </section>
        )}
      </div>
    </div>
  );
}

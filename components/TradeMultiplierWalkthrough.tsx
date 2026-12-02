'use client';

import React, { useState } from 'react';

const BASE_QTY = 2;
const BASE_MATERIAL_UNIT_COST = 100;
const BASE_LABOUR_HOURS_PER_UNIT = 1.5;

function formatMoney(value: number): string {
  return `$${value.toFixed(2)}`;
}

function formatHours(value: number): string {
  return Number(value.toFixed(3)).toString();
}

export function TradeMultiplierWalkthrough() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [multiplier, setMultiplier] = useState(1.25);

  const scaledMaterialUnit = Number((BASE_MATERIAL_UNIT_COST * multiplier).toFixed(2));
  const scaledLabourHoursUnit = Number((BASE_LABOUR_HOURS_PER_UNIT * multiplier).toFixed(3));
  const extendedMaterialTotal = Number((scaledMaterialUnit * BASE_QTY).toFixed(2));
  const extendedLabourHoursTotal = Number((scaledLabourHoursUnit * BASE_QTY).toFixed(3));

  const steps = [
    {
      step: 1,
      title: 'Takeoff Line Input',
      detail: `${BASE_QTY} × Panel feeder @ ${formatMoney(BASE_MATERIAL_UNIT_COST)} material/unit and ${formatHours(BASE_LABOUR_HOURS_PER_UNIT)} hrs/unit, tagged with trade: "electrical".`,
    },
    {
      step: 2,
      title: 'Base Pricing & Trade Lineage',
      detail: `priceTakeoff resolves trade: "electrical" and keeps quantity = ${BASE_QTY} untouched (assembly quantity expansion stays isolated in lib/assemblies.ts).`,
    },
    {
      step: 3,
      title: 'Trade Multiplier Lookup',
      detail: `getTradeMultiplier resolves ${multiplier.toFixed(2)}× for "electrical" while keeping overtime_multiplier isolated in lib/company.ts.`,
    },
    {
      step: 4,
      title: 'Unit Cost & Labor Hour Scaling',
      detail: `Material unit cost moves ${formatMoney(BASE_MATERIAL_UNIT_COST)} → ${formatMoney(scaledMaterialUnit)}, and labor hours per unit move ${formatHours(BASE_LABOUR_HOURS_PER_UNIT)} → ${formatHours(scaledLabourHoursUnit)} hrs.`,
    },
    {
      step: 5,
      title: 'Estimate Line Output',
      detail: `toEstimateLines outputs material_unit_cost: ${scaledMaterialUnit} and labour_hours_per_unit: ${scaledLabourHoursUnit} (${formatMoney(extendedMaterialTotal)} material and ${formatHours(extendedLabourHoursTotal)} hrs across ${BASE_QTY} units).`,
    },
  ];

  const current = steps[activeIndex];

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
            Scope Iron Pro • Costbook Engine
          </p>
          <h2 className="text-xl font-bold">How a {multiplier.toFixed(2)}× Trade Multiplier Works</h2>
        </div>
        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
          Step {current.step} of {steps.length}
        </span>
      </div>

      <div className="mb-5 rounded-lg border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-2 flex items-center justify-between text-xs font-semibold">
          <label htmlFor="trade-multiplier-slider" className="text-slate-200">
            Electrical Trade Multiplier
          </label>
          <span className="rounded bg-amber-400/15 px-2 py-0.5 font-mono text-amber-300">
            {multiplier.toFixed(2)}×
          </span>
        </div>
        <input
          id="trade-multiplier-slider"
          type="range"
          min={0.5}
          max={2.5}
          step={0.05}
          value={multiplier}
          onChange={(e) => setMultiplier(parseFloat(e.target.value))}
          className="h-2 w-full cursor-pointer accent-amber-400"
        />
        <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded bg-slate-950/80 p-2.5">
            <div className="text-slate-400">Material / Unit</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-white">
              {formatMoney(scaledMaterialUnit)}
            </div>
          </div>
          <div className="rounded bg-slate-950/80 p-2.5">
            <div className="text-slate-400">Labour Hrs / Unit</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-white">
              {formatHours(scaledLabourHoursUnit)} hrs
            </div>
          </div>
          <div className="rounded bg-slate-950/80 p-2.5">
            <div className="text-slate-400">Qty × {BASE_QTY} Material</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-amber-300">
              {formatMoney(extendedMaterialTotal)}
            </div>
          </div>
          <div className="rounded bg-slate-950/80 p-2.5">
            <div className="text-slate-400">Qty × {BASE_QTY} Hours</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-amber-300">
              {formatHours(extendedLabourHoursTotal)} hrs
            </div>
          </div>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {steps.map((item, idx) => (
          <button
            key={item.step}
            type="button"
            onClick={() => setActiveIndex(idx)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              idx === activeIndex
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {item.step}. {item.title}
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-4">
        <h3 className="text-base font-semibold text-white">{current.title}</h3>
        <p className="mt-1 text-sm text-slate-300">{current.detail}</p>
      </div>
    </section>
  );
}

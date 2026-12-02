'use client';

import React, { useState } from 'react';
import { TRADE_MULTIPLIERS } from '@/lib/costbook/trades';

interface TradePreset {
  id: string;
  label: string;
  itemName: string;
  quantity: number;
  materialUnitCost: number;
  labourHoursPerUnit: number;
  defaultMultiplier: number;
}

const TRADE_PRESETS: TradePreset[] = [
  {
    id: 'electrical',
    label: 'Electrical',
    itemName: 'Panel feeder',
    quantity: 2,
    materialUnitCost: 100,
    labourHoursPerUnit: 1.5,
    defaultMultiplier: TRADE_MULTIPLIERS?.electrical ?? 1.15,
  },
  {
    id: 'hvac',
    label: 'HVAC',
    itemName: 'VAV box assembly',
    quantity: 3,
    materialUnitCost: 240,
    labourHoursPerUnit: 2.0,
    defaultMultiplier: TRADE_MULTIPLIERS?.hvac ?? 1.10,
  },
  {
    id: 'plumbing',
    label: 'Plumbing',
    itemName: 'Copper riser manifold',
    quantity: 4,
    materialUnitCost: 85,
    labourHoursPerUnit: 1.25,
    defaultMultiplier: TRADE_MULTIPLIERS?.plumbing ?? 1.10,
  },
  {
    id: 'general',
    label: 'General / Industrial',
    itemName: 'Equipment pad & anchor set',
    quantity: 2,
    materialUnitCost: 160,
    labourHoursPerUnit: 1.75,
    defaultMultiplier: TRADE_MULTIPLIERS?.general ?? 1.0,
  },
];

function formatMoney(value: number): string {
  return `$${value.toFixed(2)}`;
}

function formatHours(value: number): string {
  return Number(value.toFixed(3)).toString();
}

export function TradeMultiplierWalkthrough() {
  const [selectedTradeId, setSelectedTradeId] = useState<string>(TRADE_PRESETS[0].id);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const preset = TRADE_PRESETS.find((t) => t.id === selectedTradeId) ?? TRADE_PRESETS[0];
  const [multipliersByTrade, setMultipliersByTrade] = useState<Record<string, number>>(() =>
    Object.fromEntries(TRADE_PRESETS.map((t) => [t.id, t.defaultMultiplier]))
  );

  const multiplier = multipliersByTrade[preset.id] ?? preset.defaultMultiplier;

  const handleTradeChange = (nextTradeId: string) => {
    setSelectedTradeId(nextTradeId);
    const nextPreset = TRADE_PRESETS.find((t) => t.id === nextTradeId);
    if (nextPreset && multipliersByTrade[nextTradeId] === undefined) {
      setMultipliersByTrade((prev) => ({
        ...prev,
        [nextTradeId]: nextPreset.defaultMultiplier,
      }));
    }
  };

  const handleMultiplierChange = (nextVal: number) => {
    setMultipliersByTrade((prev) => ({
      ...prev,
      [preset.id]: nextVal,
    }));
  };

  const scaledMaterialUnit = Number((preset.materialUnitCost * multiplier).toFixed(2));
  const scaledLabourHoursUnit = Number((preset.labourHoursPerUnit * multiplier).toFixed(3));
  const extendedMaterialTotal = Number((scaledMaterialUnit * preset.quantity).toFixed(2));
  const extendedLabourHoursTotal = Number((scaledLabourHoursUnit * preset.quantity).toFixed(3));

  const steps = [
    {
      step: 1,
      title: 'Takeoff Line Input',
      detail: `${preset.quantity} × ${preset.itemName} @ ${formatMoney(preset.materialUnitCost)} material/unit and ${formatHours(preset.labourHoursPerUnit)} hrs/unit, tagged with trade: "${preset.id}".`,
    },
    {
      step: 2,
      title: 'Base Pricing & Trade Lineage',
      detail: `priceTakeoff resolves trade: "${preset.id}" and keeps quantity = ${preset.quantity} untouched (assembly quantity expansion stays isolated in lib/assemblies.ts).`,
    },
    {
      step: 3,
      title: 'Trade Multiplier Lookup',
      detail: `getTradeMultiplier resolves ${multiplier.toFixed(2)}× for "${preset.id}" while keeping overtime_multiplier isolated in lib/company.ts.`,
    },
    {
      step: 4,
      title: 'Unit Cost & Labor Hour Scaling',
      detail: `Material unit cost moves ${formatMoney(preset.materialUnitCost)} → ${formatMoney(scaledMaterialUnit)}, and labor hours per unit move ${formatHours(preset.labourHoursPerUnit)} → ${formatHours(scaledLabourHoursUnit)} hrs.`,
    },
    {
      step: 5,
      title: 'Estimate Line Output',
      detail: `toEstimateLines outputs material_unit_cost: ${scaledMaterialUnit} and labour_hours_per_unit: ${scaledLabourHoursUnit} (${formatMoney(extendedMaterialTotal)} material and ${formatHours(extendedLabourHoursTotal)} hrs across ${preset.quantity} units).`,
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
          <h2 className="text-xl font-bold">
            How a {multiplier.toFixed(2)}× {preset.label} Multiplier Works
          </h2>
        </div>
        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
          Step {current.step} of {steps.length}
        </span>
      </div>

      <div className="mb-5 rounded-lg border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="trade-selector" className="text-xs font-semibold text-slate-200">
              Trade
            </label>
            <select
              id="trade-selector"
              value={preset.id}
              onChange={(e) => handleTradeChange(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
            >
              {TRADE_PRESETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} (Default {t.defaultMultiplier.toFixed(2)}×)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold">
            <label htmlFor="trade-multiplier-slider" className="text-slate-200">
              Active Multiplier
            </label>
            <span className="rounded bg-amber-400/15 px-2 py-0.5 font-mono text-amber-300">
              {multiplier.toFixed(2)}×
            </span>
          </div>
        </div>

        <input
          id="trade-multiplier-slider"
          type="range"
          min={0.5}
          max={2.5}
          step={0.05}
          value={multiplier}
          onChange={(e) => handleMultiplierChange(parseFloat(e.target.value))}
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
            <div className="text-slate-400">Qty × {preset.quantity} Material</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-amber-300">
              {formatMoney(extendedMaterialTotal)}
            </div>
          </div>
          <div className="rounded bg-slate-950/80 p-2.5">
            <div className="text-slate-400">Qty × {preset.quantity} Hours</div>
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

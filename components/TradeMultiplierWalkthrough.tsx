'use client';

import React, { useState } from 'react';
import {
  JOBSITE_CONDITIONS,
  TRADE_MULTIPLIERS,
  type JobsiteConditionId,
  type Trade,
} from '@/lib/costbook/trades';

interface TradePresetConfig {
  id: Trade;
  label: string;
  scopeExamples: string;
  realityNote: string;
  sampleItem: string;
  quantity: number;
  materialUnitCost: number;
  labourHoursPerUnit: number;
  labourRatePerHour: number;
  targetMarkupPct: number;
  defaultMultiplier: number;
}

const TRADE_PRESETS: TradePresetConfig[] = [
  {
    id: 'electrical',
    label: 'Electrical',
    scopeExamples: 'Panel feeders, gear, conduit/cable runs, and terminations',
    realityNote: 'Copper/gear pricing swings fast and occupied/shutdown tie-ins slow productivity.',
    sampleItem: 'Panel feeder & termination kit',
    quantity: 2,
    materialUnitCost: 100,
    labourHoursPerUnit: 1.5,
    labourRatePerHour: 85,
    targetMarkupPct: 28,
    defaultMultiplier: TRADE_MULTIPLIERS.electrical,
  },
  {
    id: 'hvac',
    label: 'HVAC / Mechanical',
    scopeExamples: 'Rooftops, VAV/ductwork, hydronics, and rigging',
    realityNote: 'Equipment lead times and overhead access drive hours.',
    sampleItem: 'VAV box & duct connection assembly',
    quantity: 3,
    materialUnitCost: 240,
    labourHoursPerUnit: 2.0,
    labourRatePerHour: 82,
    targetMarkupPct: 26,
    defaultMultiplier: TRADE_MULTIPLIERS.hvac,
  },
  {
    id: 'plumbing',
    label: 'Plumbing / Pipefitting',
    scopeExamples: 'Risers, manifolds, process/valved piping, and hangers',
    realityNote: 'Pre-fab vs. field-cut changes labor hours dramatically.',
    sampleItem: 'Riser manifold & hanger assembly',
    quantity: 4,
    materialUnitCost: 85,
    labourHoursPerUnit: 1.25,
    labourRatePerHour: 80,
    targetMarkupPct: 27,
    defaultMultiplier: TRADE_MULTIPLIERS.plumbing,
  },
  {
    id: 'instrumentation',
    label: 'Instrumentation / Controls',
    scopeExamples: 'Loop checks, calibration, trays, and tie-ins',
    realityNote: 'Tight commissioning or shutdown windows demand high precision.',
    sampleItem: 'Control loop & tray tie-in package',
    quantity: 2,
    materialUnitCost: 190,
    labourHoursPerUnit: 2.25,
    labourRatePerHour: 95,
    targetMarkupPct: 32,
    defaultMultiplier: TRADE_MULTIPLIERS.instrumentation,
  },
  {
    id: 'general',
    label: 'Structural / General / Civil',
    scopeExamples: 'Pads, anchors, framing, and site prep',
    realityNote: 'Ties multi-trade scopes together across ground and structural work.',
    sampleItem: 'Equipment pad, anchor & prep scope',
    quantity: 2,
    materialUnitCost: 160,
    labourHoursPerUnit: 1.75,
    labourRatePerHour: 75,
    targetMarkupPct: 24,
    defaultMultiplier: TRADE_MULTIPLIERS.general,
  },
];

const CORE_PRINCIPLES = [
  {
    badge: 'Proof Over Promises',
    title: 'Interactive Pricing + Margin-Drift Simulator',
    body: 'Contractors are skeptical of software claims—having an interactive pricing + margin-drift simulator right on the page lets them plug in realistic numbers and see how unbilled extras or jobsite friction erode profit.',
  },
  {
    badge: 'Field Speed Wins Adoption',
    title: 'Fast Daily Logs, LOTO & Timecards',
    body: 'Foremen and crews don’t want 12-click forms; keeping daily logs, LOTO status, and timecards fast and clear ensures your office data actually reflects reality.',
  },
  {
    badge: 'Clean Onboarding',
    title: 'Zero Test Clutter in Live Accounts',
    body: 'Starting real accounts fresh with zero test records—while keeping demo walkthroughs self-contained—makes new customers feel like they’re stepping into a finished, commercial-grade product from minute one.',
  },
];

const PAIN_POINTS = [
  {
    pain: 'Margin Fade on Change Orders & Scope Creep',
    shortcoming: 'Verbal/text extras get forgotten or under-billed; estimating and billing live in separate tools.',
    win: 'Fast takeoff-to-estimate-to-change-order flow with clear line lineage so extra hours and materials are captured before work is done.',
  },
  {
    pain: 'Labor & Overtime Surprises',
    shortcoming: 'Estimators guess hours; payroll/timecards don’t tie back to quoted labor units.',
    win: 'Connects estimate labor hours, timecards, and overtime rules so you can spot budget burn mid-job—not after invoicing.',
  },
  {
    pain: 'Slow Cash Flow & Progress Billing',
    shortcoming: 'Waiting until job completion to invoice starves working capital.',
    win: 'Clean progress billing, WIP/job costing, and clear invoices/receivables so contractors bill milestones accurately and on time.',
  },
  {
    pain: 'Safety, LOTO & Field Compliance Friction',
    shortcoming: 'Paper binders or disconnected apps slow down crews and create audit risk.',
    win: 'Built-in LOTO/safety logs and daily logs right alongside crew schedules and timecards in one workspace.',
  },
  {
    pain: 'Fragmented Multi-Tool Bloat',
    shortcoming: 'Paying for 4–5 separate apps (quoting, time tracking, safety, sheets, invoicing) with manual CSV/copy-paste errors.',
    win: 'One unified operating system for multi-trade estimating, proposals, field logs, safety, and job costing.',
  },
];

function formatMoney(value: number): string {
  return `$${value.toFixed(2)}`;
}

function formatHours(value: number): string {
  return Number(value.toFixed(3)).toString();
}

export function TradeMultiplierWalkthrough() {
  const [selectedTradeId, setSelectedTradeId] = useState<Trade>('electrical');
  const [conditionId, setConditionId] = useState<JobsiteConditionId>('standard_commercial');
  const [scaleMaterial, setScaleMaterial] = useState<boolean>(true);
  const [scaleLabour, setScaleLabour] = useState<boolean>(true);
  const [unbilledDriftPct, setUnbilledDriftPct] = useState<number>(15);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [customMultipliers, setCustomMultipliers] = useState<Record<Trade, number>>(() => ({
    ...TRADE_MULTIPLIERS,
  }));

  const preset = TRADE_PRESETS.find((t) => t.id === selectedTradeId) ?? TRADE_PRESETS[0];
  const condition = JOBSITE_CONDITIONS[conditionId] ?? JOBSITE_CONDITIONS.standard_commercial;

  const baseTradeMultiplier = customMultipliers[preset.id] ?? preset.defaultMultiplier;
  const effectiveMaterialFactor = scaleMaterial
    ? Number((baseTradeMultiplier * condition.materialFactor).toFixed(3))
    : 1.0;
  const effectiveLabourFactor = scaleLabour
    ? Number((baseTradeMultiplier * condition.labourFactor).toFixed(3))
    : 1.0;

  const scaledMaterialUnit = Number((preset.materialUnitCost * effectiveMaterialFactor).toFixed(2));
  const scaledLabourHoursUnit = Number((preset.labourHoursPerUnit * effectiveLabourFactor).toFixed(3));
  const extendedMaterialTotal = Number((scaledMaterialUnit * preset.quantity).toFixed(2));
  const extendedLabourHoursTotal = Number((scaledLabourHoursUnit * preset.quantity).toFixed(3));
  const baseLabourCost = Number((extendedLabourHoursTotal * preset.labourRatePerHour).toFixed(2));
  const totalDirectCost = Number((extendedMaterialTotal + baseLabourCost).toFixed(2));
  const quotedPrice = Number((totalDirectCost * (1 + preset.targetMarkupPct / 100)).toFixed(2));

  const driftedDirectCost = Number((totalDirectCost * (1 + unbilledDriftPct / 100)).toFixed(2));
  const protectedGrossProfit = Number((quotedPrice - totalDirectCost).toFixed(2));
  const unbilledGrossProfit = Number((quotedPrice - driftedDirectCost).toFixed(2));
  const marginSaved = Number((protectedGrossProfit - unbilledGrossProfit).toFixed(2));

  const steps = [
    {
      step: 1,
      title: 'Takeoff Line Input',
      detail: `${preset.quantity} × ${preset.sampleItem} @ ${formatMoney(preset.materialUnitCost)} material/unit and ${formatHours(preset.labourHoursPerUnit)} hrs/unit, tagged with trade: "${preset.id}".`,
    },
    {
      step: 2,
      title: 'Base Pricing & Quantity Isolation',
      detail: `priceTakeoff resolves trade: "${preset.id}" and keeps quantity = ${preset.quantity} untouched (assembly quantity expansion stays decoupled in lib/assemblies.ts).`,
    },
    {
      step: 3,
      title: 'Trade + Jobsite Condition Lookup',
      detail: `Applies ${baseTradeMultiplier.toFixed(2)}× (${preset.label}) with "${condition.label}" (${
        scaleMaterial ? `${effectiveMaterialFactor.toFixed(2)}× material` : 'material scaling OFF'
      }, ${
        scaleLabour ? `${effectiveLabourFactor.toFixed(2)}× labour` : 'labour scaling OFF'
      }) while overtime_multiplier stays separate in lib/company.ts.`,
    },
    {
      step: 4,
      title: 'Unit Cost & Labor Hour Scaling',
      detail: `Material unit cost moves ${formatMoney(preset.materialUnitCost)} → ${formatMoney(scaledMaterialUnit)}, and labor hours per unit move ${formatHours(preset.labourHoursPerUnit)} → ${formatHours(scaledLabourHoursUnit)} hrs.`,
    },
    {
      step: 5,
      title: 'Estimate Line & Margin Protection',
      detail: `toEstimateLines outputs material_unit_cost: ${scaledMaterialUnit} and labour_hours_per_unit: ${scaledLabourHoursUnit} (${formatMoney(extendedMaterialTotal)} material and ${formatHours(extendedLabourHoursTotal)} hrs across ${preset.quantity} units), protecting ${formatMoney(Math.max(0, marginSaved))} in profit against ${unbilledDriftPct}% unbilled drift.`,
    },
  ];

  const current = steps[activeIndex];

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-lg">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Scope Iron Pro • Costbook, Jobsite &amp; Margin Engine
            </p>
            <h2 className="text-xl font-bold">
              {preset.label} Pricing Walkthrough ({condition.label})
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Scope: {preset.scopeExamples} — {preset.realityNote}
            </p>
          </div>
          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
            Step {current.step} of {steps.length}
          </span>
        </div>

        <div className="mb-5 rounded-lg border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 grid gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="trade-preset-select" className="mb-1 block text-xs font-semibold text-slate-200">
                Trade Preset
              </label>
              <select
                id="trade-preset-select"
                value={preset.id}
                onChange={(e) => setSelectedTradeId(e.target.value as Trade)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
              >
                {TRADE_PRESETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} (Default {t.defaultMultiplier.toFixed(2)}×)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="jobsite-condition-select" className="mb-1 block text-xs font-semibold text-slate-200">
                Jobsite Condition Preset
              </label>
              <select
                id="jobsite-condition-select"
                value={conditionId}
                onChange={(e) => setConditionId(e.target.value as JobsiteConditionId)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
              >
                {Object.values(JOBSITE_CONDITIONS).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="mb-3 text-xs text-slate-400">{condition.summary}</p>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={scaleMaterial}
                  onChange={(e) => setScaleMaterial(e.target.checked)}
                  className="h-4 w-4 rounded accent-amber-400"
                />
                <span>Scale Material Unit Cost</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={scaleLabour}
                  onChange={(e) => setScaleLabour(e.target.checked)}
                  className="h-4 w-4 rounded accent-amber-400"
                />
                <span>Scale Labour Hours / Unit</span>
              </label>
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold">
              <label htmlFor="trade-multiplier-slider" className="text-slate-200">
                Trade Multiplier
              </label>
              <span className="rounded bg-amber-400/15 px-2 py-0.5 font-mono text-amber-300">
                {baseTradeMultiplier.toFixed(2)}×
              </span>
            </div>
          </div>

          <input
            id="trade-multiplier-slider"
            type="range"
            min={0.5}
            max={2.5}
            step={0.05}
            value={baseTradeMultiplier}
            onChange={(e) => {
              const nextVal = parseFloat(e.target.value);
              setCustomMultipliers((prev) => ({
                ...prev,
                [preset.id]: nextVal,
              }));
            }}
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

          <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/90 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label htmlFor="margin-drift-slider" className="font-semibold text-slate-200">
                Margin-Drift Simulator (Unbilled Extras / Jobsite Friction):{' '}
                <span className="font-mono text-amber-300">+{unbilledDriftPct}%</span>
              </label>
              <span className="font-mono text-emerald-400">
                Margin Protected: +{formatMoney(Math.max(0, marginSaved))}
              </span>
            </div>
            <input
              id="margin-drift-slider"
              type="range"
              min={0}
              max={40}
              step={5}
              value={unbilledDriftPct}
              onChange={(e) => setUnbilledDriftPct(parseInt(e.target.value, 10))}
              className="mt-2 h-2 w-full cursor-pointer accent-amber-400"
            />
            <div className="mt-2.5 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded bg-slate-900/90 p-2">
                <span className="text-slate-400">Quoted Line Total: </span>
                <span className="font-mono font-semibold text-white">{formatMoney(quotedPrice)}</span>
              </div>
              <div className="rounded bg-slate-900/90 p-2">
                <span className="text-slate-400">Protected Profit: </span>
                <span className="font-mono font-semibold text-emerald-400">{formatMoney(protectedGrossProfit)}</span>
              </div>
              <div className="rounded bg-slate-900/90 p-2">
                <span className="text-slate-400">Unbilled Drift Profit: </span>
                <span
                  className={`font-mono font-semibold ${
                    unbilledGrossProfit < 0 ? 'text-rose-400' : 'text-amber-300'
                  }`}
                >
                  {formatMoney(unbilledGrossProfit)}
                </span>
              </div>
            </div>
          </div>

          <p className="mt-3 text-[11px] text-slate-400">
            Decoupled by design: <span className="font-mono text-slate-200">quantity</span> stays driven by assembly expansion, and <span className="font-mono text-slate-200">overtime_multiplier</span> stays separate in company shift/overtime rules.
          </p>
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

      <section className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-lg">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
          Why Contractors Switch to Scope Iron Pro
        </p>
        <h2 className="mt-1 text-xl font-bold">Proof Over Promises, Field Speed &amp; Clean Onboarding</h2>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {CORE_PRINCIPLES.map((item) => (
            <div
              key={item.badge}
              className="rounded-lg border border-slate-800 bg-slate-900/70 p-4"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                {item.badge}
              </div>
              <h3 className="mt-1 text-sm font-bold text-white">{item.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{item.body}</p>
            </div>
          ))}
        </div>

        <h3 className="mt-7 text-lg font-bold text-white">Contractor Pain Points vs. Scope Iron Pro</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Contractor Pain Point</th>
                <th className="py-2.5 pr-4 font-semibold">Why Other Tools Fall Short</th>
                <th className="py-2.5 font-semibold">How Scope Iron Pro Wins</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {PAIN_POINTS.map((row) => (
                <tr key={row.pain} className="align-top">
                  <td className="py-3 pr-4 font-semibold text-white">{row.pain}</td>
                  <td className="py-3 pr-4 text-slate-400">{row.shortcoming}</td>
                  <td className="py-3 text-slate-200">{row.win}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

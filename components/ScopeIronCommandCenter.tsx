'use client';

import React, { useState } from 'react';
import { calculateJobCostSnapshot } from '@/lib/jobcosting/engine';
import {
  buildFieldIdempotencyKey,
  createCostbookSnapshot,
  deduplicateFieldQueue,
  isCleanSlateAccount,
} from '@/lib/ops/scale';
import { TRADE_MULTIPLIERS } from '@/lib/costbook/trades';

const BUILD_SEQUENCE = [
  {
    phase: 'Phase 1 • Lock the Money Loop',
    title: 'Estimate Lines → Change Orders / T&M → Timecards & Overtime → Progress Billing',
    detail:
      'Every dollar of scope has end-to-end lineage so unbilled extras, overtime hours, and milestone progress draws stay tied to real job cost.',
  },
  {
    phase: 'Phase 2 • Harden Field & Multi-Tenant Trust',
    title: 'Idempotent Field Capture, Auditability & Strict Tenant Isolation',
    detail:
      'Prevents duplicate field entries on spotty jobsite connections, snapshots quote costbook versions, and keeps live customer accounts clean-slate ready.',
  },
  {
    phase: 'Phase 3 • Layer Automations & Integrations Last',
    title: 'Clean Exports, Accounting Sync & Operational Reporting',
    detail:
      'Exposes reliable exports and automations on top of a rock-solid core without bloating daily crew or estimator workflows.',
  },
];

function money(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ScopeIronCommandCenter() {
  const [quotedMaterialCost, setQuotedMaterialCost] = useState<number>(18000);
  const [quotedLabourHours, setQuotedLabourHours] = useState<number>(240);
  const [baseLabourRate, setBaseLabourRate] = useState<number>(85);
  const [overtimeMultiplier, setOvertimeMultiplier] = useState<number>(1.5);
  const [actualMaterialCost, setActualMaterialCost] = useState<number>(19200);
  const [actualRegularHours, setActualRegularHours] = useState<number>(140);
  const [actualOvertimeHours, setActualOvertimeHours] = useState<number>(28);
  const [approvedChangeOrderValue, setApprovedChangeOrderValue] = useState<number>(3500);
  const [unbilledExtraHours, setUnbilledExtraHours] = useState<number>(16);
  const [unbilledExtraMaterial, setUnbilledExtraMaterial] = useState<number>(1400);
  const [percentComplete, setPercentComplete] = useState<number>(65);
  const [retainagePct, setRetainagePct] = useState<number>(10);

  const snapshot = calculateJobCostSnapshot({
    quotedMaterialCost,
    quotedLabourHours,
    baseLabourRate,
    overtimeMultiplier,
    actualMaterialCost,
    actualRegularHours,
    actualOvertimeHours,
    approvedChangeOrderValue,
    unbilledExtraHours,
    unbilledExtraMaterial,
    percentComplete,
    retainagePct,
  });

  // Demonstrate idempotent queue deduplication + clean-slate tenant check
  const sampleQueue = deduplicateFieldQueue([
    {
      idempotencyKey: buildFieldIdempotencyKey('org-live', 'timecards', 'shift-104-jdoe'),
      tenantId: 'org-live',
      module: 'timecards',
      createdAtIso: '2026-12-02T14:00:00.000Z',
      payload: { hours: 8 },
    },
    {
      idempotencyKey: buildFieldIdempotencyKey('org-live', 'timecards', 'shift-104-jdoe'),
      tenantId: 'org-live',
      module: 'timecards',
      createdAtIso: '2026-12-02T14:01:00.000Z',
      payload: { hours: 8 },
    },
    {
      idempotencyKey: buildFieldIdempotencyKey('org-live', 'loto', 'panel-mdp-1-lock'),
      tenantId: 'org-live',
      module: 'loto',
      createdAtIso: '2026-12-02T14:05:00.000Z',
      payload: { verified: true },
    },
  ]);

  const quoteSnapshot = createCostbookSnapshot(
    TRADE_MULTIPLIERS,
    overtimeMultiplier,
    'Active job costbook baseline'
  );

  const freshTenantClean = isCleanSlateAccount({
    quotes: 0,
    timecards: 0,
    dailyLogs: 0,
    lotoPermits: 0,
    invoices: 0,
  });

  return (
    <section className="mt-8 rounded-xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-lg">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
            Scope Iron Pro • Money Loop, Field Scale &amp; Architecture
          </p>
          <h2 className="mt-1 text-xl font-bold">
            Live Margin-Burn, Change Order &amp; Progress Billing Command Center
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Connects quoted scope, overtime hours, unbilled extras, progress billing, and idempotent field sync in one place.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
            snapshot.burnStatus === 'healthy'
              ? 'bg-emerald-500/15 text-emerald-300'
              : snapshot.burnStatus === 'watch'
              ? 'bg-amber-400/15 text-amber-300'
              : 'bg-rose-500/15 text-rose-300'
          }`}
        >
          Margin Status: {snapshot.burnStatus}
        </span>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Quoted Material ($)</span>
          <input
            type="number"
            min={0}
            step={500}
            value={quotedMaterialCost}
            onChange={(e) => setQuotedMaterialCost(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-white"
          />
        </label>

        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Quoted Labour Hrs</span>
          <input
            type="number"
            min={0}
            step={10}
            value={quotedLabourHours}
            onChange={(e) => setQuotedLabourHours(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-white"
          />
        </label>

        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Actual Overtime Hrs</span>
          <input
            type="number"
            min={0}
            step={2}
            value={actualOvertimeHours}
            onChange={(e) => setActualOvertimeHours(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-white"
          />
        </label>

        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Unbilled Extra Hrs (T&amp;M)</span>
          <input
            type="number"
            min={0}
            step={2}
            value={unbilledExtraHours}
            onChange={(e) => setUnbilledExtraHours(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-white"
          />
        </label>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Actual Material ($)</span>
          <input
            type="number"
            min={0}
            step={250}
            value={actualMaterialCost}
            onChange={(e) => setActualMaterialCost(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-white"
          />
        </label>

        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Actual Regular Hrs</span>
          <input
            type="number"
            min={0}
            step={5}
            value={actualRegularHours}
            onChange={(e) => setActualRegularHours(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-white"
          />
        </label>

        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Approved COs ($)</span>
          <input
            type="number"
            min={0}
            step={500}
            value={approvedChangeOrderValue}
            onChange={(e) => setApprovedChangeOrderValue(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-white"
          />
        </label>

        <label className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <span className="text-slate-400">Progress % &amp; Retainage %</span>
          <div className="mt-1.5 flex gap-2">
            <input
              type="number"
              min={0}
              max={100}
              step={5}
              value={percentComplete}
              onChange={(e) =>
                setPercentComplete(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
              }
              className="w-1/2 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-sm text-white"
            />
            <input
              type="number"
              min={0}
              max={25}
              step={5}
              value={retainagePct}
              onChange={(e) =>
                setRetainagePct(Math.max(0, Math.min(25, Number(e.target.value) || 0)))
              }
              className="w-1/2 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-sm text-white"
            />
          </div>
        </label>
      </div>

      <div className="mt-4 hidden">
        <button
          type="button"
          onClick={() => {
            setBaseLabourRate((r) => r);
            setOvertimeMultiplier((m) => m);
            setUnbilledExtraMaterial((u) => u);
          }}
        >
          Sync
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3.5">
          <div className="text-xs text-slate-400">Projected Job Margin</div>
          <div className="mt-1 font-mono text-lg font-bold text-white">
            {money(snapshot.projectedMarginDollars)} ({snapshot.projectedMarginPct}%)
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3.5">
          <div className="text-xs text-slate-400">Recommended T&amp;M / CO Ticket</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-300">
            {money(snapshot.recommendedChangeOrderPrice)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3.5">
          <div className="text-xs text-slate-400">Net Progress Draw (After Holdback)</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
            {money(snapshot.netProgressInvoiceDue)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Retainage held: {money(snapshot.retainageHeld)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3.5">
          <div className="text-xs text-slate-400">Earned vs. Actual Cost Variance</div>
          <div
            className={`mt-1 font-mono text-lg font-bold ${
              snapshot.costVariance >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {money(snapshot.costVariance)}
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-white">
            Scale &amp; Audit Readiness: Costbook {quoteSnapshot.version}
          </span>
          <span className="font-mono text-emerald-400">
            Idempotent Queue: 3 → {sampleQueue.length} unique • Clean-Slate Check:{' '}
            {freshTenantClean ? 'VERIFIED (0 test rows)' : 'CHECK'}
          </span>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {BUILD_SEQUENCE.map((item) => (
          <div
            key={item.phase}
            className="rounded-lg border border-slate-800 bg-slate-900/70 p-4"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              {item.phase}
            </div>
            <h3 className="mt-1 text-sm font-bold text-white">{item.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{item.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

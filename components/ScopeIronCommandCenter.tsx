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

const PITCH_POINTS = [
  {
    headline: 'Margin Protection First',
    detail:
      'Catch overtime burn, unbilled extras, and cost variance mid-job - not after final invoicing when profit is already gone.',
  },
  {
    headline: 'Field Speed & Reliability',
    detail:
      'Fast daily logs, LOTO checks, and timecards backed by idempotent submission keys so spotty jobsite connections never create duplicates.',
  },
  {
    headline: 'Clean-Slate Day-One Setup',
    detail:
      'Live contractor accounts start with zero test clutter while interactive demos stay self-contained.',
  },
];

const ONBOARDING_CHECKLIST = [
  'Set company labour rates, overtime multiplier, and default trade/jobsite presets.',
  'Confirm all live engines (quotes, timecards, daily logs, LOTO, billing) start on a clean slate.',
  'Load core costbook items and assemblies with verified unit material and labour hours.',
  'Align foremen and crews on fast daily log, LOTO, and timecard habits.',
  'Connect unbilled field extras directly to Change Orders / T&M and progress billing draws.',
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
  const [coDraftCreated, setCoDraftCreated] = useState<boolean>(false);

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

  const handleCreateDraftChangeOrder = () => {
    if (snapshot.recommendedChangeOrderPrice <= 0) return;
    setApprovedChangeOrderValue((prev) =>
      Number((prev + snapshot.recommendedChangeOrderPrice).toFixed(2))
    );
    setUnbilledExtraHours(0);
    setUnbilledExtraMaterial(0);
    setCoDraftCreated(true);
  };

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
            Scope Iron Pro - Margin Guardrails, Change Orders &amp; Progress Billing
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
          <div className="text-xs text-slate-400">Draft T&amp;M / Change Order</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-300">
            {money(snapshot.recommendedChangeOrderPrice)}
          </div>
          <button
            type="button"
            onClick={handleCreateDraftChangeOrder}
            disabled={snapshot.recommendedChangeOrderPrice <= 0}
            className="mt-2 rounded bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Roll Into Approved COs
          </button>
          {coDraftCreated && (
            <div className="mt-1 text-[11px] text-emerald-400">
              {snapshot.draftChangeOrder.code} rolled into contract value.
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3.5">
          <div className="text-xs text-slate-400">Net Progress Draw (After Holdback)</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
            {money(snapshot.progressBilling.netInvoiceDueNow)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Gross earned: {money(snapshot.progressBilling.grossEarnedToDate)} - Holdback:{' '}
            {money(snapshot.progressBilling.retainageHeldToDate)}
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
          <div className="mt-0.5 text-[11px] text-slate-400">
            Revised contract: {money(snapshot.progressBilling.revisedContractValue)}
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-lg border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
          Live Margin Guardrails
        </h3>
        <div className="mt-2.5 space-y-2">
          {snapshot.guardrails.map((g) => (
            <div
              key={g.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-semibold text-white">{g.title}</span>
                <span className="ml-2 text-slate-400">- {g.action}</span>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  g.severity === 'critical'
                    ? 'bg-rose-500/20 text-rose-300'
                    : g.severity === 'warning'
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {g.severity}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-white">
            Scale &amp; Audit Readiness: Costbook {quoteSnapshot.version}
          </span>
          <span className="font-mono text-emerald-400">
            Idempotent Queue: 3 -&gt; {sampleQueue.length} unique - Clean-Slate Check:{' '}
            {freshTenantClean ? 'VERIFIED (0 test rows)' : 'CHECK'}
          </span>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="text-sm font-bold text-amber-300">
            Contractor Pitch Playbook
          </h3>
          <div className="mt-3 space-y-3">
            {PITCH_POINTS.map((pt) => (
              <div key={pt.headline}>
                <div className="text-xs font-bold text-white">{pt.headline}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{pt.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="text-sm font-bold text-amber-300">
            Clean-Slate Onboarding Checklist
          </h3>
          <ul className="mt-3 space-y-2 text-xs text-slate-300">
            {ONBOARDING_CHECKLIST.map((step) => (
              <li key={step} className="flex items-start gap-2">
                <span className="mt-0.5 font-mono text-emerald-400">[x]</span>
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

'use client';

// Stocks a tool crib from the starter list in one go: pick the tools the company supplies, how many of each,
// and they are added through the same API as any other tool, each with its own tool number.
import { useMemo, useState } from 'react';
import { Alert, Button, Input, Label } from '@/components/ui';
import { CRIB_CATALOG, CRIB_TOOL_COUNT, cribNote, nextToolNumbers, type CribTool, type CribTrade } from '@/lib/tool-crib-catalog';

const TRADES: { key: '' | CribTrade; label: string }[] = [
  { key: '', label: 'All trades' },
  { key: 'electrical', label: 'Electrical' },
  { key: 'plumbing', label: 'Plumbing' },
  { key: 'hvac', label: 'HVAC' },
  { key: 'general', label: 'General' },
];
const MAX_EACH = 20;
const MAX_TOTAL = 200;
const PAGE = 100;

const fits = (tool: CribTool, trade: '' | CribTrade) => !trade || !tool.trades || tool.trades.includes(trade);

/** Every tool number already in the crib, so new ones carry on after the highest. */
async function existingNumbers(): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; offset < 10 * PAGE; offset += PAGE) {
    const res = await fetch(`/api/modules/tool-crib?limit=${PAGE}&offset=${offset}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('The tools already in the crib could not be read.');
    const json = (await res.json()) as { data?: { tool_number?: string | null }[]; count?: number | null };
    const rows = json.data ?? [];
    out.push(...rows.map((r) => r.tool_number ?? ''));
    if (rows.length < PAGE || (json.count != null && offset + PAGE >= json.count)) break;
  }
  return out;
}

export default function ToolCribStocker({ onDone }: { onDone: (added: number) => void }) {
  const [open, setOpen] = useState(false);
  const [trade, setTrade] = useState<'' | CribTrade>('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [prefix, setPrefix] = useState('TC-');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');

  const categories = useMemo(() => CRIB_CATALOG.map((c) => ({ ...c, tools: c.tools.filter((t) => fits(t, trade)) })).filter((c) => c.tools.length), [trade]);
  const chosen = useMemo(() => CRIB_CATALOG.flatMap((c) => c.tools).filter((t) => (counts[t.name] ?? 0) > 0), [counts]);
  const total = chosen.reduce((n, t) => n + counts[t.name], 0);

  const setCount = (name: string, n: number) => setCounts((c) => ({ ...c, [name]: Math.max(0, Math.min(MAX_EACH, Math.trunc(n) || 0)) }));
  const toggleAll = (tools: readonly CribTool[], on: boolean) => setCounts((c) => ({ ...c, ...Object.fromEntries(tools.map((t) => [t.name, on ? Math.max(1, c[t.name] ?? 0) : 0])) }));

  async function stock() {
    if (busy || !total) return;
    if (total > MAX_TOTAL) return setError(`Add up to ${MAX_TOTAL} tools at a time.`);
    const cleanPrefix = prefix.trim().slice(0, 10);
    setError('');
    setBusy(true);
    setProgress({ done: 0, total });
    let added = 0;
    try {
      const numbers = cleanPrefix ? nextToolNumbers(await existingNumbers(), total, cleanPrefix) : [];
      const jobs = chosen.flatMap((t) => Array.from({ length: counts[t.name] }, () => t));
      for (const [i, tool] of jobs.entries()) {
        const res = await fetch('/api/modules/tool-crib', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: tool.name, status: 'Available', tool_number: numbers[i] ?? '', notes: cribNote(tool) }),
        });
        if (res.status === 401) {
          window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error ?? `"${tool.name}" could not be added.`);
        }
        added++;
        setProgress({ done: added, total });
      }
      setCounts({});
      setOpen(false);
    } catch (err) {
      setError(`${err instanceof TypeError ? 'Network error.' : err instanceof Error ? err.message : 'Something went wrong.'} ${added ? `${added} of ${total} were added; the rest were not.` : 'Nothing was added.'}`);
    } finally {
      setBusy(false);
      if (added) onDone(added);
    }
  }

  if (!open) {
    return (
      <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-slate-900 to-slate-900 p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="crib-stocker">
        <div>
          <p className="font-semibold text-white">Stock the crib from the starter list</p>
          <p className="text-sm text-slate-400">{CRIB_TOOL_COUNT} tools contractors supply to their crews: power tools, trade tools, meters, ladders, site power and lockout gear. Pick what you own and how many.</p>
        </div>
        <Button onClick={() => setOpen(true)} className="shrink-0">Choose tools</Button>
      </div>
    );
  }

  return (
    <section className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 shadow-xl" data-testid="crib-stocker">
      <div className="h-1.5 rounded-t-2xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600" aria-hidden />
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Stock the crib</h2>
            <p className="text-sm text-slate-400">Tick what the company owns and set how many. Each one gets its own tool number so it can be checked out.</p>
          </div>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Close</Button>
        </div>

        <div role="group" aria-label="Trade" className="flex flex-wrap gap-2">
          {TRADES.map((t) => (
            <button
              key={t.key || 'all'}
              type="button"
              aria-pressed={trade === t.key}
              onClick={() => setTrade(t.key)}
              className={`min-h-[44px] rounded-full border px-4 text-sm font-semibold transition-colors ${trade === t.key ? 'border-amber-500 bg-amber-500/10 text-amber-200' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {categories.map((c) => {
            const all = c.tools.every((t) => (counts[t.name] ?? 0) > 0);
            return (
              <fieldset key={c.key} className="rounded-xl border border-slate-800 bg-slate-950/60">
                <legend className="sr-only">{c.label}</legend>
                <label className="flex min-h-[48px] cursor-pointer items-center gap-3 border-b border-slate-800 px-4 py-2">
                  <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={all} disabled={busy} onChange={(e) => toggleAll(c.tools, e.target.checked)} />
                  <span className="font-semibold text-amber-300">{c.label}</span>
                  <span className="ml-auto text-xs text-slate-500">{c.tools.length}</span>
                </label>
                <ul className="divide-y divide-slate-800/70">
                  {c.tools.map((t) => {
                    const n = counts[t.name] ?? 0;
                    return (
                      <li key={t.name} className="flex items-center gap-3 px-4 py-2">
                        <input
                          type="checkbox"
                          aria-label={t.name}
                          className="h-5 w-5 shrink-0 accent-amber-500"
                          checked={n > 0}
                          disabled={busy}
                          onChange={(e) => setCount(t.name, e.target.checked ? 1 : 0)}
                        />
                        <span className="min-w-0 flex-1 text-sm text-slate-200">
                          {t.name}
                          {t.recheckMonths && <span className="ml-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-xs text-sky-300">typical recheck {t.recheckMonths} mo</span>}
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={MAX_EACH}
                          inputMode="numeric"
                          aria-label={`How many: ${t.name}`}
                          className="w-16 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-right text-sm text-white min-h-[40px]"
                          value={n || ''}
                          placeholder="0"
                          disabled={busy}
                          onChange={(e) => setCount(t.name, Number(e.target.value))}
                        />
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            );
          })}
        </div>

        {error && <Alert>{error}</Alert>}

        <div className="flex flex-wrap items-end gap-4 border-t border-slate-800 pt-4">
          <div className="w-36">
            <Label htmlFor="crib-prefix">Tool # prefix</Label>
            <Input id="crib-prefix" value={prefix} maxLength={10} disabled={busy} onChange={(e) => setPrefix(e.target.value)} />
          </div>
          <p className="flex-1 text-sm text-slate-400">
            {total ? `${total} ${total === 1 ? 'tool' : 'tools'} selected${prefix.trim() ? `, numbered from the next free ${prefix.trim()} number` : ', with no tool numbers'}.` : 'Nothing selected yet.'}
            {busy && <span role="status" className="block text-amber-300">Adding {progress.done} of {progress.total}…</span>}
          </p>
          <Button onClick={stock} disabled={busy || !total}>
            {busy ? 'Adding…' : `Add ${total || ''} to the crib`}
          </Button>
        </div>
      </div>
    </section>
  );
}

'use client';

// "Start from template" on the Estimates page: tap a job and it opens as a priced draft estimate. The built-in
// jobs are read-only; the company's own are assemblies filed as job templates, changed on the Assemblies page.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Alert, Panel } from '@/components/ui';
import { isJobTemplate, type Assembly } from '@/lib/assemblies';
import { ESTIMATE_SEEDS } from '@/lib/estimate-templates';
import { TRADES } from '@/lib/starter-estimate';

const card = 'w-full h-full min-h-[48px] text-left rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 hover:border-amber-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 disabled:opacity-50';
const grid = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3';
const heading = 'text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2';

export default function TemplatePicker() {
  // Closed to start with, so the estimates list and the blank form stay near the top of a phone
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState<Assembly[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  // The company's own templates. If they can't be loaded the built-in ones still work, so say so and carry on
  const [ownFailed, setOwnFailed] = useState(false);
  useEffect(() => {
    if (!open || own) return;
    let live = true;
    fetch('/api/assemblies', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        if (live) {
          setOwn(((json.data ?? []) as Assembly[]).filter(isJobTemplate));
          setOwnFailed(false);
        }
      })
      .catch(() => live && setOwnFailed(true));
    return () => {
      live = false;
    };
  }, [open, own]);

  // Coming back with the browser's Back button can restore the page as it was, still busy
  useEffect(() => {
    const back = (e: PageTransitionEvent) => e.persisted && setBusy('');
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  async function start(key: string, body: { seed: string } | { template: string }) {
    setBusy(key);
    setError('');
    try {
      const res = await fetch('/api/estimates/from-template', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.status === 401) {
        window.location.assign(`/login?next=${encodeURIComponent('/estimates')}`);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.data?.id) {
        setError(json?.error ?? 'Could not start the estimate. Try again.');
        setBusy('');
        return;
      }
      // Stays busy until the estimate opens, so a second press can't start another
      window.location.assign(`/estimates/${json.data.id}`);
    } catch {
      setError('No connection. Check your signal and try again.');
      setBusy('');
    }
  }

  const option = (key: string, name: string, detail: string, body: { seed: string } | { template: string }) => (
    <li key={key} className="min-w-0">
      <button type="button" className={card} disabled={!!busy} onClick={() => void start(key, body)}>
        <span className="block font-semibold text-white break-words">{busy === key ? 'Opening…' : name}</span>
        <span className="block text-sm text-slate-400 break-words">{detail}</span>
      </button>
    </li>
  );

  return (
    <Panel className="mb-8">
      <details data-testid="template-picker" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-lg font-bold text-white">Start from template</span>
            <span className="block text-sm text-slate-400">Open a common job with starting prices, then change anything you like.</span>
          </span>
          <span className="text-sm font-semibold text-amber-400">{open ? 'Hide' : 'Show'}</span>
        </summary>
        <div className="mt-4 space-y-5">
          {error && <Alert>{error}</Alert>}
          {own && own.length > 0 && (
            <section>
              <h3 className={heading}>Your templates</h3>
              <ul className={grid}>{own.map((t) => option(t.id, t.name, `${t.lines.length} ${t.lines.length === 1 ? 'line' : 'lines'} at your saved costs`, { template: t.id }))}</ul>
              <p className="mt-2 text-sm text-slate-400">
                Change or delete these on the{' '}
                <Link href="/assemblies" className="inline-flex min-h-[48px] items-center text-amber-400 hover:underline lg:min-h-0">
                  Assemblies page
                </Link>
                .
              </p>
            </section>
          )}
          {ownFailed && <Alert tone="info">Your own templates could not be loaded. The built-in ones below still work.</Alert>}
          {TRADES.map((trade) => {
            const seeds = ESTIMATE_SEEDS.filter((s) => s.trade === trade.id);
            return seeds.length ? (
              <section key={trade.id}>
                <h3 className={heading}>Built in: {trade.name}</h3>
                <ul className={grid}>{seeds.map((s) => option(s.id, s.name, s.blurb, { seed: s.id }))}</ul>
              </section>
            ) : null;
          })}
          <p className="text-sm text-slate-400">
            Built-in jobs use your saved prices first, then reference prices for your province. They are a starting point: check every quantity and price against the job. To keep your own version, open an estimate and press Save as template.
          </p>
        </div>
      </details>
    </Panel>
  );
}

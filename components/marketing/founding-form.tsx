'use client';

import { useEffect, useState } from 'react';
import { noteAttribution, readAttribution } from '@/lib/attribution';
import { MARKETING_CONSENT_WORDING } from '@/lib/consent';
import { FOUNDING_TRADES } from '@/lib/leads';
import { PROVINCES } from '@/lib/provinces';
import { BTN_PRIMARY } from './ui';

const field = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white focus:outline-none focus:border-amber-500 min-h-[48px]';
const label = 'mb-1 block text-sm font-semibold text-slate-300';

export default function FoundingForm() {
  const [f, setF] = useState({ name: '', company: '', email: '', trade: 'electrical', province: '', now: '', website: '' });
  const [marketing, setMarketing] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const on = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((old) => ({ ...old, [key]: e.target.value }));
  useEffect(() => noteAttribution({ tool: 'founding' }), []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    setError('');
    try {
      const { trade, province, now, ...contact } = f;
      const res = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...contact, marketing, founding: { trade, province, now }, attribution: readAttribution() }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Could not send it. Try again.');
      setState('sent');
    } catch (err) {
      setState('idle');
      setError(err instanceof TypeError ? 'Could not reach the site. Check your connection and try again.' : (err as Error).message);
    }
  }

  if (state === 'sent') return <p role="status" className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-emerald-100">We have your application. The answer will come by email to {f.email}. You can start the free trial while you wait.</p>;
  return (
    <form onSubmit={send} className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-6">
      <div><label htmlFor="fo-name" className={label}>Your name</label><input id="fo-name" required maxLength={200} autoComplete="name" value={f.name} onChange={on('name')} className={field} /></div>
      <div><label htmlFor="fo-company" className={label}>Company</label><input id="fo-company" required maxLength={200} autoComplete="organization" value={f.company} onChange={on('company')} className={field} /></div>
      <div><label htmlFor="fo-email" className={label}>Email</label><input id="fo-email" type="email" required maxLength={320} autoComplete="email" value={f.email} onChange={on('email')} className={field} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="fo-trade" className={label}>Trade</label><select id="fo-trade" value={f.trade} onChange={on('trade')} className={field}>{FOUNDING_TRADES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>
        <div><label htmlFor="fo-prov" className={label}>Province or territory</label><select id="fo-prov" required value={f.province} onChange={on('province')} className={field}><option value="">Choose your province</option>{PROVINCES.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></div>
      </div>
      <div><label htmlFor="fo-now" className={label}>How do you quote jobs now? (optional)</label><textarea id="fo-now" rows={3} maxLength={1000} value={f.now} onChange={on('now')} className={field} /></div>
      <label className="flex min-h-[48px] items-center gap-3 text-sm text-slate-300">
        <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="h-5 !min-h-0 w-5 !min-w-0 shrink-0 accent-amber-500" />
        <span>{MARKETING_CONSENT_WORDING}</span>
      </label>
      <p className="text-xs text-slate-400">Leave the box empty and we only write to you about this application.</p>
      <div className="hidden" aria-hidden><label>Website <input tabIndex={-1} autoComplete="off" value={f.website} onChange={on('website')} /></label></div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <button type="submit" disabled={state === 'sending'} className={`${BTN_PRIMARY} w-full disabled:opacity-60`}>{state === 'sending' ? 'Sending...' : 'Apply'}</button>
    </form>
  );
}

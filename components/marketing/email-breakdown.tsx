'use client';

// Sits under a finished answer: the whole result is already on the page, and this only sends a copy of it.
import { useId, useState } from 'react';
import { Link2, Mail } from 'lucide-react';
import { useInApp } from '@/components/calc/in-app';
import { readAttribution } from '@/lib/attribution';
import type { BreakdownRequest } from '@/lib/breakdown';
import { MARKETING_CONSENT_WORDING } from '@/lib/consent';
import { BTN_GHOST } from './ui';

const input = 'w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 min-h-[48px]';

export default function EmailBreakdown({ request }: { request: BreakdownRequest }) {
  const app = useInApp();
  const id = useId();
  const [email, setEmail] = useState('');
  const [marketing, setMarketing] = useState(false);
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    setError('');
    try {
      const res = await fetch('/api/leads/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, marketing, website, page: window.location.pathname, breakdown: request, attribution: readAttribution() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Could not send it. Try again.');
      setState('sent');
    } catch (err) {
      setState('idle');
      setError(err instanceof TypeError ? 'Could not reach the site. Check your connection and try again.' : (err as Error).message);
    }
  }

  // A lead form: for visitors, not for someone already signed in
  if (app) return null;
  if (state === 'sent') {
    return (
      <p role="status" className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-100">
        Sent to {email}. Check spam if it isn’t there in a few minutes.{' '}
        <button type="button" className="font-semibold underline" onClick={() => setState('idle')}>Send another</button>
      </p>
    );
  }
  return (
    <form onSubmit={send} className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4" data-testid="email-breakdown">
      <label htmlFor={id} className="block text-sm font-semibold text-white">Email me this breakdown (optional)</label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input id={id} type="email" required autoComplete="email" placeholder="you@yourshop.ca" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        <button type="submit" disabled={state === 'sending'} className={`${BTN_GHOST} shrink-0 !px-4 disabled:opacity-60`}>
          <Mail className="h-4 w-4" aria-hidden /> {state === 'sending' ? 'Sending...' : 'Send it'}
        </button>
      </div>
      <label className="mt-2 flex min-h-[48px] items-center gap-3 text-sm text-slate-300">
        <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="h-5 !min-h-0 w-5 !min-w-0 shrink-0 accent-amber-500" />
        <span>{MARKETING_CONSENT_WORDING}</span>
      </label>
      <p className="text-xs text-slate-400">Leave the box empty and you get this one email only.</p>
      <div className="hidden" aria-hidden>
        <label>Website <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </form>
  );
}

/** Copies a link that reopens the calculator with the same choices. */
export function CopyLink({ params }: { params: string }) {
  const [note, setNote] = useState('');
  async function copy() {
    const url = `${window.location.origin}${window.location.pathname}?${params}`;
    try {
      await navigator.clipboard.writeText(url);
      setNote('Link copied');
    } catch {
      window.history.replaceState(null, '', url);
      setNote('Copy it from the address bar');
    }
    setTimeout(() => setNote(''), 3_000);
  }
  return (
    <button type="button" onClick={copy} className="inline-flex min-h-[48px] items-center gap-2 text-sm font-semibold text-amber-300 hover:text-amber-200">
      <Link2 className="h-4 w-4" aria-hidden /> <span aria-live="polite">{note || 'Copy a link to this quote'}</span>
    </button>
  );
}

'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SupportEmailLink } from '@/components/support-contact';
import { FOUNDING_OFFER, PLAN_FEATURES, PLAN_NAME, foundingPriceLabel, planPriceLabel } from '@/lib/plan';

const PAINS = [
  {
    role: 'The estimator',
    pain: '“I build the bid in a spreadsheet, re-type it into a proposal, and pray I didn’t fat-finger the markup.”',
    fix: 'Estimate once with your markup built in, then turn it into a clean, printable proposal from the same record.',
  },
  {
    role: 'The office',
    pain: '“Timecards on paper, change orders in someone’s inbox, and a sub’s WCB clearance expired last month.”',
    fix: 'Timecards, change orders, progress billing and sub compliance live together, by job — so billing day has everything.',
  },
  {
    role: 'The field crew',
    pain: '“The app was built for a desk. Tiny buttons, can’t read it in the sun, and I’ve got gloves on.”',
    fix: 'Big 48px touch targets, high-contrast screens, and daily, safety, tailgate and LOTO logs that take seconds.',
  },
];

const COMPARE = [
  ['Built for multi-trade & field contracting work', 'yes', 'no', 'no'],
  ['LOTO permits, tailgate & cable-testing logs included', 'yes', 'add-on / custom', 'no'],
  ['WCB & insurance tracking for subs', 'yes', 'varies', 'manual'],
  ['Flat monthly price in CAD', 'yes', 'priced on construction volume', 'free, but costs you hours'],
  ['Running the same day, no implementation project', 'yes', 'weeks of setup', 'yes'],
  ['Works with gloves, in sunlight, on any phone', 'yes', 'partly', 'no'],
];

const FAQ = [
  ['Why not just use Procore or another big platform?', 'They are excellent for large general contractors — and priced and built for them. Scope Iron Pro is built for multi-trade and industrial contractors, with a flat monthly price and fillable field records your crews actually use.'],
  ['Is it built for Canada?', 'Yes. Pricing is in CAD with tax and holdback support, alongside Canadian trade workflows, fillable WCB/compliance and safety documents inside the app, and records built for how crews run in the field and on site.'],
  ['Does it work on phones and tablets?', 'Yes. Field crews can fill out LOTO permits, WCB/compliance forms, timecards, tailgate meetings, and safety checks inside the app using typed text or voice-to-text—and scan photos or documents where supported—from iOS, Android, or desktop browsers with large tap targets and readable layouts on site.'],
  ['How many people can use it?', 'The price is for your company, not per person. Invite your crew from Settings and give each person a role.'],

  ['When do I pay?', 'Every account starts with a 7-day free trial — no credit card. Subscribe from Billing when you are ready; if you don’t, your records stay readable.'],
  ['Is there an AI assistant?', 'Yes. Ask it Canadian code and construction questions; it searches current sources and cites them. It can also look things up in your own company’s records.'],
];

function Cell({ v }: { v: string }) {
  if (v === 'yes') return <span className="text-amber-400 font-bold">✓ Yes</span>;
  if (v === 'no') return <span className="text-slate-500">✕ No</span>;
  return <span className="text-slate-400">{v}</span>;
}

/** `supportEmail` comes from the server (env.supportEmail()); without one the page ends at the questions. */
export default function PricingView({ supportEmail }: { supportEmail?: string }) {
  // `website` is a honeypot: hidden from people, filled in by bots
  const [form, setForm] = useState({ name: '', company: '', email: '', phone: '', website: '' });
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Something went wrong');
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setState('error');
    }
  }

  const input = 'w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500';
  const section = 'max-w-7xl mx-auto px-4 sm:px-8';

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className={`${section} py-5 flex items-center justify-between`}>
        <Link href="/pricing" className="text-lg font-extrabold tracking-tight text-white">
          Scope Iron <span className="text-amber-500">Pro</span>
        </Link>
        <nav className="flex items-center gap-4 text-sm font-semibold">
          <Link href="/about" className="text-slate-300 hover:text-white hidden sm:inline">About</Link>
          <Link href="/login" className="text-slate-300 hover:text-white">Sign in</Link>
          <Link href="/signup" className="bg-amber-500 hover:bg-amber-600 text-slate-950 px-4 py-2 rounded-lg">Start free trial</Link>
        </nav>
      </header>
      {/* Hero */}
      <section className={`${section} pt-16 pb-20 grid lg:grid-cols-2 gap-12 items-center`}>
        <div>
          {FOUNDING_OFFER.enabled && (
            <span className="inline-block bg-amber-500/10 text-amber-400 border border-amber-500/20 px-3 py-1 rounded-full text-xs font-semibold mb-6">
              Founding offer · {FOUNDING_OFFER.percentOff}% off while you stay subscribed · {FOUNDING_OFFER.spots} spots
            </span>
          )}
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-[1.05]">
            The job-site app built for <span className="text-amber-400">multi-trade</span> contractors.
          </h1>
          <p className="text-lg text-slate-400 mt-6 max-w-xl">
            Bid faster, run cleaner jobs and get paid sooner — estimates, proposals, timecards, change orders, invoices, job costing and LOTO and safety sign-offs in one app that works as hard in the field as it does in the office.
          </p>
          <div className="flex flex-wrap gap-3 mt-8">
            <Link href="/signup" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-6 py-3.5 rounded-xl transition-colors">Start my 7-day free trial</Link>
            <a href="#compare" className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-6 py-3.5 rounded-xl border border-slate-700 transition-colors">Compare to the big names</a>
          </div>
          <p className="text-sm text-slate-500 mt-4">No credit card. CAD pricing. Works on Windows, Android and iPhone.</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Command Center</p>
            <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 px-3 py-1 rounded-full text-xs font-semibold">Live</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[['Estimates', 'Bids'], ['Job Costing', 'Margin'], ['LOTO', 'Permits'], ['Safety', 'Sign-offs'], ['Timecards', 'Approvals'], ['Invoices', 'Holdback']].map(([a, b]) => (
              <div key={a} className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                <p className="text-sm font-bold text-white">{a}</p>
                <p className="text-xs text-amber-400 mt-1">{b}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
            <span className="text-sm text-slate-300">Every module · AI assistant · every device</span>
            <span className="text-amber-400 font-bold">→</span>
          </div>
        </div>
      </section>

      {/* Niche strip */}
      <section className="border-y border-slate-800 bg-slate-900/60">
        <div className={`${section} py-6 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm font-semibold text-slate-400 uppercase tracking-wider`}>
          {['Multi-trade contractors', 'General contractors', 'Electrical & mechanical', 'Commercial & industrial', 'Service & maintenance'].map((n) => <span key={n}>{n}</span>)}
        </div>
      </section>

      {/* Pain points */}
      <section className={`${section} py-20`}>
        <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider">The problem</p>
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mt-2 max-w-3xl">Every role on the job loses hours to the same three headaches.</h2>
        <div className="grid md:grid-cols-3 gap-6 mt-10">
          {PAINS.map((p) => (
            <div key={p.role} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{p.role}</p>
              <p className="text-slate-300 italic mt-4">{p.pain}</p>
              <div className="border-t border-slate-800 mt-6 pt-4">
                <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider">With Scope Iron Pro</p>
                <p className="text-white mt-2">{p.fix}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Comparison */}
      <section id="compare" className="border-y border-slate-800 bg-slate-900/60">
        <div className={`${section} py-20`}>
          <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider">Why switch</p>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mt-2">Built for your trade — not adapted to it.</h2>
          <p className="text-slate-400 mt-3 max-w-2xl">The big construction platforms are built for general contractors and priced on construction volume. Spreadsheets are free until they cost you a bid. Scope Iron Pro sits in between.</p>
          <div className="mt-10 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 text-xs uppercase tracking-wider">
                  <th className="p-4"></th>
                  <th className="p-4 text-amber-400">Scope Iron Pro</th>
                  <th className="p-4">Enterprise suites</th>
                  <th className="p-4">Spreadsheets & paper</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {COMPARE.map(([f, a, b, c]) => (
                  <tr key={f}>
                    <td className="p-4 text-white font-medium">{f}</td>
                    <td className="p-4 bg-amber-500/5"><Cell v={a} /></td>
                    <td className="p-4"><Cell v={b} /></td>
                    <td className="p-4"><Cell v={c} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className={`${section} py-20`}>
        <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider">Pricing</p>
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mt-2">One plan. Every module. Your whole crew.</h2>
        <p className="text-slate-400 mt-2">A flat monthly price in Canadian dollars. Start with 7 days free, no credit card.</p>
        <div className="mt-10 max-w-3xl bg-slate-900 rounded-2xl p-6 sm:p-8 shadow-xl border border-amber-500">
          <h3 className="text-xl font-bold text-white">{PLAN_NAME}</h3>
          <p className="text-5xl font-extrabold text-white mt-4">{planPriceLabel()}</p>
          <p className="text-xs text-slate-400 mt-1">CAD / month, plus applicable tax</p>
          <ul className="mt-6 grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm text-slate-300">
            {PLAN_FEATURES.map((f) => <li key={f}><span className="text-amber-400">✓</span> {f}</li>)}
          </ul>
          <Link href="/signup" className="mt-8 block text-center font-semibold py-3 rounded-xl transition-colors bg-amber-500 hover:bg-amber-600 text-slate-950">Start my 7-day free trial</Link><Link href="/settings/billing" className="mt-3 block text-center text-sm font-semibold text-amber-400 hover:text-amber-300">Already have an account? Go to Billing & Checkout →</Link>
          <p className="text-xs text-slate-400 mt-4">
            Founding offer ({FOUNDING_OFFER.spots} spots, {FOUNDING_OFFER.percentOff}% off while subscribed): {foundingPriceLabel()} CAD / month with a promo code to enter at checkout{FOUNDING_OFFER.enabled ? '' : ' when open'}.
          </p>
        </div>
      </section>

      {/* Join */}

      {/* FAQ */}
      <section className="max-w-3xl mx-auto px-4 sm:px-8 py-20">
        <h2 className="text-3xl font-bold tracking-tight text-white">Questions</h2>
        <div className="mt-8 space-y-4">
          {FAQ.map(([q, a]) => (
            <details key={q} className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <summary className="cursor-pointer font-semibold text-white">{q}</summary>
              <p className="text-slate-400 mt-3 text-sm">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {supportEmail && (
        <footer className="border-t border-slate-800">
          <p className={`${section} py-8 flex flex-wrap items-center justify-center gap-x-2 text-center text-sm text-slate-400`}>
            {'Questions before you start? Email '}
            <SupportEmailLink email={supportEmail} subject="Scope Iron Pro question" />
          </p>
        </footer>
      )}
    </main>
  );
}

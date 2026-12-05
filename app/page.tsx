import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getPageContext } from '@/lib/context';

export const dynamic = 'force-dynamic';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Capture scope or rough lines fast',
    detail: 'Start from a rough job scope, voice note, price book item, or saved assembly with quantity multipliers.',
  },
  {
    step: '02',
    title: 'Lock in rate, markup, NPT & permits',
    detail: 'Set labour rate ($/hr), markup %, tax %, non-productive time allowances (LOTO, orientation, isolations), and permit fees.',
  },
  {
    step: '03',
    title: 'Send a clean client portal link',
    detail: 'Turn an approved estimate into a proposal and shareable /portal/[token] link without late-night spreadsheet re-work.',
  },
];

const VALUE_PILLARS = [
  {
    title: 'Stop losing margin to forgotten extras',
    body: 'Build non-productive time, permit fees, and markup % directly into your estimate math so tight schedules do not eat your profit.',
  },
  {
    title: 'Built for real trade & field workflows',
    body: 'Handle service calls, panel/project work, and shutdown scopes using reusable assemblies, calculators, and clean client-facing proposals.',
  },
  {
    title: 'Self-serve signup — zero sales calls',
    body: 'Create your account, test a sample estimate, and see how your proposal looks to customers in minutes.',
  },
];

export default async function HomePage() {
  const result = await getPageContext();
  if (result.status === 'ok') redirect('/dashboard');
  if (result.status === 'no-company') redirect('/onboarding');
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500 font-bold text-slate-950">
              TQ
            </span>
            <span className="text-base font-semibold tracking-tight text-white">Scope Iron · TradeQuote Pro</span>
          </div>
          <nav className="flex items-center gap-3 text-sm">
            <Link href="/pricing" className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-900 hover:text-white">
              Pricing
            </Link>
            <Link href="/login" className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-900 hover:text-white">
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Start free
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-16 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
          <div className="space-y-6">
            <p className="inline-flex rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-amber-300">
              Built for contractors &amp; trade estimators
            </p>
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
              Turn rough job notes into accurate, marked-up estimates before nightfall.
            </h1>
            <p className="max-w-2xl text-lg leading-relaxed text-slate-300">
              Price labour, materials, markup, non-productive time, and permits in one place—then send a clean client
              proposal link without chasing spreadsheets or sitting through sales calls.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/signup"
                className="rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-semibold text-slate-950 shadow-lg hover:bg-amber-400"
              >
                Create your account
              </Link>
              <Link
                href="/pricing"
                className="rounded-xl border border-slate-700 bg-slate-900 px-6 py-3.5 text-sm font-semibold text-slate-200 hover:border-slate-500 hover:bg-slate-800"
              >
                See plans &amp; pricing
              </Link>
            </div>
            <p className="text-xs text-slate-400">
              Self-serve setup · Cent-accurate line math · Shareable customer portal links
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">Sample Job Breakdown</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Service &amp; Panel Scope</h2>
              </div>
              <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                Portal Ready
              </span>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between text-slate-300">
                <dt>Materials + Assembly lines</dt>
                <dd className="font-medium text-white">Included</dd>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <dt>Labour rate + Markup %</dt>
                <dd className="font-medium text-white">Live calculation</dd>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <dt>NPT allowance &amp; Permit line</dt>
                <dd className="font-medium text-white">Built in</dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-base font-semibold text-white">
                <dt>Client view</dt>
                <dd className="text-amber-400">/portal/[token]</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="border-y border-slate-800/80 bg-slate-900/40 py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-white sm:text-3xl">From rough scope to client sign-off in 3 steps</h2>
            <p className="mt-2 text-slate-400">Designed so you can price jobs cleanly without spending your evenings on paperwork.</p>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <span className="text-xs font-bold tracking-widest text-amber-400">STEP {item.step}</span>
                <h3 className="mt-2 text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-6 md:grid-cols-3">
          {VALUE_PILLARS.map((pillar) => (
            <div key={pillar.title} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              <h3 className="text-lg font-semibold text-white">{pillar.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{pillar.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-lg font-semibold text-white">Ready to test the full estimate-to-portal flow?</h3>
            <p className="text-sm text-slate-300">Spin up your workspace, build an estimate, and preview a client proposal link.</p>
          </div>
          <Link
            href="/signup"
            className="shrink-0 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400"
          >
            Get started now
          </Link>
        </div>
      </section>
    </main>
  );
}


// The landing page for paid ads. One offer and one action: start the 7-day trial. The homepage stays the
// homepage; this page leaves out the site menu and the side routes so a visitor from an ad reads the offer and
// either starts the trial or watches the demo. Every claim here is one the app or billing code backs today:
// the price and crew wording come from lib/plan.ts, the trial terms from the signup and billing code, and the
// pictures are the real screenshots in public/screens. No reviews or figures until real ones exist.
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, Play } from 'lucide-react';
import { FOUNDER_LINE } from '@/components/marketing/built-by';
import { pageMeta } from '@/components/marketing/seo';
import { SCREENS, Screen } from '@/components/marketing/screen';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { Logo } from '@/components/marketing/site-header';
import { Testimonials } from '@/components/marketing/testimonials';
import { TrialCta } from '@/components/marketing/trial-cta';
import { Trust } from '@/components/marketing/trust';
import { BTN_GHOST, BTN_PRIMARY, H, WRAP } from '@/components/marketing/ui';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import { PLAN_FEATURES, planPriceLabel, planPriceMonthly, plusTax, salesTaxAdded } from '@/lib/plan';

export const metadata: Metadata = {
  ...pageMeta({
    title: 'Start your free 7-day trial | Scope Iron Pro',
    description: 'Price the job with trade calculators, get the proposal signed on a phone and price change orders before the extra work starts. 7 days free, no credit card.',
    path: '/start',
  }),
  // An ad destination, not a page for search results: the homepage is the one to index.
  robots: { index: false, follow: true },
};

const CTA_LABEL = 'Start your free 7-day trial';
const CTA_NOTE = 'No credit card required.';

/** The problems this page promises to help with, each tied to a feature that exists. */
const PROBLEMS = [
  ['Quotes that miss the small stuff', 'Pick a common job for your trade and size it with the calculators. You get a parts list, labour hours, your markup and the provincial tax, so the fittings and connectors are on the quote, not forgotten.'],
  ['Extras done on a handshake', 'When the scope grows, price the change order and get your client’s approval and signature before the work is done. Approving it adds the price to the contract total.'],
  ['Proposals that take an evening', 'The estimate becomes the proposal. Your client opens a private link and signs on their phone, with no account to make.'],
  ['Not knowing if the job is paying', 'The estimate becomes the budget. Approved hours and costs count against it while the job runs.'],
] as const;

const STEPS = [
  ['Create your account', 'An email and a password. If we email you a confirmation link, open it to carry on.'],
  ['Set up your company', 'Your name, company name, province and trade. The province sets your sales tax.'],
  ['Start on a priced estimate', 'The app opens on a sample estimate for your trade, priced for your province, ready for you to change or replace.'],
  ['Bring in the crew', 'Invite the office and field crew. Each person gets a role and sees only what it allows.'],
] as const;

const INCLUDED = [
  `${planPriceMonthly()} after the trial, if you subscribe`,
  'One plan with every module',
  'Your whole crew: no per-user fee and no cap on invites',
  salesTaxAdded() ? 'Sales tax for your province is added at checkout' : 'No sales tax added to the subscription',
  'Cancel from the Billing page any time, with no call',
] as const;

/** What happens when the 7 days are up, in the order a visitor asks it. Backed by the billing code and the trial emails. */
const AFTER_TRIAL = [
  ['To keep going', `Subscribe from the Billing page: ${planPriceMonthly()} for the whole company. That is the first time a card is asked for.`],
  ['If you do not subscribe', 'Nothing is charged, because no card was taken. Your records can still be read and downloaded.'],
] as const;

function CtaBlock({ placement, testId }: { placement: string; testId?: string }) {
  return (
    <div>
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <TrialCta placement={placement} testId={testId} className={`${BTN_PRIMARY} text-base`}>
          {CTA_LABEL} <ArrowRight className="h-4 w-4" aria-hidden />
        </TrialCta>
        <Link href="/demo" className="inline-flex min-h-[48px] items-center justify-center gap-2 font-semibold text-slate-100 underline-offset-4 hover:text-amber-200 hover:underline">
          <Play className="h-4 w-4 text-amber-400" aria-hidden /> or watch the live demo first
        </Link>
      </div>
      <p className="mt-3 text-sm font-semibold text-amber-100">
        {CTA_NOTE} 7 days of full access. Then {planPriceMonthly()} for your whole crew, only if you subscribe.
      </p>
    </div>
  );
}

export default function StartPage() {
  return (
    <SiteShell>
      <header className="border-b border-amber-500/20 bg-slate-950">
        <div className={`${WRAP} flex items-center justify-between gap-3 py-2`}>
          <Logo />
          <Link href="/login" className="inline-flex min-h-[48px] items-center px-3 text-sm font-semibold text-slate-300 hover:text-white">
            Sign in
          </Link>
        </div>
      </header>
      <main id="main-content">
        <section className="relative overflow-hidden border-b border-slate-800">
          <div className="tq-grid-bg absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" aria-hidden />
          <div className={`${WRAP} relative grid gap-10 py-10 sm:py-16 lg:grid-cols-[1fr_minmax(0,36rem)] lg:gap-14`}>
            <div className="lg:self-center">
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-amber-400">For Canadian electrical, plumbing, HVAC and general carpentry contractors</p>
              <h1 className={`${H} mt-4 text-[2.7rem] text-white sm:text-6xl lg:text-[4rem]`}>Stop losing money on quotes and extras.</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-100">
                Scope Iron Pro sizes the job with trade calculators, prices it with your markup and the provincial tax, gets the proposal signed on your client’s phone, and prices change orders before the extra work starts.
              </p>
              <div className="mt-7">
                <CtaBlock placement="start-hero" testId="start-hero-cta" />
              </div>
            </div>
            <div className="min-w-0">
              {/* Phones get the signed proposal (priced lines, tax, total, accepted): the wide estimate's numbers
                  are too small at phone width, and its phone crop shows only the form fields at the top. */}
              <div className="sm:hidden">
                <Screen {...SCREENS.signed} phone priority />
              </div>
              <div className="hidden sm:block">
                <Screen {...SCREENS.estimate} small={undefined} priority />
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-slate-800" data-testid="start-problems">
          <div className={`${WRAP} py-14 sm:py-20`}>
            <h2 className={`${H} max-w-3xl text-3xl text-white sm:text-5xl`}>Where the money goes, and what the app does about it.</h2>
            <ul className="mt-8 grid gap-4 md:grid-cols-2">
              {PROBLEMS.map(([t, d]) => (
                <li key={t} className="rounded-2xl border border-slate-700 bg-slate-950 p-5">
                  <h3 className="text-xl font-bold text-white">{t}</h3>
                  <p className="mt-2 text-slate-200">{d}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-b border-slate-800 bg-slate-900/40" data-testid="start-demo">
          <div className={`${WRAP} grid gap-10 py-14 sm:py-20 lg:grid-cols-2 lg:items-center`}>
            <div>
              <h2 className={`${H} text-3xl text-white sm:text-5xl`}>See it before you sign up.</h2>
              <p className="mt-4 max-w-xl text-lg text-slate-200">
                The live demo walks one job from the calculator to the signed proposal and the paid invoice, in your browser, with no account. The screens here are from the app, with a sample company.
              </p>
              <p className="mt-3 max-w-xl text-sm text-slate-300">
                Reference prices are dated ({COSTBOOK_AS_OF}) and adjusted by region. Save your own prices and they replace ours.
              </p>
              <Link href="/demo" className={`${BTN_GHOST} mt-6 text-base`}>
                <Play className="h-4 w-4 text-amber-400" aria-hidden /> Watch the live demo
              </Link>
            </div>
            <div className="grid gap-6 sm:grid-cols-[minmax(0,15rem)_1fr] sm:items-start">
              {/* On phones the hero already shows the signed proposal */}
              <div className="hidden sm:block">
                <Screen {...SCREENS.signed} phone />
              </div>
              <Screen {...SCREENS.jobCost} />
            </div>
          </div>
        </section>

        <section className="border-b border-slate-800" data-testid="start-steps">
          <div className={`${WRAP} py-14 sm:py-20`}>
            <h2 className={`${H} text-3xl text-white sm:text-5xl`}>From sign-up to your first estimate.</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="rounded-2xl border border-slate-700 bg-slate-950 p-5">
                  <p className={`${H} text-4xl text-amber-400`} aria-hidden>{i + 1}</p>
                  <h3 className="mt-2 text-xl font-bold text-white">{t}</h3>
                  <p className="mt-2 text-slate-200">{d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-b border-slate-800 bg-slate-900/40" data-testid="start-pricing">
          <div className={`${WRAP} grid gap-10 py-14 sm:py-20 lg:grid-cols-2`}>
            <div>
              <h2 className={`${H} text-3xl text-white sm:text-5xl`}>7 days free. One price after that.</h2>
              <p className={`${H} mt-6 text-6xl text-amber-400`}>
                {planPriceLabel()} <span className="text-2xl text-slate-200">CAD / month{plusTax()}</span>
              </p>
              <p className="mt-2 text-lg text-slate-200">for your whole crew</p>
              <div className="mt-8 rounded-2xl border border-amber-500/30 bg-slate-950 p-5" data-testid="start-after-trial">
                <h3 className="text-xl font-bold text-white">What happens after the 7 days</h3>
                <dl className="mt-3 space-y-3">
                  {AFTER_TRIAL.map(([t, d]) => (
                    <div key={t}>
                      <dt className="font-semibold text-amber-200">{t}</dt>
                      <dd className="text-slate-200">{d}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
            <div>
              <ul className="space-y-3">
                {INCLUDED.map((t) => (
                  <li key={t} className="flex gap-3 text-slate-100">
                    <Check className="mt-1 h-5 w-5 shrink-0 text-amber-400" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
              <h3 className="mt-8 text-xl font-bold text-white">Everything in the plan</h3>
              <ul className="mt-3 space-y-2 text-slate-200" data-testid="start-features">
                {PLAN_FEATURES.map((t) => (
                  <li key={t} className="flex gap-3">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-amber-400" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
              <Link href="/pricing" className="mt-5 inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200">
                Full pricing and the crew details
              </Link>
            </div>
          </div>
        </section>

        <section className="border-b border-slate-800" data-testid="start-founder">
          <div className={`${WRAP} py-14 sm:py-20`}>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-amber-400">Who built it</p>
            <p className={`${H} mt-3 max-w-4xl text-2xl text-white sm:text-4xl`}>{FOUNDER_LINE}</p>
          </div>
        </section>

        <Testimonials />
        <Trust />

        <section data-testid="start-final">
          <div className={`${WRAP} py-14 text-center sm:py-20`}>
            <h2 className={`${H} mx-auto max-w-3xl text-3xl text-white sm:text-5xl`}>Price your next job in Scope Iron Pro.</h2>
            <div className="mx-auto mt-7 flex max-w-xl flex-col items-center">
              <TrialCta placement="start-final" className={`${BTN_PRIMARY} text-base`}>
                {CTA_LABEL} <ArrowRight className="h-4 w-4" aria-hidden />
              </TrialCta>
              <p className="mt-3 text-sm font-semibold text-amber-100">{CTA_NOTE} scopeiron.ca</p>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-700 bg-slate-950/95 px-4 pt-3 backdrop-blur sm:hidden"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        data-testid="start-mobile-cta"
      >
        <TrialCta placement="start-sticky" className={`${BTN_PRIMARY} w-full text-base`}>
          {CTA_LABEL}
        </TrialCta>
      </div>
      <div className="h-24 sm:hidden" aria-hidden />
    </SiteShell>
  );
}

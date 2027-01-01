import Link from 'next/link';
import { ArrowRight, Check, Play } from 'lucide-react';
import { BuiltBy, FOUNDER_LINE } from '@/components/marketing/built-by';
import { EstimateSpeedVideo } from '@/components/marketing/EstimateSpeedVideo';
import { FaqList } from '@/components/marketing/faq-list';
import { JsonLd } from '@/components/marketing/json-ld';
import { MobileCta } from '@/components/marketing/mobile-cta';
import LeakCalculator from '@/components/marketing/leak-calculator';
import { HoldbackLedger, LotoSignoff, ProposalSigned } from '@/components/marketing/product-visuals';
import QuoteBuilder from '@/components/marketing/quote-builder';
import { SCREENS, Screen } from '@/components/marketing/screen';
import { pageMeta } from '@/components/marketing/seo';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { Testimonials } from '@/components/marketing/testimonials';
import { TrialCta } from '@/components/marketing/trial-cta';
import { Trust } from '@/components/marketing/trust';
import { BTN_GHOST, BTN_PRIMARY, H, WRAP } from '@/components/marketing/ui';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import { FOUNDING_OFFER, PLAN_NAME, PLAN_PRICE_MONTHLY_CAD, WHOLE_CREW, planPriceLabel, planPriceMonthly, plusTax } from '@/lib/plan';

export const metadata = pageMeta({
  title: 'Scope Iron Pro: quotes, signed extras and progress billing for trades',
  description: 'For Canadian electrical, plumbing, HVAC and general carpenter contractors: run the calculator, price the job, get it signed on a phone, bill the extras, and collect with holdback and tax worked out. Build a quote free, no signup.',
  path: '/',
});

/** One job, told once, in the order it happens. */
const STORY: { title: string; text: string; visual: React.ReactNode }[] = [
  {
    title: 'Price it, small parts included',
    text: 'Pick the job and set the size. You get the parts list, labour hours, your markup and the right provincial tax. Change any line and the total follows.',
    visual: <Screen {...SCREENS.estimate} />,
  },
  {
    title: 'Get a signature, not a text message',
    text: 'The estimate becomes the proposal. Your client opens a private link, reads the scope and signs on their phone.',
    visual: <Screen {...SCREENS.signed} phone />,
  },
  {
    title: 'Get paid for the extras',
    text: 'When the scope grows, price the change and get it approved before the work is done. The contract total updates with it.',
    visual: <ProposalSigned />,
  },
  {
    title: 'Bill as you go, with holdback and tax worked out',
    text: 'Each draw takes off the holdback, adds the tax and keeps track of the holdback you are still owed. Overdue invoices are flagged every day.',
    visual: <HoldbackLedger />,
  },
  {
    title: 'See if the job is paying while it runs',
    text: 'The estimate becomes the budget. Approved hours and bills count against it, so a job that is drifting shows while you can still fix it.',
    visual: <Screen {...SCREENS.jobCost} />,
  },
];

const ALSO = [
  ['Field', 'Timecards with foreman approval, daily logs with photos, crew schedule and punch list'],
  ['Safety', 'Lockout permits, tailgate meetings and inspections with sign-offs'],
  ['Project paperwork', 'RFIs, submittals, drawings and documents'],
  ['Shop', 'Trucks, tool crib, rentals and stock'],
  ['Subtrades', 'Insurance and WCB dates, flagged before they run out'],
  ['Calculators', '40 trade calculators — 10 each for electrical, plumbing, HVAC and general carpentry — priced by province, free to anyone'],
];

/** Day one, in the order a new company does it. Each step is a real screen in the app. */
const START = [
  ['Import your rate sheet', 'Paste or upload your supplier prices and labour rates as a CSV. Your prices replace the reference ones.'],
  ['Build your first estimate', 'Pick the trade and the job, size it with the calculators, and send it for a signature from your phone.'],
  ['Your crew clocks in', 'Workers enter their hours on their phones, the foreman approves them, and the hours land on the job cost.'],
] as const;

/** What a crew stops doing on paper. */
const REPLACES = [
  ['Estimating spreadsheets', 'Parts, labour, markup and provincial tax in one estimate that turns into the proposal.'],
  ['Paper timecards', 'Hours on the phone, approved by the foreman, costed to the job.'],
  ['Paper LOTO forms', 'Lock-on, zero energy check and lock-off signed in order, printed when you need a copy.'],
  ['Extras on a handshake', 'Change orders priced and signed before the work is done.'],
  ['The WCB binder', 'Injury reporting deadlines, sub clearances and ticket expiries on one page.'],
] as const;

/** One unbilled hour a week covers the plan: the hourly rate a contractor would charge out. */
const ANCHOR_RATE = 95;
const ANCHOR_MINUTES = Math.ceil(((PLAN_PRICE_MONTHLY_CAD * 12) / 52 / ANCHOR_RATE) * 60);

const FAQ = [
  ['Who is it for?', 'Canadian electrical, plumbing, HVAC and general carpenter contractors. Each trade gets 10 calculators priced for your province and city, and the same estimates, signed proposals, change orders, billing and job costing. It works in every province and territory.'],
  ['Is the live demo really free?', 'Yes. The demo and the calculators need no account, and nothing you enter is saved unless you ask for it by email.'],
  ['Where do the prices come from?', `They are dated baselines (${COSTBOOK_AS_OF}) checked against public retailer and guide prices and adjusted by region. Treat them as a starting point and confirm with your supplier. Save your own price and it replaces ours.`],
  ['Does it handle Canadian tax and holdback?', 'GST, HST, PST and QST are set by province. Progress billing takes the holdback percentage you set for the contract. Check the rule for your province and contract.'],
  ['What happens after the trial?', 'You get 7 days free with no credit card. If you do not subscribe, nothing is charged and your records can still be read and downloaded.'],
] as const;

export default function WelcomePage() {
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content">
        <section className="relative overflow-hidden border-b border-slate-800">
          <div className="tq-grid-bg absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" aria-hidden />
          <div className={`${WRAP} relative grid gap-10 py-10 sm:py-16 lg:grid-cols-[1fr_minmax(0,34rem)] lg:gap-14 lg:py-20`}>
            <div className="lg:self-start lg:pt-6">
              <ul className="mb-5 flex flex-wrap gap-2" data-testid="trade-chips" aria-label="Trades Scope Iron Pro is built for">
                {['Electrical', 'Plumbing', 'HVAC', 'General Carpenter'].map((t) => (
                  <li key={t} className="rounded-full border border-amber-500/50 bg-amber-500/10 px-3 py-1 text-sm font-bold text-amber-200">{t} · 10 calculators</li>
                ))}
                <li className="rounded-full border border-slate-600 px-3 py-1 text-sm font-semibold text-slate-200">Built for contractors across Canada</li>
              </ul>
              <h1 className={`${H} text-[2.9rem] text-white sm:text-7xl lg:text-[4.4rem]`}>Quote it once. Get it signed. Know it paid.</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-100">
                Run the calculator, build the estimate, get it signed — one record from first price to last payment. Estimates, change orders, timecards, safety sign-offs and progress billing for Canadian trade contractors, priced for your province.
              </p>
              <p className="mt-4 max-w-xl text-base text-slate-200" data-testid="hero-ai">
                <span className="font-semibold text-amber-300">Talk the job through on site.</span> Record a voice note and the AI drafts the estimate lines, with parts, hours and prices, for you to check before anything is sent.
              </p>
              <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                <TrialCta placement="home-hero" className={`${BTN_PRIMARY} text-base`} testId="hero-primary">Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></TrialCta>
                <Link href="/demo" className="inline-flex min-h-[48px] items-center gap-2 font-semibold text-slate-100 underline-offset-4 hover:text-amber-200 hover:underline">
                  <Play className="h-4 w-4 text-amber-400" aria-hidden /> or try the live demo first
                </Link>
              </div>
              <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-100" data-testid="offer-strip">
                {FOUNDING_OFFER.enabled && (
                  <li className="inline-flex items-center gap-1.5">
                    <Check className="h-4 w-4 text-amber-400" aria-hidden /> First {FOUNDING_OFFER.spots} founding companies: {FOUNDING_OFFER.priceLockMonths}-month price lock + {FOUNDING_OFFER.guaranteeDays}-day money-back guarantee —{' '}
                    <Link href="/founding" className="underline underline-offset-4 hover:text-white">apply</Link>
                  </li>
                )}
                {[`${planPriceMonthly()}, flat, for the whole crew`, 'No per-user fees', '7 days free, no credit card'].map((t) => (
                  <li key={t} className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-amber-400" aria-hidden /> {t}</li>
                ))}
              </ul>
              <p className="mt-6 max-w-xl border-l-4 border-amber-500 pl-4 text-base font-semibold leading-relaxed text-white" data-testid="hero-founder">{FOUNDER_LINE}</p>
              <p className="mt-6 max-w-xl text-slate-300">
                Pick your trade and price a job for your province:{' '}
                {[['/electrical', 'Electrical'], ['/plumbing', 'Plumbing'], ['/hvac', 'HVAC'], ['/general-carpenter', 'General Carpenter']].map(([href, label], i) => (
                  <span key={href}>{i > 0 && ' · '}<Link href={href} className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200">{label}</Link></span>
                ))}.
              </p>
            </div>
            <div className="min-w-0">
              <QuoteBuilder compact />
            </div>
          </div>
        </section>

        <section className="border-b border-slate-800 bg-slate-950" data-testid="proof-strip" aria-label="What is in the app today">
          <div className={`${WRAP} grid gap-px overflow-hidden py-6 sm:grid-cols-2 lg:grid-cols-5`}>
            {[
              ['40 calculators', '10 per trade, priced by province, city and supplier'],
              ['Signed on a phone', 'Private proposal link, signature, no client account'],
              ['Tax + holdback', 'GST/HST/PST and progress draws worked out per province'],
              [`Dated cost book ${COSTBOOK_AS_OF}`, 'Reference prices labelled with source and date, never invented'],
              ['No calls, no lock-in', 'Self-serve signup, written support at support@scopeiron.ca, export your records'],
            ].map(([t, d]) => (
              <div key={t} className="border-l-2 border-amber-500/60 px-4 py-2">
                <p className="font-extrabold text-white">{t}</p>
                <p className="mt-1 text-sm text-slate-300">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-b border-slate-800 bg-slate-900/40" data-testid="start-steps">
          <div className={`${WRAP} py-12 sm:py-16`}>
            <h2 className={`${H} text-3xl text-white sm:text-5xl`}>Up and running on the first day.</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {START.map(([t, d], i) => (
                <li key={t} className="rounded-2xl border border-slate-700 bg-slate-950 p-5">
                  <p className={`${H} text-4xl text-amber-400`} aria-hidden>{i + 1}</p>
                  <h3 className="mt-2 text-xl font-bold text-white">{t}</h3>
                  <p className="mt-2 text-slate-200">{d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={`${WRAP} py-16 sm:py-20`} data-testid="replaces">
          <h2 className={`${H} max-w-3xl text-3xl text-white sm:text-5xl`}>What it replaces</h2>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {REPLACES.map(([t, d]) => (
              <li key={t} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="font-bold text-white"><span className="mr-2 text-red-300 line-through decoration-2">{t}</span></p>
                <p className="mt-2 text-slate-200">{d}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="how" className={`${WRAP} scroll-mt-20 py-16 sm:py-24`}>
          <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-6xl`}>One job on one record, from the price to the last payment.</h2>
          <p className="mt-5 max-w-2xl text-lg text-slate-300">Nothing gets typed twice, so nothing gets lost between the quote and the invoice.</p>
          <ol className="mt-14 space-y-16 sm:space-y-24">
            {STORY.map((s, i) => (
              <li key={s.title} className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
                <div className={i % 2 ? 'lg:order-2' : ''}>
                  <p className={`${H} text-5xl text-amber-400`} aria-hidden>{i + 1}</p>
                  <h3 className={`${H} mt-3 text-3xl text-white sm:text-4xl`}>{s.title}</h3>
                  <p className="mt-4 max-w-xl text-lg text-slate-300">{s.text}</p>
                </div>
                <div className={`min-w-0 ${i % 2 ? 'lg:order-1' : ''}`}>{s.visual}</div>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-y border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-16 sm:py-24`}>
            <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-6xl`}>What are unbilled extras costing you?</h2>
            <p className="mt-5 max-w-2xl text-lg text-slate-300">Put in your own numbers. If the plan would not pay for itself, this will say so.</p>
            <div className="mt-10"><LeakCalculator /></div>
          </div>
        </section>

        <EstimateSpeedVideo />

        <BuiltBy />

        <section className={`${WRAP} py-16 sm:py-24`} data-testid="device-mockups">
          <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>The office and the field on the same phone.</h2>
          <p className="mt-4 max-w-2xl text-lg text-slate-200">An estimate in the truck, a timecard at the end of the shift, a lockout signed at the panel.</p>
          <div className="mt-10 grid items-start gap-10 md:grid-cols-3">
            <div>
              <Screen src={SCREENS.estimate.small!} width={780} height={1620} alt={SCREENS.estimate.alt} phone />
              <p className="mt-3 text-center font-semibold text-white">Estimate on the phone</p>
            </div>
            <div>
              <Screen {...SCREENS.timecards} phone />
              <p className="mt-3 text-center font-semibold text-white">Timecard submitted, foreman approves</p>
            </div>
            <div>
              <LotoSignoff />
              <p className="mt-3 text-center font-semibold text-white">LOTO signed off in order</p>
              <p className="text-center text-xs text-slate-300">Drawn for this page from a sample permit.</p>
            </div>
          </div>
        </section>

        <section className={`${WRAP} grid items-center gap-10 pb-16 sm:pb-24 lg:grid-cols-[1fr_22rem] lg:gap-16`}>
          <div>
            <h2 className={`${H} max-w-2xl text-4xl text-white sm:text-5xl`}>Everything else the crew needs is in there too.</h2>
            <dl className="mt-8 grid gap-x-12 sm:grid-cols-2">
              {ALSO.map(([t, d]) => (
                <div key={t} className="border-t border-slate-800 py-5">
                  <dt className="font-bold text-white">{t}</dt>
                  <dd className="mt-1 text-slate-300">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
          <Screen {...SCREENS.timecards} phone />
        </section>

        <Testimonials />

        <Trust />

        <section className={`${WRAP} grid gap-10 py-16 sm:py-24 lg:grid-cols-[1fr_minmax(0,26rem)] lg:gap-16`}>
          <div>
            <h2 className={`${H} text-4xl text-white sm:text-6xl`}>One price for your whole crew.</h2>
            <dl className="mt-8 border-b border-slate-800">
              {WHOLE_CREW.map(([who, what]) => (
                <div key={who} className="grid gap-1 border-t border-slate-800 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
                  <dt className="font-semibold text-white">{who}</dt>
                  <dd className="text-slate-300">{what}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="self-start rounded-2xl border border-amber-500 bg-slate-900 p-6 shadow-2xl shadow-black/40 sm:p-8">
            <p className="text-lg font-bold text-white">{PLAN_NAME}</p>
            <p className="mt-3 text-5xl font-extrabold text-white">{planPriceLabel()}</p>
            <p className="mt-1 text-sm text-slate-300">CAD / month{plusTax()}</p>
            <div className="mt-5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-100" data-testid="price-anchor">
              <p className="font-bold text-white">It pays for itself with one catch a month.</p>
              <p className="mt-1">One change order you would otherwise have eaten usually covers it. So does {ANCHOR_MINUTES} minutes a week of time that would have gone unbilled at ${ANCHOR_RATE}/hr.</p>
            </div>
            <TrialCta placement="home-pricing" className={`${BTN_PRIMARY} mt-6 w-full`}>Start free trial</TrialCta>
            <p className="mt-3 text-center text-sm text-slate-300">7 days free. No credit card. Cancel any time.</p>
            <Link href="/pricing" className="mt-3 flex min-h-[48px] items-center justify-center font-semibold text-amber-300 hover:text-amber-200">See what is included</Link>
          </div>
        </section>

        <section className="border-t border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-16 sm:py-24`}>
            <h2 className={`${H} text-4xl text-white sm:text-5xl`}>Questions contractors ask first</h2>
            <FaqList items={FAQ} />
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <TrialCta placement="home-faq" className={`${BTN_PRIMARY} text-base`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></TrialCta>
              <Link href="/free-calculators" className={`${BTN_GHOST} text-base`}>Price a job free first</Link>
            </div>
          </div>
        </section>
        <MobileCta />
      </main>
      <JsonLd data={{ '@type': 'SoftwareApplication', name: PLAN_NAME, url: 'https://scopeiron.ca', applicationCategory: 'BusinessApplication', operatingSystem: 'Web, Android, iOS', description: 'Estimating, signed proposals, change orders, progress billing and job costing for Canadian electrical, plumbing, HVAC and general carpenter contractors across Canada.', offers: { '@type': 'Offer', price: PLAN_PRICE_MONTHLY_CAD, priceCurrency: 'CAD' } }} />
      <SiteFooter />
    </SiteShell>
  );
}

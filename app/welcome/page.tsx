import Link from 'next/link';
import { ArrowRight, Play } from 'lucide-react';
import { BuiltBy } from '@/components/marketing/built-by';
import { EstimateSpeedVideo } from '@/components/marketing/EstimateSpeedVideo';
import { FaqList } from '@/components/marketing/faq-list';
import { JsonLd } from '@/components/marketing/json-ld';
import LeakCalculator from '@/components/marketing/leak-calculator';
import { HoldbackLedger, ProposalSigned } from '@/components/marketing/product-visuals';
import QuoteBuilder from '@/components/marketing/quote-builder';
import { SCREENS, Screen } from '@/components/marketing/screen';
import { pageMeta } from '@/components/marketing/seo';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { Testimonials } from '@/components/marketing/testimonials';
import { Trust } from '@/components/marketing/trust';
import { BTN_GHOST, BTN_PRIMARY, H, WRAP } from '@/components/marketing/ui';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { CALCULATORS } from '@/lib/calc/registry';
import { CORE_TRADES } from '@/lib/core-trades';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import { env } from '@/lib/env';
import { getTemplate } from '@/components/marketing/job-templates';
import { PLAN_NAME, PLAN_PRICE_MONTHLY_CAD, WHOLE_CREW, planPriceLabel } from '@/lib/plan';

export const metadata = pageMeta({
  title: 'Scope Iron Pro: quotes, signed extras and progress billing for trades',
  description: 'For Canadian electrical, plumbing, HVAC and carpentry contractors: price the job, get it signed on a phone, bill the extras, and collect with holdback and tax worked out. Build a quote free, no signup.',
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
  ['Calculators', 'Voltage drop, conductor size, conduit fill and more, free to anyone'],
];

const FAQ = [
  ['Who is it for?', 'Canadian electrical, plumbing, HVAC and general carpentry contractors. Electrical is the deepest today, with the most calculators and priced parts. Plumbing, HVAC and carpentry have priced starter jobs and fewer calculators.'],
  ['Is the live demo really free?', 'Yes. The demo and the calculators need no account, and nothing you enter is saved unless you ask for it by email.'],
  ['Where do the prices come from?', `They are dated baselines (${COSTBOOK_AS_OF}) checked against public retailer and guide prices and adjusted by region. Treat them as a starting point and confirm with your supplier. Save your own price and it replaces ours.`],
  ['Does it handle Canadian tax and holdback?', 'GST, HST, PST and QST are set by province. Progress billing takes the holdback percentage you set for the contract. Check the rule for your province and contract.'],
  ['What happens after the trial?', 'You get 7 days free with no credit card. If you do not subscribe, nothing is charged and your records can still be read and downloaded.'],
] as const;

export default function WelcomePage() {
  return (
    <SiteShell>
      <SiteHeader />
      <main>
        <section className="relative overflow-hidden border-b border-slate-800">
          <div className="tq-grid-bg absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" aria-hidden />
          <div className={`${WRAP} relative grid gap-10 py-10 sm:py-16 lg:grid-cols-[1fr_minmax(0,34rem)] lg:gap-14 lg:py-20`}>
            <div className="lg:sticky lg:top-24 lg:self-start lg:pt-6">
              <h1 className={`${H} text-[3.1rem] text-white sm:text-7xl lg:text-[4.6rem]`}>Never do the extra work for free again.</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-200">
                Quote the job, get it signed on a phone, price the extras, and bill with holdback and tax worked out. For electrical, plumbing, HVAC and general carpentry contractors in every province.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link href="/signup" className={`${BTN_PRIMARY} text-base`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></Link>
                <Link href="/demo" className={`${BTN_GHOST} text-base`}><Play className="h-4 w-4 text-amber-400" aria-hidden /> Try the live demo</Link>
              </div>
              <p className="mt-4 text-sm text-slate-300">7 days free, no credit card. Then {planPriceLabel()} CAD a month for your whole company.</p>
              <p className="mt-6 max-w-xl text-slate-300">
                Electrical contractor in Saskatchewan or Alberta? <Link href="/electrical" className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200">See service upgrade, panel and EV charger prices for your province</Link>.
              </p>
            </div>
            <div className="min-w-0">
              <QuoteBuilder compact />
            </div>
          </div>
        </section>

        <section className="border-b border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-14 sm:py-20`}>
            <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>Built for your trade, priced for your province.</h2>
            <p className="mt-4 max-w-2xl text-lg text-slate-300">Pick a job and try it now. Labour, material prices and sales tax start from your province, from BC to Newfoundland and the territories, and you can change every number.</p>
            <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {CORE_TRADES.map((t) => (
                <div key={t.id} className="border-t-2 border-amber-500 pt-4">
                  <h3 className="text-xl font-bold text-white">{t.name}</h3>
                  <ul className="mt-2">
                    {JOB_PAGES.filter((j) => getTemplate(j.templateId).trade === t.id).map((j) => (
                      <li key={j.slug}>
                        <Link href={`/free-calculators/${j.slug}`} className="inline-flex min-h-[48px] items-center gap-2 text-slate-200 hover:text-amber-200 lg:min-h-[2.25rem]">
                          {getTemplate(j.templateId).name} <ArrowRight className="h-4 w-4 shrink-0 text-amber-400" aria-hidden />
                        </Link>
                      </li>
                    ))}
                    <li>
                      <Link href={`/tools#trade-${t.id}`} className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-[2.25rem]">
                        {CALCULATORS.filter((c) => c.trade === t.id).length} sizing calculators
                      </Link>
                    </li>
                  </ul>
                </div>
              ))}
            </div>
            <Link href="/free-calculators" className="mt-8 inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200">See every free calculator</Link>
          </div>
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

        <section className={`${WRAP} grid items-center gap-10 py-16 sm:py-24 lg:grid-cols-[1fr_22rem] lg:gap-16`}>
          <div>
            <h2 className={`${H} max-w-2xl text-4xl text-white sm:text-5xl`}>The crew side is in there too, for when you need it.</h2>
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

        <Trust email={env.supportEmail()} />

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
            <p className="mt-1 text-sm text-slate-300">CAD / month for your whole company</p>
            <Link href="/signup" className={`${BTN_PRIMARY} mt-6 w-full`}>Start free trial</Link>
            <p className="mt-3 text-center text-sm text-slate-300">7 days free. No credit card. Cancel any time.</p>
            <Link href="/pricing" className="mt-3 flex min-h-[48px] items-center justify-center font-semibold text-amber-300 hover:text-amber-200">See what is included</Link>
          </div>
        </section>

        <section className="border-t border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} grid gap-x-16 py-16 sm:py-24 lg:grid-cols-[22rem_1fr]`}>
            <h2 className={`${H} text-4xl text-white sm:text-5xl`}>Questions contractors ask first</h2>
            <div className="lg:-mt-10"><FaqList items={FAQ} /></div>
            <div className="mt-10 lg:col-start-2 flex flex-col gap-3 sm:flex-row">
              <Link href="/signup" className={`${BTN_PRIMARY} text-base`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              <Link href="/free-calculators" className={`${BTN_GHOST} text-base`}>Price a job free first</Link>
            </div>
          </div>
        </section>
      </main>
      <JsonLd data={{ '@type': 'SoftwareApplication', name: PLAN_NAME, url: 'https://scopeiron.ca', applicationCategory: 'BusinessApplication', operatingSystem: 'Web, Android, iOS', offers: { '@type': 'Offer', price: PLAN_PRICE_MONTHLY_CAD, priceCurrency: 'CAD' } }} />
      <SiteFooter />
    </SiteShell>
  );
}

import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { MobileCta } from '@/components/marketing/mobile-cta';
import { BuiltBy } from '@/components/marketing/built-by';
import { FaqList } from '@/components/marketing/faq-list';
import { getTemplate } from '@/components/marketing/job-templates';
import { TEMPLATE_ICONS } from '@/components/marketing/template-icons';
import { buildQuote } from '@/components/marketing/quote-math';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { BTN_GHOST, BTN_PRIMARY, H, WRAP, money0 } from '@/components/marketing/ui';
import { SupportEmailLink } from '@/components/support-contact';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import { FOUNDING_OFFER, PLAN_FEATURES, PLAN_NAME, WHOLE_CREW, foundingPriceLabel, planPriceLabel, plusTax, salesTaxAdded } from '@/lib/plan';
import { TrialCta } from '@/components/marketing/trial-cta';

const ROLES = [
  {
    role: 'The estimator',
    pain: 'The bid is in a spreadsheet, the proposal is retyped from it, and nobody is sure the connectors, breakers and ground rods all made it in.',
    fix: 'The takeoff lists the small parts and labour hours for you. The proposal comes from the same record, with your markup already in it.',
  },
  {
    role: 'The office',
    pain: 'Timecards are on paper, change orders are in someone’s inbox, and a sub’s WCB clearance ran out last month.',
    fix: 'Timecards, signed change orders and progress draws sit together on the job, ready for billing day. You get an alert before a sub’s WCB clearance or insurance runs out.',
  },
  {
    role: 'The field crew',
    pain: 'The app was made for a desk. The buttons are tiny, the screen washes out in the sun, and the gloves stay on.',
    fix: 'Big 48px touch targets and high-contrast screens for daily logs, timecards, lockout permits and tailgate meetings.',
  },
];

const COMPARE = [
  ['Built for electrical, plumbing, HVAC and general carpenter contractors', 'yes', 'general contractors first', 'no'],
  ['Lockout permits, tailgate and cable-testing logs included', 'yes', 'add-on / custom', 'no'],
  ['WCB and insurance tracking for subs', 'yes', 'varies', 'manual'],
  ['Flat monthly price in CAD', 'yes', 'priced on construction volume', 'free, but costs you hours'],
  ['Running the same day, no implementation project', 'yes', 'weeks of setup', 'yes'],
  ['Works with gloves, in sunlight, on any phone', 'yes', 'partly', 'no'],
];

const FAQ: [q: string, a: string][] = [
  ['When do I pay?', 'Every account starts with a 7-day free trial and no credit card. Subscribe from Billing when you are ready. If you don’t, your records stay readable.'],
  ['How many people can use it?', 'As many as your company needs. The price is for the company, not per person. Invite your crew from Settings and give each person a role.'],
  ['How do I cancel?', 'From Billing, any time, with no call. You keep access to the end of the month you paid for, and your records can still be read and downloaded after that.'],
  ['Is there a setup fee, a contract or a yearly plan?', salesTaxAdded() ? 'No. It is one monthly price. Sales tax for your province is added at checkout.' : 'No. It is one monthly price, and no sales tax is added to it.'],
  ['Is it only for electricians?', 'No. It is for electrical, plumbing, HVAC and general carpenter contractors. Each trade gets 10 calculators priced for your province and city, plus the same estimates, signed proposals, billing and job costing.'],
  ['Is it built for Canada?', 'Yes. Prices are in Canadian dollars, tax follows the province, and progress billing carries holdback on every draw. Safety records are filled in inside the app, and WCB clearance dates for your subs are tracked.'],
  ['Why not just use Procore or another big platform?', 'They are excellent for large general contractors, and priced and built for them. Scope Iron Pro has one flat monthly price and the records electrical, plumbing, HVAC and general carpenter crews fill in every day.'],
  ['Does it work on phones and tablets?', 'Yes. Crews can fill in lockout permits, timecards, tailgate meetings and safety checks on iPhone, Android or any browser. Estimators can also build estimate lines by voice.'],
  ['Is there an AI assistant?', 'Yes. Ask it Canadian code and construction questions. It searches current sources and cites them, and it can look things up in your own company’s records.'],
];

function Cell({ v }: { v: string }) {
  if (v === 'yes') return <span className="font-bold text-amber-400">✓ Yes</span>;
  if (v === 'no') return <span className="text-slate-400">✕ No</span>;
  return <span className="text-slate-400">{v}</span>;
}

/** `supportEmail` comes from the server (env.supportEmail()); without one the support line is left out. */
export default function PricingView({ supportEmail }: { supportEmail?: string }) {
  // The same defaults the linked calculators open on, so the two always show the same price
  const jobs = JOB_PAGES.map((page) => {
    const template = getTemplate(page.templateId);
    return { page, template, quote: buildQuote({ templateId: template.id, region: template.defaultRegion, markupPct: template.defaultMarkup }) };
  });

  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content">
        {/* Hero and price */}
        <section className="relative overflow-hidden border-b border-slate-800">
          <div className="tq-grid-bg absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" aria-hidden />
          <div className={`${WRAP} relative grid gap-10 py-12 sm:py-16 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-14 lg:py-20`}>
            <div className="lg:pt-6">
              <h1 className={`${H} text-[3.1rem] text-white sm:text-7xl`}>
                Quote, bill and track trade work for <span className="text-amber-400">one flat price.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
                Scope Iron Pro (SIP) prices electrical, plumbing, HVAC and general carpenter work from Canadian costs — 10 calculators per trade, priced for every province and territory. Your client signs on a phone, you bill with holdback, and you see the margin while the job is still running.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link href="/demo" className={`${BTN_GHOST} text-base`}>Try the live demo</Link>
                <a href="#compare" className={`${BTN_GHOST} text-base`}>Compare your options</a>
              </div>
              <p className="mt-4 text-sm text-slate-400">The demo needs no signup. Works on Windows, Android and iPhone.</p>
            </div>
            <div id="pricing" className="scroll-mt-24 self-start overflow-hidden rounded-2xl border border-amber-500 bg-slate-900 shadow-2xl shadow-black/40">
              <div className="tq-hazard h-1.5" aria-hidden />
              <div className="p-6 sm:p-8">
                <h2 className="text-lg font-bold text-white">{PLAN_NAME}</h2>
                <p className="mt-3 text-6xl font-extrabold text-white">{planPriceLabel()}</p>
                <p className="mt-1 text-sm text-slate-400">CAD / month{plusTax()}</p>
                <p className="mt-4 text-slate-200">One price for the company, not per person. Every module is included.</p>
                <TrialCta placement="pricing-card" className={`${BTN_PRIMARY} mt-6 w-full`}>
                  Start my 7-day free trial <ArrowRight className="h-4 w-4" aria-hidden />
                </TrialCta>
                <p className="mt-3 text-center text-sm font-semibold text-slate-300">7 days free. No credit card.</p>
                {FOUNDING_OFFER.enabled && (
                  <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
                    Founding offer for the first {FOUNDING_OFFER.spots} companies: {foundingPriceLabel()} CAD / month{plusTax()} locked for {FOUNDING_OFFER.priceLockMonths} months, with a {FOUNDING_OFFER.guaranteeDays}-day money-back guarantee. <Link href="/founding" className="font-semibold underline">Apply here</Link>.
                  </p>
                )}
                <Link href="/settings/billing" className="mt-3 flex min-h-[48px] items-center justify-center text-sm font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0">
                  Already have an account? Go to Billing
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Jobs */}
        <section className="border-b border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-16 sm:py-20`}>
            <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>Common jobs, ready to price.</h2>
            <p className="mt-4 max-w-2xl text-lg text-slate-400">Each one comes with its material list, labour hours, markup and tax. These are sample quotes. Open one to change the size, province or rate.</p>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {jobs.map(({ page, template, quote }) => {
                const Icon = TEMPLATE_ICONS[template.icon];
                return (
                  <li key={page.slug}>
                    <Link href={`/free-calculators/${page.slug}`} className="flex h-full flex-col rounded-2xl border border-slate-800 bg-slate-900 p-5 transition-colors hover:border-amber-500/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
                      <Icon className="h-6 w-6 text-amber-400" aria-hidden />
                      <span className="mt-4 font-bold text-white">{template.name}</span>
                      <span className="mt-1 text-sm text-slate-400">{quote.size} {template.scale.unit}, about {Math.max(1, Math.round(quote.totals.labourHours))} labour hours, {quote.markupPct}% markup</span>
                      <span className="mt-auto pt-5 text-3xl font-extrabold tabular-nums text-white">{money0(quote.totals.total)}</span>
                      <span className="text-xs text-slate-400">to the client, with tax, {quote.regionName}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 text-xs text-slate-400">Sample quotes from the {COSTBOOK_AS_OF} cost book, not customer jobs. Permit, inspection and utility fees are extra. Confirm prices with your supplier.</p>
          </div>
        </section>

        <BuiltBy />

        {/* What is included */}
        <section className={`${WRAP} py-16 sm:py-24`}>
          <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>One plan. Every module. Your whole crew.</h2>
          <dl className="mt-8 border-b border-slate-800">
            {WHOLE_CREW.map(([who, what]) => (
              <div key={who} className="grid gap-1 border-t border-slate-800 py-4 sm:grid-cols-[18rem_1fr] sm:gap-6">
                <dt className="font-semibold text-white">{who}</dt>
                <dd className="text-slate-300">{what}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-10 grid gap-x-10 gap-y-3 text-slate-300 sm:grid-cols-2">
            {PLAN_FEATURES.map((f) => (
              <li key={f} className="flex gap-3"><Check className="mt-1 h-4 w-4 shrink-0 text-amber-400" aria-hidden /><span>{f}</span></li>
            ))}
          </ul>
        </section>

        {/* Roles */}
        <section className="border-y border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-16 sm:py-24`}>
            <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>What changes for each person on the job.</h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              {ROLES.map((r) => (
                <div key={r.role} className="border-t-2 border-amber-500 pt-5">
                  <h3 className="text-xl font-bold text-white">{r.role}</h3>
                  <p className="mt-3 text-slate-400">{r.pain}</p>
                  <p className="mt-4 text-slate-100">{r.fix}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Comparison */}
        <section id="compare" className={`${WRAP} scroll-mt-20 py-16 sm:py-24`}>
          <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>Built for the trades, not adapted to them.</h2>
          <p className="mt-4 max-w-2xl text-lg text-slate-400">The big construction platforms are made for general contractors and priced on construction volume. Spreadsheets are free until they cost you a bid. Scope Iron Pro sits in between.</p>
          <div className="mt-10 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400">
                  <th scope="col" className="p-4"><span className="sr-only">Feature</span></th>
                  <th scope="col" className="p-4 text-amber-400">Scope Iron Pro</th>
                  <th scope="col" className="p-4">Enterprise suites</th>
                  <th scope="col" className="p-4">Spreadsheets and paper</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {COMPARE.map(([f, a, b, c]) => (
                  <tr key={f}>
                    <th scope="row" className="p-4 font-medium text-white">{f}</th>
                    <td className="bg-amber-500/5 p-4"><Cell v={a} /></td>
                    <td className="p-4"><Cell v={b} /></td>
                    <td className="p-4"><Cell v={c} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Questions */}
        <section className="border-t border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-16 sm:py-24`}>
            <h2 className={`${H} text-4xl text-white sm:text-5xl`}>Questions</h2>
            <FaqList items={FAQ} />
            {supportEmail && (
              <p className="mt-8 flex flex-wrap items-center gap-x-2 text-sm text-slate-400">
                {'Questions before you start? Email '}
                <SupportEmailLink email={supportEmail} subject="Scope Iron Pro question" />
              </p>
            )}
            <TrialCta placement="pricing-final" className={`${BTN_PRIMARY} mt-8 w-full text-base sm:w-auto`}>
              Start my 7-day free trial <ArrowRight className="h-4 w-4" aria-hidden />
            </TrialCta>
            <p className="mt-3 text-sm text-slate-400">No credit card. {planPriceLabel()} CAD / month{plusTax()} if you stay.</p>
          </div>
        </section>
        <MobileCta />
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

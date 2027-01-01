import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { FaqList } from '@/components/marketing/faq-list';
import { BreadcrumbJsonLd } from '@/components/marketing/json-ld';
import { getTemplate } from '@/components/marketing/job-templates';
import { MobileCta } from '@/components/marketing/mobile-cta';
import QuoteBuilder from '@/components/marketing/quote-builder';
import { buildQuote } from '@/components/marketing/quote-math';
import { SCREENS, Screen } from '@/components/marketing/screen';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { BTN_GHOST, BTN_PRIMARY, H, WRAP, money0 } from '@/components/marketing/ui';
import { calculatorsForGroup, type CalcTradeGroup } from '@/lib/calc/registry';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import { planPriceLabel, planPriceMonthly, plusTax } from '@/lib/plan';
import { TrialCta } from './trial-cta';

/**
 * The Canada-wide hero page for one trade. Electrical has its own
 * page at /electrical (it came first); plumbing, HVAC and general carpenter
 * share this one so the four trades carry the same offer, the same dated
 * sample prices from the cost engine, and the same trial terms. Every figure
 * is worked out live from buildQuote — nothing here is a typed-in price.
 */
export interface TradePageConfig {
  slug: string;
  /** Trade on the job templates, which also decides how the province taxes the job. */
  templateTrade: 'plumbing' | 'hvac' | 'carpentry';
  calcGroup: CalcTradeGroup;
  label: string;
  audience: string;
  heading: string;
  intro: string;
  demoJob: string;
  faqs: [q: string, a: string][];
}

export const TRADE_PAGES: readonly TradePageConfig[] = [
  {
    slug: 'plumbing',
    templateTrade: 'plumbing',
    calcGroup: 'plumbing',
    label: 'Plumbing',
    audience: 'plumbing contractors',
    heading: 'Price plumbing work across Canada.',
    intro: 'Set the job, the province and your markup. You get the parts, the labour and the price to your client. Then send it for a signature, bill the extras and collect.',
    demoJob: 'water-heater',
    faqs: [
      ['Does it work in my province?', 'Yes. Material prices, labour rates and sales tax are set for every province and territory. Pick yours in the calculator. The Saskatchewan and Alberta prices on this page are samples.'],
      ['Why are the Saskatchewan and Alberta sample prices different?', 'Material prices, labour rates and tax are set by region in the calculator, so the same job totals differently in each province. Check the tax treatment for your own work with your accountant.'],
      ['Are permits included?', 'No. Permit and inspection fees change by place and job, so add them as their own lines.'],
      ['Is tankless just a swap for a tank?', 'Usually not. The water heater calculator prices the heater, a valve and the copper to connect it. Venting and any gas line upgrade go on top before you send the quote.'],
      ['Can I use my own prices?', 'Yes. In the app, a price you save replaces ours on your estimates.'],
    ],
  },
  {
    slug: 'hvac',
    templateTrade: 'hvac',
    calcGroup: 'hvac',
    label: 'HVAC',
    audience: 'HVAC contractors',
    heading: 'Price HVAC work across Canada.',
    intro: 'Size the equipment, set the province and your markup. You get the parts, the labour and the price to your client. Then send it for a signature, bill the extras and collect.',
    demoJob: 'furnace-replacement',
    faqs: [
      ['Does it work in my province?', 'Yes. Material prices, labour rates and sales tax are set for every province and territory. Pick yours in the calculator. The Saskatchewan and Alberta prices on this page are samples.'],
      ['Why are the Saskatchewan and Alberta sample prices different?', 'Material prices, labour rates and tax are set by region in the calculator, so the same job totals differently in each province. Check the tax treatment for your own work with your accountant.'],
      ['What size of furnace should I quote?', 'Size it from a heat loss, not from the old nameplate. Many older furnaces are bigger than the house needs. The furnace sizing calculator gives you a starting point.'],
      ['Are permits included?', 'No. Permit and inspection fees change by place and job, so add them as their own lines.'],
      ['Can I use my own prices?', 'Yes. In the app, a price you save replaces ours on your estimates.'],
    ],
  },
  {
    slug: 'general-carpenter',
    templateTrade: 'carpentry',
    calcGroup: 'general',
    label: 'General Carpenter',
    audience: 'general carpenter contractors',
    heading: 'Price carpentry work across Canada.',
    intro: 'Set the floor area, the province and your markup. You get the materials, the labour and the price to your client. Then send it for a signature, bill the extras and collect.',
    demoJob: 'basement-finish',
    faqs: [
      ['Does it work in my province?', 'Yes. Material prices, labour rates and sales tax are set for every province and territory. Pick yours in the calculator. The Saskatchewan and Alberta prices on this page are samples.'],
      ['Why are the Saskatchewan and Alberta sample prices different?', 'Material prices, labour rates and tax are set by region in the calculator, so the same job totals differently in each province. Check the tax treatment for your own work with your accountant.'],
      ['Can I use this price per square foot on any basement?', 'Only as a first look. The basement calculator assumes an open layout with no bathroom. Add rooms, doors and plumbing as separate lines once you have walked the job.'],
      ['Are permits included?', 'No. Permit and inspection fees change by place and job, so add them as their own lines.'],
      ['Can I use my own prices?', 'Yes. In the app, a price you save replaces ours on your estimates.'],
    ],
  },
];

/** Every trade hero page, electrical included, for cross-linking. */
export const TRADE_LINKS = [
  { slug: 'electrical', label: 'Electrical' },
  ...TRADE_PAGES.map((t) => ({ slug: t.slug, label: t.label })),
] as const;

const inline = 'font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200';

export function TradePage({ config }: { config: TradePageConfig }) {
  const price = (templateId: string, region: string) => buildQuote({ templateId, region, markupPct: 20 }).totals;
  const jobs = JOB_PAGES.filter((p) => getTemplate(p.templateId).trade === config.templateTrade).map((page) => ({
    page,
    t: getTemplate(page.templateId),
    sk: price(page.templateId, 'SK'),
    ab: price(page.templateId, 'AB'),
  }));
  const calculators = calculatorsForGroup(config.calcGroup);
  const others = TRADE_LINKS.filter((t) => t.slug !== config.slug);

  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content">
        <section className="border-b border-slate-800">
          <div className={`${WRAP} grid gap-10 py-10 sm:py-16 lg:grid-cols-[1fr_minmax(0,34rem)] lg:gap-14 lg:py-20`}>
            <div className="lg:self-start lg:pt-6">
              <h1 className={`${H} text-[3.1rem] text-white sm:text-7xl`}>{config.heading}</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-200">{config.intro}</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <TrialCta placement={`${config.slug}-hero`} className={`${BTN_PRIMARY} text-base`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></TrialCta>
                <Link href={`/demo?job=${config.demoJob}&region=SK`} className={`${BTN_GHOST} text-base`}>Try the live demo</Link>
              </div>
              <p className="mt-4 text-sm text-slate-300">7 days free, no credit card. Then {planPriceMonthly()} for the whole crew if you subscribe.</p>
              <p className="mt-4 text-sm text-slate-300">
                Built for {config.audience} across Canada. {calculators.length} free {config.label.toLowerCase()} calculators, no signup.
              </p>
            </div>
            <div className="min-w-0"><QuoteBuilder compact initialTemplate={jobs[0]?.t.id} /></div>
          </div>
        </section>

        <section className={`${WRAP} py-16 sm:py-24`}>
          <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>The same job, in two sample provinces.</h2>
          <p className="mt-4 max-w-2xl text-lg text-slate-300">Sample prices to the client with tax, at 20% markup, from the Saskatchewan and Alberta baseline reference prices. Open one to pick your own province or change the size, rate or parts.</p>
          <ul className="mt-10 divide-y divide-slate-800 border-y border-slate-800">
            {jobs.map(({ page, t, sk, ab }) => (
              <li key={page.slug}>
                <Link href={`/free-calculators/${page.slug}`} className="grid grid-cols-2 items-center gap-x-6 gap-y-1 py-4 hover:bg-slate-900 sm:grid-cols-[1fr_11rem_11rem] sm:px-3">
                  <span className="col-span-2 sm:col-span-1">
                    <span className="block text-lg font-bold text-white underline decoration-slate-600 underline-offset-4">{t.name}</span>
                    <span className="text-sm text-slate-300">{t.scale.default} {t.scale.unit}, about {Math.max(1, Math.round(sk.labourHours))} labour hours</span>
                  </span>
                  <span><span className="block text-xs text-slate-400">Saskatchewan</span><span className="text-2xl font-extrabold tabular-nums text-white">{money0(sk.total)}</span></span>
                  <span><span className="block text-xs text-slate-400">Alberta</span><span className="text-2xl font-extrabold tabular-nums text-white">{money0(ab.total)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-400">Worked out from the {COSTBOOK_AS_OF} cost book, not from customer jobs. Permit, inspection and utility fees are extra. Confirm with your supplier.</p>
          <p className="mt-8 text-slate-300">
            Get paid: <Link href="/free-calculators/holdback" className={inline}>holdback calculator</Link>,{' '}
            <Link href="/free-calculators/progress-billing-change-order" className={inline}>progress billing and change orders</Link>,{' '}
            <Link href="/pricing" className={inline}>one flat price for the whole crew</Link>.
          </p>
        </section>

        <section className="border-y border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-16 sm:py-24`}>
            <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>{calculators.length} free {config.label.toLowerCase()} calculators.</h2>
            <p className="mt-4 max-w-2xl text-lg text-slate-300">Size the work first, then price the takeoff for your province. No account, nothing saved. Inside Scope Iron Pro each one adds its takeoff to a real estimate.</p>
            <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {calculators.map((c) => (
                <li key={c.id}>
                  <Link href={`/tools/${c.id}`} className="flex h-full min-h-[48px] flex-col rounded-xl border border-slate-800 bg-slate-950 p-4 hover:border-amber-500/60">
                    <span className="font-semibold text-white">{c.name}</span>
                    <span className="mt-1 text-sm text-slate-400">{c.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={`${WRAP} grid items-center gap-10 py-16 sm:py-24 lg:grid-cols-[1fr_19rem] lg:gap-16`}>
          <div>
            <h2 className={`${H} max-w-2xl text-4xl text-white sm:text-5xl`}>Send it from the job site. Get it signed on a phone.</h2>
            <p className="mt-5 max-w-xl text-lg text-slate-300">The quote you build becomes a proposal. Once your client signs, the job, the extras and the invoices carry on from the same record.</p>
            <TrialCta placement={`${config.slug}-final`} className={`${BTN_PRIMARY} mt-6 text-base`}>Start my 7-day free trial <ArrowRight className="h-4 w-4" aria-hidden /></TrialCta>
            <p className="mt-3 text-sm text-slate-300">No credit card. {planPriceLabel()} CAD / month{plusTax()} if you stay, for the whole crew.</p>
          </div>
          <Screen {...SCREENS.signed} phone />
        </section>

        <section className="border-t border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} py-16 sm:py-24`}>
            <h2 className={`${H} text-4xl text-white sm:text-5xl`}>Questions {config.audience} ask</h2>
            <FaqList items={config.faqs} />
            <p className="mt-10 text-slate-300">
              Other trades: {others.map((t, i) => (
                <span key={t.slug}>{i > 0 && ', '}<Link href={`/${t.slug}`} className={inline}>{t.label}</Link></span>
              ))}.
            </p>
          </div>
        </section>
        <MobileCta />
      </main>
      <BreadcrumbJsonLd items={[{ name: 'Scope Iron Pro', path: '/' }, { name: `${config.label} contractors`, path: `/${config.slug}` }]} />
      <SiteFooter />
    </SiteShell>
  );
}

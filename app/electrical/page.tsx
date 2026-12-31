import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { FaqList } from '@/components/marketing/faq-list';
import { getTemplate } from '@/components/marketing/job-templates';
import QuoteBuilder from '@/components/marketing/quote-builder';
import { buildQuote } from '@/components/marketing/quote-math';
import { SCREENS, Screen } from '@/components/marketing/screen';
import { pageMeta } from '@/components/marketing/seo';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { BTN_GHOST, BTN_PRIMARY, H, WRAP, money0 } from '@/components/marketing/ui';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import { planPriceLabel } from '@/lib/plan';
import { TrialCta } from '@/components/marketing/trial-cta';

export const metadata = pageMeta({
  title: 'Electrical estimating software for contractors across Canada',
  description: 'Price service upgrades, panel changes, EV chargers and pot lights in any province or territory, then send a proposal your client signs on a phone. Free calculators, no signup.',
  path: '/electrical',
});

const CODE_TOOLS = [
  ['voltage-drop', 'voltage drop'],
  ['conductor-size', 'conductor size'],
  ['conduit-fill', 'conduit fill'],
  ['dwelling-load', 'dwelling load'],
] as const;

const FAQ = [
  ['Does it work in my province?', 'Yes. Material prices, labour rates and sales tax are set for every province and territory. Pick yours in the calculator. The Saskatchewan and Alberta prices on this page are samples.'],
  ['Why are the Saskatchewan and Alberta sample prices different?', 'Material prices, labour rates and tax are set by region. In Saskatchewan the contractor charges 5% GST and 6% PST on the whole price. Alberta has GST only. Check with your accountant for your own work.'],
  ['Are permits included?', 'No. Permit, inspection and utility fees change by place and job, so add them as their own lines.'],
  ['Does it check the electrical code?', 'The calculators help you size the work. They do not replace the current code book, your inspector or your own judgement.'],
  ['Can I use my own prices?', 'Yes. In the app, a price you save replaces ours on your estimates.'],
] as const;

const inline = 'font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200';

export default function ElectricalPage() {
  const price = (templateId: string, region: string) => buildQuote({ templateId, region, markupPct: 20 }).totals;
  const jobs = JOB_PAGES.filter((p) => getTemplate(p.templateId).trade === 'electrical').map((page) => ({
    page,
    t: getTemplate(page.templateId),
    sk: price(page.templateId, 'SK'),
    ab: price(page.templateId, 'AB'),
  }));
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content">
        <section className="border-b border-slate-800">
          <div className={`${WRAP} grid gap-10 py-10 sm:py-16 lg:grid-cols-[1fr_minmax(0,34rem)] lg:gap-14 lg:py-20`}>
            <div className="lg:self-start lg:pt-6">
              <h1 className={`${H} text-[3.1rem] text-white sm:text-7xl`}>Price electrical work across Canada.</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-200">Set the run, the province and your markup. You get the parts, the labour and the price to your client. Then send it for a signature, bill the extras and collect.</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <TrialCta placement="electrical-hero" href="/signup?trade=electrical" className={`${BTN_PRIMARY} text-base`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></TrialCta>
                <Link href="/demo?job=service-200a&region=SK" className={`${BTN_GHOST} text-base`}>Try the live demo</Link>
              </div>
              <p className="mt-4 text-sm text-slate-300">7 days free, no credit card. Then {planPriceLabel()} CAD a month for the whole crew if you subscribe.</p>
            </div>
            <div className="min-w-0"><QuoteBuilder compact /></div>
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
            Size the work: {CODE_TOOLS.map(([id, name], i) => <span key={id}>{i > 0 && ', '}<Link href={`/tools/${id}`} className={inline}>{name}</Link></span>)}. Get paid: <Link href="/free-calculators/holdback" className={inline}>holdback calculator</Link>.
          </p>
        </section>

        <section className="border-y border-slate-800 bg-slate-900/40">
          <div className={`${WRAP} grid items-center gap-10 py-16 sm:py-24 lg:grid-cols-[1fr_19rem] lg:gap-16`}>
            <div>
              <h2 className={`${H} max-w-2xl text-4xl text-white sm:text-5xl`}>Send it from the job site. Get it signed on a phone.</h2>
              <p className="mt-5 max-w-xl text-lg text-slate-300">The quote you build becomes a proposal. Once your client signs, the job, the extras and the invoices carry on from the same record.</p>
            </div>
            <Screen {...SCREENS.signed} phone />
          </div>
        </section>

        <section className={`${WRAP} py-16 sm:py-24`}>
          <h2 className={`${H} text-4xl text-white sm:text-5xl`}>Questions electricians ask</h2>
          <FaqList items={FAQ} />
        </section>
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

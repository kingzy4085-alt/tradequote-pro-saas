import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { getTemplate } from '@/components/marketing/job-templates';
import QuoteBuilder from '@/components/marketing/quote-builder';
import { buildQuote } from '@/components/marketing/quote-math';
import { pageMeta } from '@/components/marketing/seo';
import Faq from '@/components/marketing/faq';
import { BreadcrumbJsonLd } from '@/components/marketing/json-ld';
import { planPriceLabel } from '@/lib/plan';
import { BTN_PRIMARY, H, WRAP, money0 } from '@/components/marketing/ui';
import { COSTBOOK_AS_OF } from '@/lib/costbook';
import { JOB_PAGES, MONEY_PAGES } from '../../jobs';
import { FIRST_BATCH_PAGES, cityPlacement, cityPriceBasis, getCityTradePage } from '../../cities';
import { PermitSection } from '../../permit-section';
import { TrialCta } from '@/components/marketing/trial-cta';

// Programmatic city x trade pages. Only the first batch renders; the rest of the matrix in
// cities.ts stays off until each page has its own hand-written intro. Like the job pages,
// this route needs no middleware change: /free-calculators/ is already a public prefix and
// a marketing prefix in middleware.ts, and robots.ts allows /free-calculators by prefix.
export const dynamicParams = false;

export function generateStaticParams() {
  return FIRST_BATCH_PAGES.map((p) => ({ slug: p.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const found = getCityTradePage(slug);
  return found ? pageMeta({ title: found.page.title, description: found.page.description, path: `/free-calculators/city/${found.page.slug}` }) : {};
}

const h2 = 'text-2xl font-bold text-white';

export default async function CityCalculatorPage({ params }: Props) {
  const { slug } = await params;
  const found = getCityTradePage(slug);
  if (!found) notFound();
  const { page, city, trade } = found;
  const job = JOB_PAGES.find((j) => j.slug === trade.jobSlug);
  if (!job) notFound();
  const template = getTemplate(job.templateId);
  // The example and the calculator both open on the city's costbook region, never on a typed-in local price.
  // The example sits in the questions, not above the calculator, so the live price stays on a phone's first screen.
  const example = buildQuote({ templateId: template.id, region: city.regionCode, markupPct: template.defaultMarkup });
  const scope = `${template.option ? `${template.option.choices.find((c) => c.id === template.option!.default)!.name}, ` : ''}${template.scale.default} ${template.scale.unit} (${template.scale.label.toLowerCase()})`;
  const placement = cityPlacement(page.slug);
  const tradeJobs = JOB_PAGES.filter((j) => getTemplate(j.templateId).trade === trade.templateTrade);
  const faqs = [
    {
      q: `How much does this job cost in ${city.name}?`,
      a: `At the starting settings, ${scope}, it prices at about ${money0(example.totals.beforeTax)} before tax, or ${money0(example.totals.total)} with tax, for about ${Math.round(example.totals.labourHours)} labour hours and ${template.defaultMarkup}% markup. It is a planning figure, not a quote.`,
    },
    {
      q: `Are these ${city.name} prices?`,
      a: `${cityPriceBasis(city)} Our reference cost book is dated ${COSTBOOK_AS_OF}. Put in your own labour rate and markup, and confirm materials with your supplier before you quote.`,
    },
    {
      q: 'Are permit and inspection fees included?',
      a: 'No. Permit and inspection fees change by place and job, so add them as their own lines on the quote.',
    },
    {
      q: 'Can I use my own prices?',
      a: 'Yes. In Scope Iron Pro, a price you save replaces the reference price on your estimates.',
    },
  ];
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content" className={`${WRAP} pb-10 pt-4 sm:py-14`}>
        <nav aria-label="Breadcrumb" className="text-sm text-slate-400">
          <Link href="/free-calculators" className="inline-flex min-h-[48px] items-center hover:text-white lg:min-h-0">Calculators</Link>
          <span aria-hidden className="mx-2">/</span>
          <Link href={`/${trade.tradeSlug}`} className="inline-flex min-h-[48px] items-center hover:text-white lg:min-h-0">{trade.label}</Link>
          <span aria-hidden className="mx-2">/</span>
          <span>{city.name}</span>
        </nav>
        <h1 className={`${H} mt-2 max-w-4xl text-4xl text-white sm:text-6xl`}>{page.heading}</h1>
        <p className="mt-3 max-w-2xl text-slate-300 sm:mt-4 sm:text-lg">{page.intro}</p>

        <div className="mt-6 grid items-start gap-10 sm:mt-10 lg:grid-cols-2">
          <QuoteBuilder initialTemplate={template.id} initialRegion={city.regionCode} locked />
          <div className="space-y-10">
            <PermitSection cityName={city.name} permit={page.permit} />
            <section>
              <h2 className={h2}>What changes the price</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-300">{job.priceFactors.map((f) => <li key={f}>{f}</li>)}</ul>
            </section>
            <section>
              <h2 className={h2}>What is not included</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-300">{job.leftOut.map((f) => <li key={f}>{f}</li>)}</ul>
            </section>
            <section>
              <h2 className={h2}>{trade.label} job calculators</h2>
              <ul className="mt-3 space-y-2">
                {tradeJobs.map((j) => (
                  <li key={j.slug}><Link href={`/free-calculators/${j.slug}`} className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0">{j.heading}</Link></li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className={h2}>Get paid for all of it</h2>
              <ul className="mt-3 space-y-2">
                {MONEY_PAGES.map((m) => (
                  <li key={m.slug}><Link href={`/free-calculators/${m.slug}`} className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0">{m.heading}</Link></li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        <section className="mt-14 flex flex-col items-start gap-4 rounded-2xl border border-amber-500/40 bg-slate-900 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xl font-bold text-white">Send this price as a proposal your client signs</p>
            <p className="mt-1 text-slate-400">Scope Iron Pro keeps the estimate, signature, extras and progress billing on one record. 7 days free, no credit card, then {planPriceLabel()} CAD a month for the whole crew if you subscribe.</p>
          </div>
          <TrialCta placement={placement} className={`${BTN_PRIMARY} shrink-0`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></TrialCta>
        </section>
        <Faq items={faqs} />
        <BreadcrumbJsonLd items={[{ name: 'Scope Iron Pro', path: '/' }, { name: 'Free calculators', path: '/free-calculators' }, { name: page.heading, path: `/free-calculators/city/${page.slug}` }]} />
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

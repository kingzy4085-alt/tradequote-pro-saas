import Link from 'next/link';
import { notFound } from 'next/navigation';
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
import { getCalculator } from '@/lib/calc/registry';
import { COSTBOOK_AS_OF, REGIONS } from '@/lib/costbook';
import { cityPagesForJob } from '../cities';
import { JOB_PAGES, MONEY_PAGES } from '../jobs';
import { TrialCta } from '@/components/marketing/trial-cta';

export const dynamicParams = false;

export function generateStaticParams() {
  return JOB_PAGES.map((j) => ({ job: j.slug }));
}

type Props = { params: Promise<{ job: string }> };

export async function generateMetadata({ params }: Props) {
  const { job } = await params;
  const page = JOB_PAGES.find((j) => j.slug === job);
  return page ? pageMeta({ title: page.title, description: page.description, path: `/free-calculators/${page.slug}` }) : {};
}

const h2 = 'text-2xl font-bold text-white';
const list = 'mt-3 list-disc space-y-2 pl-5 text-slate-300';

export default async function JobCalculatorPage({ params }: Props) {
  const { job } = await params;
  const page = JOB_PAGES.find((j) => j.slug === job);
  if (!page) notFound();
  const template = getTemplate(page.templateId);
  // Whole provinces and territories only; cities are in the calculator itself
  const quotes = REGIONS.filter((r) => r.code === r.province).map((r) => buildQuote({ templateId: template.id, region: r.code, markupPct: template.defaultMarkup }));
  const at = (province: string) => quotes.find((q) => q.province === province)!;
  const [sk, ab] = [at('SK'), at('AB')];
  // The ten provinces: freight to the territories would stretch the range past anything useful
  const south = quotes.filter((q) => !['YT', 'NT', 'NU'].includes(q.province)).map((q) => q.totals.beforeTax);
  const scope = `${template.option ? `${template.option.choices.find((c) => c.id === template.option!.default)!.name}, ` : ''}${template.scale.default} ${template.scale.unit} (${template.scale.label.toLowerCase()})`;
  const faqs = [
    {
      q: `How much does this job cost in Saskatchewan and Alberta?`,
      a: `At the starting settings (${scope}) it prices at about ${money0(sk.totals.beforeTax)} before tax in Saskatchewan and ${money0(ab.totals.beforeTax)} in Alberta, with ${template.defaultMarkup}% markup. With sales tax that is ${money0(sk.totals.total)} and ${money0(ab.totals.total)}. Across the ten provinces it runs from ${money0(Math.min(...south))} to ${money0(Math.max(...south))} before tax.`,
    },
    { q: 'How many labour hours does it take?', a: `About ${Math.round(sk.totals.labourHours)} hours at the starting settings. The hours are our own estimates for each line, so change any quantity or the labour rate to match how your crew works.` },
    ...page.faqs,
    { q: 'Where do the prices come from?', a: `From our own reference cost book, dated ${COSTBOOK_AS_OF}. They are planning figures. Confirm them with your supplier before you quote.` },
  ];
  const cities = cityPagesForJob(page.slug);
  const related = page.related.flatMap((id) => getCalculator(id) ?? []);
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content" className={`${WRAP} pb-10 pt-4 sm:py-14`}>
        <nav aria-label="Breadcrumb" className="text-sm text-slate-400">
          <Link href="/free-calculators" className="inline-flex min-h-[48px] items-center hover:text-white lg:min-h-0">Job quote calculators</Link>
          <span aria-hidden className="mx-2">/</span>
          <span>{template.name}</span>
        </nav>
        <h1 className={`${H} mt-2 max-w-4xl text-4xl text-white sm:text-6xl`}>{page.heading}</h1>
        <p className="mt-3 max-w-2xl text-slate-300 sm:mt-4 sm:text-lg">{page.intro}</p>

        <div className="mt-6 grid items-start gap-10 sm:mt-10 lg:grid-cols-2">
          <QuoteBuilder initialTemplate={template.id} locked />
          <div className="space-y-10">
            <section>
              <h2 className={h2}>What changes the price</h2>
              <ul className={list}>{page.priceFactors.map((f) => <li key={f}>{f}</li>)}</ul>
            </section>
            <section>
              <h2 className={h2}>What is not included</h2>
              <ul className={list}>{page.leftOut.map((f) => <li key={f}>{f}</li>)}</ul>
            </section>
            <section>
              <h2 className={h2}>Get paid for all of it</h2>
              <ul className="mt-3 space-y-2">
                {MONEY_PAGES.map((m) => (
                  <li key={m.slug}><Link href={`/free-calculators/${m.slug}`} className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0">{m.heading}</Link></li>
                ))}
              </ul>
            </section>
            {related.length > 0 && (
              <section>
                <h2 className={h2}>Size it first</h2>
                <ul className="mt-3 space-y-2">
                  {related.map((c) => (
                    <li key={c.id}><Link href={`/tools/${c.id}`} className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0">{c.name}</Link></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>

        <section className="mt-14">
          <h2 className={h2}>{template.name}: example price by province</h2>
          <p className="mt-3 max-w-3xl text-slate-300">The same job everywhere: {scope}, {template.defaultMarkup}% markup and about {Math.round(sk.totals.labourHours)} labour hours. These are planning figures from reference prices dated {COSTBOOK_AS_OF}, not a quote.</p>
          <div className="mt-5 overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-3">Province or territory</th>
                  <th scope="col" className="px-4 py-3 text-right">Labour rate</th>
                  <th scope="col" className="px-4 py-3 text-right">Before tax</th>
                  <th scope="col" className="px-4 py-3 text-right">Total with tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {quotes.map((q) => (
                  <tr key={q.province}>
                    <th scope="row" className="px-4 py-3 font-medium text-white">{q.regionName}</th>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-300">{money0(q.labourRate)}/h</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-300">{money0(q.totals.beforeTax)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-white">{money0(q.totals.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-slate-400">Check every job against the code, utility and permit rules that apply where you work.</p>
          {cities.length > 0 && (
            <p className="mt-3 text-slate-300">
              Open it on your city:{' '}
              {cities.map((c) => <Link key={c.page.slug} href={`/free-calculators/city/${c.page.slug}`} className="mr-5 inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0">{c.city.name}</Link>)}
            </p>
          )}
        </section>
        <section className="mt-14 flex flex-col items-start gap-4 rounded-2xl border border-amber-500/40 bg-slate-900 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xl font-bold text-white">Send this price as a proposal your client signs</p>
            <p className="mt-1 text-slate-400">Scope Iron Pro keeps the estimate, signature, extras and progress billing on one record. 7 days free, no credit card, then {planPriceLabel()} CAD a month for the whole crew if you subscribe.</p>
          </div>
          <TrialCta placement="calc-job" className={`${BTN_PRIMARY} shrink-0`}>Start free trial</TrialCta>
        </section>
        <Faq items={faqs} />
        <BreadcrumbJsonLd items={[{ name: 'Scope Iron Pro', path: '/' }, { name: 'Free calculators', path: '/free-calculators' }, { name: page.heading, path: `/free-calculators/${page.slug}` }]} />
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

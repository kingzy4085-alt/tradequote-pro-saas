import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { getTemplate } from '@/components/marketing/job-templates';
import QuoteBuilder from '@/components/marketing/quote-builder';
import { buildQuote } from '@/components/marketing/quote-math';
import { pageMeta } from '@/components/marketing/seo';
import { H, WRAP, money0 } from '@/components/marketing/ui';
import { getCalculator } from '@/lib/calc/registry';
import { COSTBOOK_AS_OF, REGIONS } from '@/lib/costbook';
import { JOB_PAGES } from '../jobs';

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
  const related = page.related.flatMap((id) => getCalculator(id) ?? []);
  return (
    <SiteShell>
      <SiteHeader />
      <main className={`${WRAP} py-10 sm:py-14`}>
        <nav aria-label="Breadcrumb" className="text-sm text-slate-400">
          <Link href="/free-calculators" className="inline-flex min-h-[48px] items-center hover:text-white lg:min-h-0">Job quote calculators</Link>
          <span aria-hidden className="mx-2">/</span>
          <span>{template.name}</span>
        </nav>
        <h1 className={`${H} mt-2 max-w-4xl text-4xl text-white sm:text-6xl`}>{page.heading}</h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-300">{page.intro}</p>

        <div className="mt-10 grid items-start gap-10 lg:grid-cols-2">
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
          <p className="mt-3 max-w-3xl text-slate-300">The same job everywhere: {template.scale.default} {template.scale.unit}, {template.defaultMarkup}% markup and {quotes[0].totals.labourHours} labour hours. These are planning figures from reference prices dated {COSTBOOK_AS_OF}, not a quote.</p>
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
          <p className="mt-3 text-sm text-slate-500">Check every job against the code, utility and permit rules that apply where you work.</p>
        </section>
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

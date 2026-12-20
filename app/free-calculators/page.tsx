import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { getTemplate, type JobTemplate } from '@/components/marketing/job-templates';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { pageMeta } from '@/components/marketing/seo';
import { H, WRAP } from '@/components/marketing/ui';
import { CALCULATORS, getCalculator } from '@/lib/calc/registry';
import { JOB_PAGES, MONEY_PAGES, SUPPORTING_TOOLS } from './jobs';

export const metadata = pageMeta({
  title: 'Free quote and billing calculators for Canadian contractors',
  description: 'Price electrical, HVAC, plumbing and basement jobs by province, then work out holdback, markup, your hourly rate and progress claims. Free, no signup.',
  path: '/free-calculators',
});

const TRADES: { id: JobTemplate['trade']; name: string }[] = [
  { id: 'electrical', name: 'Electrical' },
  { id: 'hvac', name: 'HVAC' },
  { id: 'plumbing', name: 'Plumbing' },
  { id: 'carpentry', name: 'Carpentry' },
];

const h2 = 'text-2xl font-bold text-white';

function Row({ href, name, note }: { href: string; name: string; note: string }) {
  return (
    <li>
      <Link href={href} className="group flex min-h-[48px] items-center justify-between gap-4 py-4">
        <span className="min-w-0">
          <span className="block text-lg font-semibold text-white group-hover:text-amber-200">{name}</span>
          <span className="mt-0.5 block text-slate-400">{note}</span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0 text-amber-400" aria-hidden />
      </Link>
    </li>
  );
}

export default function FreeCalculatorsPage() {
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content" className={`${WRAP} py-12 sm:py-16`}>
        <h1 className={`${H} max-w-3xl text-5xl text-white sm:text-7xl`}>Quote the job before you leave the driveway.</h1>
        <p className="mt-5 max-w-2xl text-lg text-slate-300">Pick a job, set your province, labour rate and markup, and get materials, hours, tax and a total in Canadian dollars. No account needed.</p>

        <div className="mt-12 grid gap-x-16 gap-y-12 lg:grid-cols-2">
          <section>
            <h2 className={h2}>Price a job</h2>
            {TRADES.map((t) => (
              <div key={t.id} className="mt-6">
                <h3 className="text-sm font-semibold text-amber-400">{t.name}</h3>
                <ul className="divide-y divide-slate-800 border-b border-slate-800">
                  {JOB_PAGES.map((j) => ({ slug: j.slug, template: getTemplate(j.templateId) }))
                    .filter((j) => j.template.trade === t.id)
                    .map((j) => <Row key={j.slug} href={`/free-calculators/${j.slug}`} name={j.template.name} note={j.template.blurb} />)}
                </ul>
              </div>
            ))}
          </section>
          <div className="space-y-12">
            <section>
              <h2 className={h2}>Get paid properly</h2>
              <ul className="mt-4 divide-y divide-slate-800 border-y border-slate-800">
                {MONEY_PAGES.map((m) => <Row key={m.slug} href={`/free-calculators/${m.slug}`} name={m.heading} note={m.intro} />)}
              </ul>
            </section>
            <section>
              <h2 className={h2}>Check a size</h2>
              <ul className="mt-4 divide-y divide-slate-800 border-y border-slate-800">
                {SUPPORTING_TOOLS.flatMap((id) => getCalculator(id) ?? []).map((c) => <Row key={c.id} href={`/tools/${c.id}`} name={c.name} note={c.summary} />)}
              </ul>
              <Link href="/tools" className="mt-4 inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200">See all {CALCULATORS.length} sizing calculators</Link>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

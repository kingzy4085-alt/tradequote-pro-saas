import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { pageMeta } from '@/components/marketing/seo';
import { BTN_GHOST, H, WRAP } from '@/components/marketing/ui';
import { CALCULATORS } from '@/lib/calc/registry';
import { JOB_PAGES } from './jobs';

export const metadata = pageMeta({
  title: 'Free electrical quote calculators for Canadian contractors',
  description: 'Price a 200 A service upgrade, EV charger install, panel change or pot light retrofit with your own labour rate, markup and provincial tax. Free, no signup.',
  path: '/free-calculators',
});

export default function FreeCalculatorsPage() {
  return (
    <SiteShell>
      <SiteHeader />
      <main className={`${WRAP} py-12 sm:py-16`}>
        <h1 className={`${H} max-w-3xl text-5xl text-white sm:text-7xl`}>Quote the job before you leave the driveway.</h1>
        <p className="mt-5 max-w-2xl text-lg text-slate-300">Pick a job, set your province, labour rate and markup, and get materials, labour hours, tax and a total in Canadian dollars. No account, nothing saved.</p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {JOB_PAGES.map((j) => (
            <li key={j.slug}>
              <Link href={`/free-calculators/${j.slug}`} className="flex h-full flex-col rounded-2xl border border-slate-800 bg-slate-900 p-6 hover:border-amber-500/60">
                <span className="text-xl font-bold text-white">{j.heading}</span>
                <span className="mt-2 flex-1 text-slate-400">{j.intro}</span>
                <span className="mt-4 inline-flex items-center gap-2 font-semibold text-amber-300">Price this job <ArrowRight className="h-4 w-4" aria-hidden /></span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-12 flex flex-col items-start gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-slate-300">Need a quantity instead? There are {CALCULATORS.length} free calculators for wire, conduit, framing, drywall, concrete, plumbing and more.</p>
          <Link href="/tools" className={`${BTN_GHOST} shrink-0`}>See all calculators</Link>
        </div>
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

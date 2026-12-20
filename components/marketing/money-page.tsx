import Link from 'next/link';
import { JOB_PAGES, MONEY_PAGES } from '@/app/free-calculators/jobs';
import Faq, { type FaqItem } from './faq';
import { pageMeta } from './seo';
import { SiteFooter, SiteShell } from './site-footer';
import { SiteHeader } from './site-header';
import TrackUse from './track-use';
import { H, WRAP } from './ui';

type Slug = (typeof MONEY_PAGES)[number]['slug'];
const find = (slug: Slug) => MONEY_PAGES.find((p) => p.slug === slug)!;

export function moneyPageMeta(slug: Slug) {
  const { title, description } = find(slug);
  return pageMeta({ title, description, path: `/free-calculators/${slug}` });
}

const item = 'inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0';

/** The frame the holdback, markup and progress billing pages share. `children` is the calculator. */
export default function MoneyPage({ slug, children, aside, faqs }: { slug: Slug; children: React.ReactNode; aside: React.ReactNode; faqs: readonly FaqItem[] }) {
  const page = find(slug);
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content" className={`${WRAP} py-10 sm:py-14`}>
        <nav aria-label="Breadcrumb" className="text-sm text-slate-400">
          <Link href="/free-calculators" className="inline-flex min-h-[48px] items-center hover:text-white lg:min-h-0">Free calculators</Link>
          <span aria-hidden className="mx-2">/</span>
          <span>{page.heading}</span>
        </nav>
        <h1 className={`${H} mt-2 max-w-4xl text-4xl text-white sm:text-6xl`}>{page.heading}</h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-300">{page.intro}</p>
        <div className="mt-10 grid items-start gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <TrackUse tool={slug} className="min-w-0 space-y-8">{children}</TrackUse>
          <div className="min-w-0 space-y-10">
            {aside}
            <section>
              <h2 className="text-2xl font-bold text-white">Price a job</h2>
              <ul className="mt-3 space-y-2">
                {JOB_PAGES.map((j) => <li key={j.slug}><Link href={`/free-calculators/${j.slug}`} className={item}>{j.heading}</Link></li>)}
              </ul>
            </section>
            <section>
              <h2 className="text-2xl font-bold text-white">More money calculators</h2>
              <ul className="mt-3 space-y-2">
                {MONEY_PAGES.filter((m) => m.slug !== slug).map((m) => <li key={m.slug}><Link href={`/free-calculators/${m.slug}`} className={item}>{m.heading}</Link></li>)}
              </ul>
            </section>
          </div>
        </div>
        <Faq items={faqs} />
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

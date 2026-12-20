import Link from 'next/link';
import { notFound } from 'next/navigation';
import FoundingForm from '@/components/marketing/founding-form';
import { pageMeta } from '@/components/marketing/seo';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { Testimonials } from '@/components/marketing/testimonials';
import { H, WRAP } from '@/components/marketing/ui';
import { FOUNDING_OFFER, foundingPriceLabel, planPriceLabel } from '@/lib/plan';

export const metadata = pageMeta({
  title: 'Founding contractors',
  description: 'A small first group of Saskatchewan and Alberta electrical contractors who use Scope Iron Pro on real jobs and tell us in writing what to fix.',
  path: '/founding',
});

/** Not reachable until the owner sets the terms and turns FOUNDING_OFFER on in lib/plan.ts. */
export default function FoundingPage() {
  if (!FOUNDING_OFFER.enabled) notFound();
  const h2 = `${H} text-3xl text-white sm:text-4xl`;
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content">
        <div className={`${WRAP} grid items-start gap-12 py-12 sm:py-16 lg:grid-cols-[1fr_minmax(0,28rem)] lg:gap-16`}>
          <div>
            <h1 className={`${H} text-5xl text-white sm:text-7xl`}>Use it on real jobs. Tell us what to fix.</h1>
            <p className="mt-5 max-w-2xl text-lg text-slate-300">We are taking up to {FOUNDING_OFFER.spots} contractors into the first group. Electrical contractors in Saskatchewan and Alberta come first, then plumbing, HVAC and general carpentry.</p>
            <h2 className={`${h2} mt-12`}>What you get</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-300">
              <li>{foundingPriceLabel()} CAD a month for as long as you stay subscribed{FOUNDING_OFFER.percentOff > 0 ? `, instead of ${planPriceLabel()}` : ', even if the price goes up'}.</li>
              <li>Every module and your whole crew, the same as any customer.</li>
              <li>Your fixes looked at first.</li>
            </ul>
            <h2 className={`${h2} mt-12`}>What we ask</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-300">
              <li>Quote at least one real job in your trial.</li>
              <li>Answer a few written questions by email. No calls.</li>
              <li>If it earns its keep, let us quote you. You see the words first, and you can say no and keep the price.</li>
            </ul>
            <p className="mt-8 text-slate-300">Not for you? <Link href="/signup" className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200">Start the normal free trial</Link>.</p>
          </div>
          <FoundingForm />
        </div>
        <Testimonials />
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

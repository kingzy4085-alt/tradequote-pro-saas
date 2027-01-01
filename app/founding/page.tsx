import Link from 'next/link';
import { notFound } from 'next/navigation';
import FoundingForm from '@/components/marketing/founding-form';
import { pageMeta } from '@/components/marketing/seo';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { Testimonials } from '@/components/marketing/testimonials';
import { H, WRAP } from '@/components/marketing/ui';
import { FOUNDING_OFFER, foundingPriceLabel, plusTax } from '@/lib/plan';
import { TrialCta } from '@/components/marketing/trial-cta';

export const metadata = pageMeta({
  title: 'Founding contractors',
  description: `The first ${FOUNDING_OFFER.spots} founding companies get Scope Iron Pro at ${foundingPriceLabel()} CAD a month${plusTax()} locked for ${FOUNDING_OFFER.priceLockMonths} months, with a ${FOUNDING_OFFER.guaranteeDays}-day money-back guarantee. Saskatchewan and Alberta electrical contractors first.`,
  path: '/founding',
});

/** Reachable only while FOUNDING_OFFER is on in lib/plan.ts; the terms live there and in the Terms of Service. */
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
            <p className="mt-5 max-w-2xl text-lg text-slate-300">We are taking up to {FOUNDING_OFFER.spots} companies into the first group. Electrical contractors in Saskatchewan and Alberta come first, then plumbing, HVAC and general carpentry. A spot is yours only when we accept your application in writing.</p>
            <h2 className={`${h2} mt-12`}>What you get</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-300">
              <li>{foundingPriceLabel()} CAD a month{plusTax()} for the whole company, locked for your first {FOUNDING_OFFER.priceLockMonths} paid months. If our price goes up in that time, yours does not.</li>
              <li>A {FOUNDING_OFFER.guaranteeDays}-day money-back guarantee: if it is not for you, email us within {FOUNDING_OFFER.guaranteeDays} days of your first payment and we refund what you paid for the subscription.</li>
              <li>Every module and your whole crew, the same as any customer. The normal 7-day free trial, no credit card to start.</li>
              <li>Your fixes looked at first.</li>
            </ul>
            <h2 className={`${h2} mt-12`}>The fine print, in plain words</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-300">
              <li>The lock runs for {FOUNDING_OFFER.priceLockMonths} months from your first payment, while your subscription stays active. Cancel and come back later and you pay the price of the day.</li>
              <li>After the {FOUNDING_OFFER.priceLockMonths} months, the then-current price applies. We will tell you in writing before it changes for you.</li>
              <li>The guarantee covers subscription payments only, once per company. Email <a className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200" href="mailto:support@scopeiron.ca">support@scopeiron.ca</a> within {FOUNDING_OFFER.guaranteeDays} days of your first payment and we refund you and cancel the subscription.</li>
              <li>One founding spot per company. The full terms are in our <Link href="/legal/terms" className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200">Terms of Service</Link>.</li>
            </ul>
            <h2 className={`${h2} mt-12`}>What we ask</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-300">
              <li>Quote at least one real job in your trial.</li>
              <li>Answer a few written questions by email. No calls.</li>
              <li>If it earns its keep, let us quote you. You see the words first, and you can say no and keep your founding terms.</li>
            </ul>
            <p className="mt-8 text-slate-300">Not for you? <TrialCta placement="founding" className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200">Start the normal free trial</TrialCta>.</p>
          </div>
          <FoundingForm />
        </div>
        <Testimonials />
      </main>
      <SiteFooter />
    </SiteShell>
  );
}

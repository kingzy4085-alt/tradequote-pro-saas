import { pageMeta } from '@/components/marketing/seo';
import { FOUNDING_OFFER, foundingPriceLabel, planPriceMonthly, plusTax, salesTaxAdded } from '@/lib/plan';

export const metadata = pageMeta({ title: 'Terms of Service', description: 'The terms for using Scope Iron Pro: one flat CAD price, a 7-day free trial with no credit card, and cancelling any time.', path: '/legal/terms' });
export default function TermsPage() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p>Last updated: December 30, 2026</p>
      <p>These terms are an agreement between your company and Scope Iron for the use of Scope Iron Pro.</p>
      <h2>Subscription and trial</h2>
      <p>
        New companies get a 7-day free trial, with no credit card required to start. After that, the subscription is {planPriceMonthly()} for the whole
        company, billed monthly in Canadian dollars until cancelled. {salesTaxAdded()
          ? 'GST, HST or provincial sales tax is added where it applies, based on your billing address. It is shown separately before you pay and on every invoice.'
          : 'We do not currently add GST, PST or other sales tax to the subscription price; if that changes, the price wording will say so before you are charged.'}{' '}
        You can cancel at any time from the Billing page; access continues to the end of the paid
        period.
      </p>
      <h2>Founding offer</h2>
      <p>
        The founding offer is open to the first {FOUNDING_OFFER.spots} companies we accept in writing, one spot per company. Applying does not hold a spot. An
        accepted founding company pays {foundingPriceLabel()} CAD a month{plusTax()}, and that price will not increase during the first {FOUNDING_OFFER.priceLockMonths} months
        from its first payment while its subscription stays active, even if our list price rises. If the subscription is cancelled, the lock ends; a later
        subscription is at the then-current price. After the {FOUNDING_OFFER.priceLockMonths} months, the then-current price applies, and we will notify the
        company in writing before its price changes.
      </p>
      <p>
        Founding companies also get a {FOUNDING_OFFER.guaranteeDays}-day money-back guarantee. If the company emails{' '}
        <a className="underline text-amber-300" href="mailto:support@scopeiron.ca">support@scopeiron.ca</a> within {FOUNDING_OFFER.guaranteeDays} days of its first
        subscription payment asking for a refund under the guarantee, we will refund the subscription payments it has made and cancel the subscription. The
        guarantee covers subscription payments only and may be used once per company. Closing the founding offer to new applicants does not change the terms of a
        company already accepted.
      </p>
      <h2>Your data</h2>
      <p>Your company owns the records it enters. You grant us permission to host and process them only to provide the service. You can export or request deletion of your data. The service providers that process data for us are named in the <a className="underline text-amber-300" href="/legal/privacy">privacy information</a>.</p>
      <h2>AI Assistant</h2>
      <p>
        The AI Assistant provides general information to help your team. It can be wrong. It is not engineering, legal or code-compliance advice, and it does not replace the
        current code documents adopted in your jurisdiction, the authority having jurisdiction, or a qualified professional. Always verify code requirements and prices before
        relying on them.
      </p>
      <h2>Acceptable use</h2>
      <p>Don&apos;t misuse the service, attempt to access other companies&apos; data, or use it to break the law.</p>
      <h2>Availability</h2>
      <p>We work to keep the service available but don&apos;t guarantee it will be uninterrupted. Best-effort availability with no guaranteed uptime SLA.</p>
      <h2>Liability</h2>
      <p>To the maximum extent permitted by applicable law, Scope Iron is not liable for indirect, incidental, special, or consequential damages, or lost profits or data, arising out of or relating to the service, and total liability is capped at the amounts paid by you for the service in the preceding twelve months.</p>
      <h2>Governing law</h2>
      <p>These terms are governed by the laws of Saskatchewan and the federal laws of Canada that apply there.</p>
      <h2>Contact</h2>
      <p>
        Scope Iron, Moose Jaw, Saskatchewan, Canada. Written support only, no sales calls:{' '}
        <a className="underline text-amber-300" href="mailto:support@scopeiron.ca">support@scopeiron.ca</a>.
      </p>
    </>
  );
}

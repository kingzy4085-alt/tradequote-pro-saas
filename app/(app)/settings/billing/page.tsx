import { notFound, redirect } from 'next/navigation';
import { Alert, PageHeader, Panel } from '@/components/ui';
import { getPageContext } from '@/lib/context';
import { billingStatusLabel, checkoutBanner, companyHasLiveSubscription, withBillingIds } from '@/lib/billing';
import { PLAN_FEATURES, PLAN_NAME, planPriceLabel, plusTax } from '@/lib/plan';
import { provinceTimeZone } from '@/lib/provinces';
import { ROLE_LABEL, hasRank } from '@/lib/roles';
import BillingActions from './billing-actions';

export const dynamic = 'force-dynamic';

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; continue?: string }> }) {
  const resolvedSearchParams = await searchParams;
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  // Where the trial emails link to. It only shows the panel below: checkout starts from its button, never from the link.
  const continuing = resolvedSearchParams.continue === '1';
  if (!hasRank(ctx.role, 4)) {
    if (!continuing) notFound();
    return (
      <>
        <PageHeader title="Billing" back={{ href: '/', label: 'Back to Command Center' }} />
        <Alert tone="info">Only the company owner or an admin can subscribe, and you are signed in as {ROLE_LABEL[ctx.role]}. Ask one of them to open this page.</Alert>
      </>
    );
  }
  const c = await withBillingIds(ctx);
  if (!c) throw new Error('Could not load your billing details. Try again in a moment.');

  const now = new Date();
  const trialEnd = new Date(c.trial_ends_at);
  const daysLeft = Number.isFinite(trialEnd.getTime()) ? Math.max(1, Math.ceil((trialEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))) : 0;
  // The same day the trial emails name
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: provinceTimeZone(ctx.company.province), month: 'long', day: 'numeric', year: 'numeric' });
  const detail =
    c.subscription_status === 'trialing'
      ? trialEnd > now
        ? `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in your free trial (ends ${day(trialEnd)}). All your estimates, proposals, projects, and logs stay intact when you subscribe.`
        : 'Your free trial has ended. Subscribe now to keep editing records — all of your existing data is preserved.'
      : c.current_period_end
        ? `Current period ends ${day(new Date(c.current_period_end))}.`
        : '';

  const subscribed = companyHasLiveSubscription(c);
  const banner = checkoutBanner(c.subscription_status, resolvedSearchParams.checkout);

  return (
    <>
      <PageHeader title="Billing" subtitle="One plan, every module, your whole crew." back={{ href: '/', label: 'Back to Command Center' }} />
      {banner && (
        <div className="mb-6">
          <Alert tone={banner.tone}>{banner.text}</Alert>
        </div>
      )}
      {continuing && (
        <Panel title={subscribed ? 'You already have a subscription' : `Continue with ${PLAN_NAME}`} className="mb-6">
          {subscribed ? (
            <p className="text-slate-200">
              {c.subscription_status === 'past_due' ? 'The last payment did not go through. Use Manage Billing below to update your card.' : 'There is nothing more to pay here. Use Manage Billing below to change or cancel it.'}
            </p>
          ) : (
            <>
              <p className="mb-4 text-slate-200">
                You pay {planPriceLabel()} CAD{plusTax()} today, then {planPriceLabel()} CAD{plusTax()} every month for your whole crew.{c.subscription_status === 'trialing' && trialEnd > now ? ' Unused trial time is not added on.' : ''} Cancel any time from this page.
              </p>
              <BillingActions canSubscribe hasCustomer={false} subscribeLabel="Continue to payment" />
            </>
          )}
        </Panel>
      )}
      <Panel title={PLAN_NAME}>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Status</p>
        <p className="text-2xl font-bold text-white mt-1">{billingStatusLabel(c.subscription_status)}</p>
        {detail && <p className="text-sm text-slate-400 mt-1">{detail}</p>}
        <p className="text-lg font-semibold text-white mt-6">
          {planPriceLabel()} <span className="text-sm font-normal text-slate-400">CAD / month{plusTax()}</span>
        </p>
        <ul className="mt-4 space-y-2 text-sm text-slate-300">
          {PLAN_FEATURES.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <div className="mt-6">
          <BillingActions canSubscribe={!subscribed && !continuing} hasCustomer={!!c.stripe_customer_id} />
        </div>
      </Panel>
    </>
  );
}

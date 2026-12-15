import { notFound, redirect } from 'next/navigation';
import { Alert, PageHeader, Panel } from '@/components/ui';
import { getPageContext } from '@/lib/context';
import { companyHasLiveSubscription, withBillingIds } from '@/lib/billing';
import { PLAN_FEATURES, PLAN_NAME, planPriceLabel } from '@/lib/plan';
import { hasRank } from '@/lib/roles';
import BillingActions from './billing-actions';

export const dynamic = 'force-dynamic';

const STATUS_TEXT: Record<string, string> = {
  trialing: 'Free trial',
  active: 'Active',
  past_due: 'Payment past due',
  canceled: 'Cancelled',
  incomplete: 'Payment incomplete',
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const resolvedSearchParams = await searchParams;
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  if (!hasRank(ctx.role, 4)) notFound();
  const c = await withBillingIds(ctx);
  if (!c) throw new Error('Could not load your billing details. Try again in a moment.');

  const now = new Date();
  const trialEnd = new Date(c.trial_ends_at);
  const daysLeft = Math.max(1, Math.ceil((trialEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
  const detail =
    c.subscription_status === 'trialing'
      ? trialEnd > now
        ? `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in your free trial (ends ${trialEnd.toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}). All your estimates, proposals, projects, and logs stay intact when you subscribe.`
        : 'Your free trial has ended. Subscribe now to keep editing records — all of your existing data is preserved.'
      : c.current_period_end
        ? `Current period ends ${new Date(c.current_period_end).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}.`
        : '';

  return (
    <>
      <PageHeader title="Billing" subtitle="One plan, every module, your whole crew." back={{ href: '/', label: 'Back to Command Center' }} />
      {resolvedSearchParams.checkout === 'success' && (
        <div className="mb-6">
          <Alert tone="success">Thanks — your subscription is being activated. This page updates within a minute.</Alert>
        </div>
      )}
      {resolvedSearchParams.checkout === 'cancelled' && (
        <div className="mb-6">
          <Alert tone="info">Checkout was cancelled. Nothing was charged.</Alert>
        </div>
      )}
      <Panel title={PLAN_NAME}>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Status</p>
        <p className="text-2xl font-bold text-white mt-1">{STATUS_TEXT[c.subscription_status] ?? c.subscription_status}</p>
        {detail && <p className="text-sm text-slate-400 mt-1">{detail}</p>}
        <p className="text-lg font-semibold text-white mt-6">
          {planPriceLabel()} <span className="text-sm font-normal text-slate-400">CAD / month, plus applicable tax</span>
        </p>
        <ul className="mt-4 space-y-2 text-sm text-slate-300">
          {PLAN_FEATURES.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <div className="mt-6">
          <BillingActions canSubscribe={!companyHasLiveSubscription(c)} hasCustomer={!!c.stripe_customer_id} />
        </div>
      </Panel>
    </>
  );
}

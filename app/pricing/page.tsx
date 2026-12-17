import { pageMeta } from '@/components/marketing/seo';
import { env } from '@/lib/env';
import { planPriceLabel } from '@/lib/plan';
import PricingView from './pricing-view';

export const metadata = pageMeta({
  title: 'Pricing for electrical contractors: one flat CAD price',
  description: `Quoting, signed proposals, progress billing and job costing for Canadian electrical contractors. ${planPriceLabel()} CAD a month for the whole company, with a 7-day free trial and no credit card.`,
  path: '/pricing',
});

export default function PricingPage() {
  return <PricingView supportEmail={env.supportEmail()} />;
}

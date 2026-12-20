import { pageMeta } from '@/components/marketing/seo';
import { TRADE_PAGES, TradePage } from '@/components/marketing/trade-page';

export const metadata = pageMeta({
  title: 'Plumbing estimating software for Saskatchewan and Alberta',
  description: 'Price water heater replacements and size plumbing work for Saskatchewan and Alberta, then send a proposal your client signs on a phone. 10 free calculators, no signup.',
  path: '/plumbing',
});

export default function Page() {
  return <TradePage config={TRADE_PAGES.find((t) => t.slug === 'plumbing')!} />;
}

import { pageMeta } from '@/components/marketing/seo';
import { TRADE_PAGES, TradePage } from '@/components/marketing/trade-page';

export const metadata = pageMeta({
  title: 'HVAC estimating software for contractors across Canada',
  description: 'Price furnace replacements and heat pump installs in any province or territory, then send a proposal your client signs on a phone. 10 free calculators, no signup.',
  path: '/hvac',
});

export default function Page() {
  return <TradePage config={TRADE_PAGES.find((t) => t.slug === 'hvac')!} />;
}

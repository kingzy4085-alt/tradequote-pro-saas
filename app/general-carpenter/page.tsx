import { pageMeta } from '@/components/marketing/seo';
import { TRADE_PAGES, TradePage } from '@/components/marketing/trade-page';

export const metadata = pageMeta({
  title: 'General carpenter estimating software for contractors across Canada',
  description: 'Price basement finishing and carpentry work in any province or territory, then send a proposal your client signs on a phone. 10 free calculators, no signup.',
  path: '/general-carpenter',
});

export default function Page() {
  return <TradePage config={TRADE_PAGES.find((t) => t.slug === 'general-carpenter')!} />;
}

import { redirect } from 'next/navigation';
import { InAppCalculators } from '@/components/calc/in-app';
import '@/components/marketing/marketing.css';
import { getPageContext } from '@/lib/context';
import { savedTrade } from '@/lib/core-trades';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';

export const dynamic = 'force-dynamic';

export default async function CalculatorsLayout({ children }: { children: React.ReactNode }) {
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  const estimates = getModule('estimates')!;
  return (
    <InAppCalculators
      province={ctx.company.province}
      trade={savedTrade(ctx.user.user_metadata)}
      seesPrices={hasRank(ctx.role, estimates.read)}
      canEstimate={ctx.canWrite && hasRank(ctx.role, estimates.write)}
    >
      {children}
    </InAppCalculators>
  );
}

import { notFound, redirect } from 'next/navigation';
import ModulePage from '@/components/module-page';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Clients · ScopeIron Pro' };

export default async function ClientsPage(props: {
  searchParams: Promise<{ project?: string | string[]; new?: string | string[]; status?: string | string[]; view?: string | string[]; q?: string | string[] }>;
}) {
  const searchParams = await props.searchParams;
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');

  const mod = getModule('crm');
  if (!mod || !hasRank(result.ctx.role, mod.read)) notFound();

  return (
    <ModulePage
      slug={mod.slug}
      canWrite={result.ctx.canWrite && hasRank(result.ctx.role, mod.write)}
      canDelete={result.ctx.canWrite && hasRank(result.ctx.role, mod.remove)}
      initialProject={typeof searchParams.project === 'string' ? searchParams.project : undefined}
      initialStatuses={[searchParams.status ?? []].flat()}
      initialView={typeof searchParams.view === 'string' ? searchParams.view : undefined}
      initialQuery={typeof searchParams.q === 'string' ? searchParams.q.slice(0, 100) : undefined}
      startNew={searchParams.new === '1'}
    />
  );
}

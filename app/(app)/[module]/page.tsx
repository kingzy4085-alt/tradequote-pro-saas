import { notFound, redirect } from 'next/navigation';
import ModulePage from '@/components/module-page';
import { newRecordFill } from '@/lib/calendar';
import { getPageContext } from '@/lib/context';
import { MODULE_REDIRECTS, getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';

export const dynamic = 'force-dynamic';

type ModuleSearchParams = {
  project?: string | string[];
  new?: string | string[];
  date?: string | string[];
  status?: string | string[];
  view?: string | string[];
  q?: string | string[];
};

export async function generateMetadata({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const mod = getModule(module);
  return { title: mod ? `${mod.label} · Scope Iron Pro` : 'Scope Iron Pro' };
}

export default async function ModuleRoute({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>;
  searchParams: Promise<ModuleSearchParams>;
}) {
  const [{ module }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const alias = MODULE_REDIRECTS[module];
  if (alias) redirect(`/${alias}`);

  const mod = getModule(module);
  if (!mod) notFound();
  if (mod.hidden) {
    const project = typeof resolvedSearchParams.project === 'string' ? `?project=${encodeURIComponent(resolvedSearchParams.project)}` : '';
    redirect(`/daily-logs${project}`);
  }

  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  if (!hasRank(ctx.role, mod.read)) notFound();

  return (
    <ModulePage
      slug={mod.slug}
      canWrite={ctx.canWrite && hasRank(ctx.role, mod.write)}
      canDelete={ctx.canWrite && hasRank(ctx.role, mod.remove)}
      initialProject={typeof resolvedSearchParams.project === 'string' ? resolvedSearchParams.project : undefined}
      initialStatuses={[resolvedSearchParams.status ?? []].flat()}
      initialView={typeof resolvedSearchParams.view === 'string' ? resolvedSearchParams.view : undefined}
      initialQuery={typeof resolvedSearchParams.q === 'string' ? resolvedSearchParams.q.slice(0, 100) : undefined}
      startNew={resolvedSearchParams.new === '1'}
      newFill={newRecordFill(mod.slug, resolvedSearchParams.date)}
      province={ctx.company.province}
    />
  );
}
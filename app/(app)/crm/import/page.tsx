import { notFound, redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';
import ImportClients from './import-clients';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Import Clients · Scope Iron Pro' };

export default async function ImportClientsPage() {
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  if (!hasRank(ctx.role, getModule('crm')!.read)) notFound();
  return (
    <>
      <PageHeader
        title="Import Clients"
        subtitle="Bring your client list in from a spreadsheet. You see every row before anything is saved — duplicates are skipped, never merged, and nobody is emailed."
        back={{ href: '/crm', label: 'Back to Clients' }}
      />
      <ImportClients canWrite={ctx.canWrite && hasRank(ctx.role, getModule('crm')!.write)} />
    </>
  );
}

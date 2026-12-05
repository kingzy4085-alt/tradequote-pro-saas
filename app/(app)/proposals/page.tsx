import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ButtonLink, Panel, PageHeader } from '@/components/ui';
import { formatMoney, formatValue } from '@/lib/format';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Proposals · Scope Iron Pro' };

export default async function ProposalsPage() {
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;
  const mod = getModule('proposals')!;
  if (!hasRank(ctx.role, mod.read)) notFound();

  const [{ data: canonical, error: canonicalError }, { data: legacy, error: legacyError }] = await Promise.all([
    ctx.supabase.from('proposal_headers').select('id, title, status, total, valid_until, created_at').order('created_at', { ascending: false }),
    ctx.supabase.from('proposals').select('id, title, status, total_amount, valid_until, created_at').order('created_at', { ascending: false }),
  ]);
  if (canonicalError || legacyError) throw new Error('Could not load proposals.');

  const rows = [
    ...(canonical ?? []).map((proposal) => ({
      id: proposal.id,
      title: proposal.title,
      status: String(proposal.status).toLowerCase() === 'pending' ? 'Sent' : String(proposal.status).charAt(0).toUpperCase() + String(proposal.status).slice(1),
      total: proposal.total,
      valid_until: proposal.valid_until,
      created_at: proposal.created_at,
    })),
    ...(legacy ?? []).filter((proposal) => !(canonical ?? []).some((current) => current.id === proposal.id)).map((proposal) => ({
      id: proposal.id,
      title: proposal.title,
      status: proposal.status,
      total: proposal.total_amount,
      valid_until: proposal.valid_until,
      created_at: proposal.created_at,
    })),
  ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  return (
    <>
      <PageHeader title="Proposals" subtitle="Client-facing quotes and estimates converted to proposals." actions={<ButtonLink variant="secondary" href="/pipeline">Quote Pipeline</ButtonLink>} />
      {rows.length === 0 ? (
        <Panel><p className="text-slate-300">No proposals yet.</p></Panel>
      ) : (
        <div className="space-y-3">
          {rows.map((proposal) => (
            <Link key={proposal.id} href={`/proposals/${proposal.id}`} className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-4 hover:border-slate-600 sm:flex-row sm:items-center sm:justify-between">
              <span>
                <span className="block font-semibold text-white">{proposal.title}</span>
                <span className="block text-sm text-slate-400">{proposal.status} · {formatValue('date', String(proposal.created_at).slice(0, 10))}</span>
              </span>
              <span className="font-semibold text-slate-200">{formatMoney(proposal.total)}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

import { notFound, redirect } from 'next/navigation';
import { Alert, ButtonLink, PageHeader } from '@/components/ui';
import { companyToday } from '@/lib/alerts';
import { getPageContext, type AppContext } from '@/lib/context';
import { FOLLOW_UP_DAYS, daysAgo, followUpsDue } from '@/lib/followups';
import { getModule } from '@/lib/modules';
import { toCard, type PipelineCard, type PipelineKind } from '@/lib/pipeline';
import { hasRank } from '@/lib/roles';
import PipelineBoard from './pipeline-board';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Quote Pipeline · Scope Iron Pro' };

// The newest of each. Past this the board says so and points at the full lists.
const PER_KIND = 150;
// Sent quotes old enough to chase are loaded on top of that, so the follow-up list doesn't miss the ones that matter most.
const WAITING_PER_KIND = 100;

const COLUMNS: Record<PipelineKind, string> = {
  estimates: 'id, title, status, created_at',
  proposals: 'id, title, status, total, valid_until, created_at',
};

/** As the signed-in user: row security decides which quotes come back. */
async function loadKind(ctx: AppContext, kind: PipelineKind, today: string): Promise<{ cards: PipelineCard[]; more: boolean } | null> {
  const table = kind === 'estimates' ? 'estimate_headers' : 'proposal_headers';
  const sentStatus = kind === 'estimates' ? 'sent' : 'pending';
  const ageColumn = 'created_at';
  const [recent, waiting] = await Promise.all([
    (kind === 'estimates'
      ? ctx.supabase.from(table).select(COLUMNS[kind]).in('status', ['draft', 'sent'])
      : ctx.supabase.from(table).select(COLUMNS[kind])).order(ageColumn, { ascending: false }).limit(PER_KIND + 1),
    ctx.supabase
      .from(table)
      .select(COLUMNS[kind])
      .eq('status', sentStatus)
      .lt(ageColumn, daysAgo(today, FOLLOW_UP_DAYS - 1))
      .order(ageColumn, { ascending: true })
      .limit(WAITING_PER_KIND),
  ]);
  if (recent.error || waiting.error) {
    console.error(`Could not load ${kind} for the pipeline`, recent.error ?? waiting.error);
    return null;
  }
  const rows = (recent.data ?? []) as unknown as Record<string, unknown>[];
  const selected = rows.slice(0, PER_KIND);
  const cards = await Promise.all(selected.map(async (row) => {
    if (kind !== 'estimates') return toCard(kind, row);
    const { data, error } = await ctx.supabase.rpc('estimate_totals', { p_estimate: String(row.id) });
    if (error) {
      console.error('Could not calculate an estimate total for the pipeline', error);
      return null;
    }
    const totals = Array.isArray(data) ? data[0] : data;
    return toCard(kind, { ...row, total_amount: totals?.total ?? null, updated_at: row.created_at });
  }));
  if (cards.some((card) => card === null)) return null;
  const validCards = cards.filter((card): card is PipelineCard => card !== null);
  const seen = new Set(validCards.map((c) => c.id));
  for (const row of (waiting.data ?? []) as unknown as Record<string, unknown>[]) {
    if (!seen.has(String(row.id))) {
      if (kind !== 'estimates') validCards.push(toCard(kind, row));
      else {
        const { data, error } = await ctx.supabase.rpc('estimate_totals', { p_estimate: String(row.id) });
        if (error) {
          console.error('Could not calculate an estimate total for the pipeline', error);
          return null;
        }
        const totals = Array.isArray(data) ? data[0] : data;
        validCards.push(toCard(kind, { ...row, total_amount: totals?.total ?? null, updated_at: row.created_at }));
      }
    }
  }
  return { cards: validCards, more: rows.length > PER_KIND };
}

/** Client emails for the quotes due a follow-up, by client id. Without them the list still works, minus the email link. */
async function loadEmails(ctx: AppContext, cards: PipelineCard[], today: string): Promise<Record<string, string>> {
  const crm = getModule('crm')!;
  const ids = [...new Set(followUpsDue(cards, today).map((f) => f.card.client_id).filter((id): id is string => !!id))];
  if (!ids.length || !hasRank(ctx.role, crm.read)) return {};
  const { data, error } = await ctx.supabase.from(crm.table).select('id, email').in('id', ids);
  if (error) {
    console.error('Could not load client emails for follow-ups', error);
    return {};
  }
  const emails: Record<string, string> = {};
  for (const row of (data ?? []) as { id: string; email: string | null }[]) if (row.email) emails[row.id] = row.email;
  return emails;
}

export default async function PipelinePage() {
  const result = await getPageContext();
  if (result.status !== 'ok') redirect('/login');
  const { ctx } = result;

  const estimates = getModule('estimates')!;
  const proposals = getModule('proposals')!;
  if (!hasRank(ctx.role, estimates.read) || !hasRank(ctx.role, proposals.read)) notFound();

  // The company's date, not the server's
  const today = companyToday(ctx.company.province);
  const [est, prop] = await Promise.all([loadKind(ctx, 'estimates', today), loadKind(ctx, 'proposals', today)]);
  const cards = [...(est?.cards ?? []), ...(prop?.cards ?? [])];
  const emails = await loadEmails(ctx, cards, today);
  const canMove = { estimates: false, proposals: false };
  const canCreateEstimate = ctx.canWrite && hasRank(ctx.role, estimates.write);

  return (
    <>
      <PageHeader
        title="Quote Pipeline"
        subtitle="Every estimate and proposal by stage. Open a card to review its details and continue its workflow."
        actions={canCreateEstimate ? <ButtonLink href="/estimates">+ New Estimate</ButtonLink> : undefined}
      />
      {(!est || !prop) && (
        <div className="mb-6">
          <Alert>{!est && !prop ? 'The pipeline could not be loaded.' : `${!est ? 'Estimates' : 'Proposals'} could not be loaded, so the board is missing them.`} Reload the page to try again.</Alert>
        </div>
      )}
      {(est?.more || prop?.more) && (
        <div className="mb-6">
          <Alert tone="info">
            Showing the {PER_KIND} most recently changed {est?.more && prop?.more ? 'estimates and proposals' : est?.more ? 'estimates' : 'proposals'}, plus sent quotes still waiting on a client. Older ones are on their own lists.
          </Alert>
        </div>
      )}
      <PipelineBoard initial={cards} canMove={canMove} today={today} emails={emails} companyName={ctx.company.name} />
    </>
  );
}

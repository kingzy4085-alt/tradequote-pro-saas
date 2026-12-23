// The funnel scoreboard: aggregate counts and rates only, behind the cron secret.
// Funnel steps are period counts from the growth_scoreboard view; activation is a
// cohort view computed read-only from companies/estimates/proposal_shares. No
// address, name, or company id ever appears in the answer. Definitions, privacy
// rules and honest limits: docs/funnel-scoreboard.md.
import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { requireCron } from '@/lib/cron';
import {
  activationFromRecords,
  buildScoreboard,
  type ActivationCompany,
  type ActivationEstimate,
  type ActivationShare,
  type ScoreboardRow,
} from '@/lib/funnel';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const PAGE = 1000;
type Admin = ReturnType<typeof createSupabaseAdminClient>;

async function pageAll<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/** Activation for companies that signed up in the window. Read-only; ids join rows in memory and are never returned. */
async function activation(admin: Admin, sinceIso: string, now: Date) {
  const companies = await pageAll<ActivationCompany>((a, b) =>
    admin
      .from('companies')
      .select('id, created_at, subscription_status, stripe_subscription_id')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: true })
      .range(a, b)
  );
  const ids = companies.map((c) => c.id);
  const estimates: ActivationEstimate[] = [];
  const shares: ActivationShare[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    estimates.push(
      ...(await pageAll<ActivationEstimate>((a, b) =>
        admin.from('estimates').select('company_id, title, created_at').in('company_id', chunk).order('created_at', { ascending: true }).range(a, b)
      ))
    );
    shares.push(
      ...(await pageAll<ActivationShare>((a, b) =>
        admin
          .from('proposal_shares')
          .select('company_id, proposal_id, created_at, decision, decided_at')
          .in('company_id', chunk)
          .order('created_at', { ascending: true })
          .range(a, b)
      ))
    );
  }
  return activationFromRecords({ companies, estimates, shares, now });
}

/** The funnel for the last `days` days (30 by default), in order, with rates, splits, daily totals and activation. */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const asked = Number(new URL(request.url).searchParams.get('days') ?? 30);
  const days = Number.isInteger(asked) && asked >= 1 && asked <= 366 ? asked : 30;
  const now = new Date();
  const sinceDay = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const admin = createSupabaseAdminClient();
  let rows: ScoreboardRow[];
  try {
    rows = await pageAll<ScoreboardRow>((from, to) => {
      let query = admin.from('growth_scoreboard').select('day, type, trade, province, campaign, total').gt('day', sinceDay);
      for (const column of ['day', 'type', 'trade', 'province', 'campaign']) query = query.order(column, { ascending: true });
      return query.range(from, to);
    });
  } catch (err) {
    console.error('Scoreboard could not be read', err);
    return jsonError(500, 'The scoreboard could not be read. Check that its database file has been applied.');
  }
  const { funnel, auxiliary, daily } = buildScoreboard(rows);
  // Activation failing (a table not there yet, say) must not take the funnel down with it,
  // and must not be reported as zeros: null plus the reason is the honest answer.
  let activationScore: ReturnType<typeof activationFromRecords> | null = null;
  let activationError: string | null = null;
  try {
    activationScore = await activation(admin, new Date(now.getTime() - days * 86_400_000).toISOString(), now);
  } catch (err) {
    activationError = err instanceof Error ? err.message : 'activation could not be read';
    console.error('Activation could not be read', err);
  }
  return NextResponse.json(
    {
      days,
      generated_at: now.toISOString(),
      basis: {
        funnel: 'period_counts_not_cohort',
        campaign: 'first_tagged_touch',
        activation: 'signup_cohort_in_window',
        note: 'Rates divide period counts; the same person is not tracked across steps. See docs/funnel-scoreboard.md.',
      },
      funnel,
      auxiliary,
      daily,
      activation: activationScore,
      activation_error: activationError,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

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
import { reginaDayStart } from '@/lib/outreach-report';
import { buildOutreachFunnel, SITE_EVENT_TYPES, type FunnelEmailEvent, type FunnelSend, type FunnelSiteEvent } from '@/lib/outreach-funnel';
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
async function activation(admin: Admin, sinceIso: string, untilIso: string, now: Date) {
  const companies = await pageAll<ActivationCompany>((a, b) =>
    admin
      .from('companies')
      .select('id, created_at, subscription_status, stripe_subscription_id')
      .gte('created_at', sinceIso)
      .lt('created_at', untilIso)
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

/**
 * The cold-email funnel for emails sent in the window. Their opens and clicks count whenever they came;
 * site visits and signups count when they happened inside the window.
 */
async function outreachFunnel(admin: Admin, sinceIso: string, untilIso: string) {
  const [sends, emailEvents, siteEvents] = await Promise.all([
    pageAll<FunnelSend>((a, b) =>
      admin
        .from('outreach_send_log')
        .select('id, lead_id, template, provider_message_id, created_at')
        .eq('outcome', 'sent')
        .neq('consent_basis', 'seed_test')
        .gte('created_at', sinceIso)
        .lt('created_at', untilIso)
        .order('id', { ascending: true })
        .range(a, b)
    ),
    pageAll<FunnelEmailEvent>((a, b) =>
      admin
        .from('outreach_email_events')
        .select('id, provider_message_id, event, proxy_open, link_path, occurred_at')
        .eq('is_test', false)
        .gte('occurred_at', sinceIso)
        .order('id', { ascending: true })
        .range(a, b)
    ),
    pageAll<FunnelSiteEvent>((a, b) =>
      admin
        .from('growth_events')
        .select('key, type, campaign, data, occurred_at')
        .in('type', SITE_EVENT_TYPES)
        .gte('occurred_at', sinceIso)
        .lt('occurred_at', untilIso)
        .order('key', { ascending: true })
        .range(a, b)
    ),
  ]);
  const ids = [...new Set(sends.map((s) => s.lead_id))];
  const trades = new Map<string, string | null>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from('outreach_leads').select('id, trade').in('id', ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const l of (data ?? []) as { id: string; trade: string | null }[]) trades.set(l.id, l.trade);
  }
  return buildOutreachFunnel({ sends, trades, emailEvents, siteEvents, window: { since: Date.parse(sinceIso), until: Date.parse(untilIso) } });
}

/** A real calendar day: 2026-02-30 and 2026-13-01 are not. */
function isDay(s: string | null): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const at = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(s);
}

/** The funnel for the last `days` days (30 by default), or from `from` to `to` (Regina days, both included), in order, with rates, splits, daily totals and activation. */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const [from, to] = [params.get('from'), params.get('to')];
  const ranged = from !== null || to !== null;
  if (ranged && !(isDay(from) && isDay(to) && from <= to)) return jsonError(400, 'Give both from and to as YYYY-MM-DD, with from first.');
  const asked = Number(params.get('days') ?? 30);
  const days = Number.isInteger(asked) && asked >= 1 && asked <= 366 ? asked : 30;
  const now = new Date();
  const sinceDay = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const sinceIso = ranged ? reginaDayStart(from!).toISOString() : new Date(now.getTime() - days * 86_400_000).toISOString();
  const untilIso = ranged ? new Date(reginaDayStart(to!).getTime() + 86_400_000).toISOString() : now.toISOString();
  const admin = createSupabaseAdminClient();
  let rows: ScoreboardRow[];
  try {
    rows = await pageAll<ScoreboardRow>((a, b) => {
      const view = admin.from('growth_scoreboard').select('day, type, trade, province, campaign, total');
      let query = ranged ? view.gte('day', from!).lte('day', to!) : view.gt('day', sinceDay);
      for (const column of ['day', 'type', 'trade', 'province', 'campaign']) query = query.order(column, { ascending: true });
      return query.range(a, b);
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
    activationScore = await activation(admin, sinceIso, untilIso, now);
  } catch (err) {
    activationError = err instanceof Error ? err.message : 'activation could not be read';
    console.error('Activation could not be read', err);
  }
  let outreach: Awaited<ReturnType<typeof outreachFunnel>> | null = null;
  let outreachError: string | null = null;
  try {
    outreach = await outreachFunnel(admin, sinceIso, untilIso);
  } catch (err) {
    outreachError = 'the outreach numbers could not be read';
    console.error('Outreach funnel could not be read', err);
  }
  return NextResponse.json(
    {
      ...(ranged ? { from, to } : { days }),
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
      outreach,
      outreach_error: outreachError,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

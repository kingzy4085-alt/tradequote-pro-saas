import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/api';
import { requireCron } from '@/lib/cron';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const ORDER = ['landing_viewed', 'calculator_started', 'calculator_completed', 'lead_captured', 'demo_completed', 'trial_started', 'first_quote_created', 'proposal_sent', 'proposal_signed', 'change_order_signed', 'progress_invoice_created', 'subscription_started', 'payment_failed', 'subscription_cancelled'];
const PAGE = 1000;
type Line = { day: string; type: string; trade: string; province: string; campaign: string; total: number };

function split(list: Line[], key: 'trade' | 'province' | 'campaign') {
  const sums: Record<string, number> = {};
  for (const r of list) sums[r[key] || 'unknown'] = (sums[r[key] || 'unknown'] ?? 0) + r.total;
  return sums;
}

/** The funnel for the last `days` days (30 by default), in order, with each step split by trade, province and campaign. */
export async function GET(request: Request) {
  const denied = requireCron(request);
  if (denied) return denied;
  const asked = Number(new URL(request.url).searchParams.get('days') ?? 30);
  const days = Number.isInteger(asked) && asked >= 1 && asked <= 366 ? asked : 30;
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const admin = createSupabaseAdminClient();
  const rows: Line[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = admin.from('growth_scoreboard').select('day, type, trade, province, campaign, total').gt('day', since);
    for (const column of ['day', 'type', 'trade', 'province', 'campaign']) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) {
      console.error('Scoreboard could not be read', error);
      return jsonError(500, 'The scoreboard could not be read. Check that its database file has been applied.');
    }
    rows.push(...((data ?? []) as Line[]));
    if ((data ?? []).length < PAGE) break;
  }
  const funnel = ORDER.map((step) => {
    const list = rows.filter((r) => r.type === step);
    return { step, total: list.reduce((n, r) => n + r.total, 0), by_trade: split(list, 'trade'), by_province: split(list, 'province'), by_campaign: split(list, 'campaign') };
  });
  return NextResponse.json({ days, funnel, daily: rows }, { headers: { 'Cache-Control': 'no-store' } });
}

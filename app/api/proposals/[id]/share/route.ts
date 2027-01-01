import { NextResponse } from 'next/server';
import { dbError, jsonError, requireApi } from '@/lib/api';
import type { AppContext } from '@/lib/context';
import { env } from '@/lib/env';
import { getModule } from '@/lib/modules';
import { hashPortalToken, newPortalToken, portalUrl, shareStatus, type ShareRow } from '@/lib/portal';
import { FOLLOW_UP_COLUMNS, followUpStatus, remindersEnabled, type FollowUp, type FollowUpStatus } from '@/lib/proposal-follow-ups';
import { recordIdSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const proposals = getModule('proposals')!;
type Params = { params: Promise<{ id: string }> };

const SHARE_COLUMNS = 'id, created_at, expires_at, revoked_at, first_viewed_at, decided_at, decision, signer_name, decline_reason';

/** Where the reminders for an emailed link stand. Null for a copied link, and quiet whenever it can't be read: the link itself matters more. */
async function followUp(ctx: AppContext, proposalId: string, share: ShareRow & { id: string }): Promise<FollowUpStatus | null> {
  try {
    const { data: row, error } = await ctx.supabase.from('proposal_follow_ups').select(FOLLOW_UP_COLUMNS).eq('share_id', share.id).maybeSingle();
    if (error || !row) return null;
    const [proposal, enabled] = await Promise.all([ctx.supabase.from('proposals').select('status, valid_until').eq('id', proposalId).maybeSingle(), remindersEnabled(ctx.supabase, ctx.company.id)]);
    if (!proposal.data || enabled === null) return null;
    return followUpStatus(row as unknown as FollowUp, { share, proposal: proposal.data, company: { province: ctx.company.province, proposal_reminders: enabled }, canWrite: ctx.canWrite });
  } catch {
    return null;
  }
}

// Where the newest client link for this proposal stands. Never the link itself: only its hash is kept.
export async function GET(_request: Request, { params }: Params) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: proposals.read });
  if (ctx instanceof Response) return ctx;
  const { data, error } = await ctx.supabase.from('proposal_shares').select(SHARE_COLUMNS).eq('proposal_id', resolvedParams.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) return dbError(error, 'loading the client link');
  if (!data) return NextResponse.json({ data: { status: shareStatus(null), share: null, follow_up: null } });
  const { id, ...share } = data as ShareRow & { id: string };
  return NextResponse.json({ data: { status: shareStatus(share), share, follow_up: await followUp(ctx, resolvedParams.id, { id, ...share }) } });
}

// Makes a new link and returns it once. Any earlier link for this proposal stops working.
export async function POST(_request: Request, { params }: Params) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: proposals.write, write: true });
  if (ctx instanceof Response) return ctx;

  const token = newPortalToken();
  const { data: expires, error } = await ctx.supabase.rpc('create_proposal_share', { p_proposal: resolvedParams.id, p_token_hash: hashPortalToken(token) });
  if (error) return dbError(error, 'creating the client link');
  return NextResponse.json({ data: { url: portalUrl(env.siteUrl(), token), expires_at: expires } }, { status: 201 });
}

// Turns the link off
export async function DELETE(_request: Request, { params }: Params) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: proposals.write, write: true });
  if (ctx instanceof Response) return ctx;
  const { error } = await ctx.supabase.rpc('revoke_proposal_share', { p_proposal: resolvedParams.id });
  if (error) return dbError(error, 'turning off the client link');
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { emailSettings } from '@/lib/automation';
import { sendEmail } from '@/lib/email';
import { getModule } from '@/lib/modules';
import { hashPortalToken, newPortalToken, portalUrl } from '@/lib/portal';
import { proposalSender, renderProposalEmail } from '@/lib/proposal-email';
import { consumeUserRateLimit } from '@/lib/rate-limit';
import { recordIdSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const proposals = getModule('proposals')!;
type Params = { params: Promise<{ id: string }> };

const Body = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address for the client.').max(320) });

/**
 * Makes a new client link and emails it to the client. Only the address comes from the caller; the
 * words come from the saved proposal. The link is returned too, so a mail problem never strands it.
 */
export async function POST(request: Request, { params }: Params) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) return jsonError(404, 'Not found');
  const ctx = await requireApi({ minRank: proposals.write, write: true });
  if (ctx instanceof Response) return ctx;

  let email: string;
  try {
    const parsed = Body.safeParse(await readJson(request, 5_000));
    if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
    email = parsed.data.email;
  } catch {
    return jsonError(400, 'Invalid request');
  }

  // Everything that can refuse comes before the new link, because making one turns the old one off
  const settings = emailSettings();
  if (!settings) return jsonError(503, 'Email is not set up yet. Make a link and send it yourself.');

  const [proposal, company] = await Promise.all([
    ctx.supabase.from('proposals').select('title, client_name, valid_until').eq('id', resolvedParams.id).maybeSingle(),
    ctx.supabase.from('companies').select('name, phone, email, address, province').eq('id', ctx.company.id).maybeSingle(),
  ]);
  if (proposal.error) return dbError(proposal.error, 'loading the proposal');
  if (company.error) return dbError(company.error, 'loading your company');
  if (!proposal.data) return jsonError(404, 'Not found');

  // Shares the hourly allowance for team invitations: both send our email to an address someone typed in
  if (!(await consumeUserRateLimit(ctx.supabase, 'invite'))) return jsonError(429, 'Too many emails for now. Make a link and send it yourself, or try again in an hour.');

  const token = newPortalToken();
  const { data: expires, error } = await ctx.supabase.rpc('create_proposal_share', { p_proposal: resolvedParams.id, p_token_hash: hashPortalToken(token) });
  if (error) return dbError(error, 'creating the client link');

  const url = portalUrl(settings.siteUrl, token);
  const from = company.data ?? { name: ctx.company.name, phone: null, email: null, address: null, province: null };
  const result = await sendEmail(
    { ...settings.config, from: proposalSender(from.name, settings.config.from, settings.sender.business), replyTo: from.email?.trim() || settings.config.replyTo },
    { to: email, ...renderProposalEmail({ company: from, proposal: proposal.data, url, expiresAt: typeof expires === 'string' ? expires : null, province: from.province, business: settings.sender.business }) },
  );
  if (!result.ok) console.error(`Proposal email failed: ${result.error}`);
  return NextResponse.json({ data: { url, expires_at: expires, sent: result.ok, uncertain: !result.ok && result.uncertain === true } }, { status: 201 });
}

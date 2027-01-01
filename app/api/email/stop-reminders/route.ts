import { NextResponse } from 'next/server';
import { z } from 'zod';
import { env } from '@/lib/env';
import { stopRemindersPath, verifyStopToken } from '@/lib/proposal-follow-ups';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const Params = z.object({ c: z.string().uuid(), e: z.string().trim().toLowerCase().email().max(320), t: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
type Link = z.infer<typeof Params>;

function page(title: string, message: string, form?: Link, status = 200) {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  const button = form
    ? `<form method="post" action="${esc(stopRemindersPath(form.c, form.e, form.t))}"><button style="margin-top:16px;min-height:48px;background:#f59e0b;color:#020617;border:0;border-radius:8px;padding:12px 20px;font-weight:bold;font-size:16px;cursor:pointer">Stop reminders</button></form>`
    : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title></head>
<body style="margin:0;background:#020617;color:#f8fafc;font-family:Arial,Helvetica,sans-serif"><main style="max-width:480px;margin:15vh auto;padding:0 16px;overflow-wrap:anywhere">
<h1 style="font-size:24px">${esc(title)}</h1><p style="color:#cbd5e1;line-height:1.5">${esc(message)}</p>${button}<p style="margin-top:32px;color:#94a3b8;font-size:13px">Scope Iron Pro</p></main></body></html>`;
  return new NextResponse(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/** The link's company and address, or null unless this server signed exactly that pair. */
function check(request: Request): Link | null {
  const url = new URL(request.url);
  const parsed = Params.safeParse({ c: url.searchParams.get('c'), e: url.searchParams.get('e'), t: url.searchParams.get('t') });
  const secret = env.proposalLinkSecret();
  return parsed.success && secret && verifyStopToken(parsed.data.c, parsed.data.e, parsed.data.t, secret) ? parsed.data : null;
}

const notValid = () => page('Link not valid', 'This link is incomplete or has been changed. Reply to the email and ask the company to stop.', undefined, 400);

async function companyName(admin: ReturnType<typeof createSupabaseAdminClient>, id: string): Promise<string> {
  const { data } = await admin.from('companies').select('name').eq('id', id).maybeSingle();
  return (data as { name?: string } | null)?.name?.trim() || 'this company';
}

// The link in a proposal reminder opens this confirmation page and changes nothing, because mail scanners follow links
export async function GET(request: Request) {
  const link = check(request);
  if (!link) return notValid();
  const name = await companyName(createSupabaseAdminClient(), link.c);
  return page(`Stop reminders from ${name}?`, `We'll stop emailing ${link.e} reminders about proposals from ${name}. Any proposal you already have still opens from its link.`, link);
}

// Also what Gmail and Outlook call for one-click unsubscribe (List-Unsubscribe-Post). Stops this one company's
// reminders and nothing else: other contractors' mail and the general unsubscribe list are not touched.
export async function POST(request: Request) {
  const link = check(request);
  if (!link) return notValid();
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from('proposal_reminder_opt_outs').insert({ company_id: link.c, email: link.e });
  // 23505: already stopped. 23503: the company closed its account, so there is nobody left to send any.
  if (error && error.code !== '23505' && error.code !== '23503') {
    console.error(`Stop reminders failed (${error.code ?? 'no code'})`);
    return page('Something went wrong', 'We could not save that. Please try again, or reply to the email and ask the company to stop.', undefined, 500);
  }
  // What the contractor sees on the proposal. The sender checks the list above, so a failure here never un-saves the choice.
  const { error: markError } = await admin.from('proposal_follow_ups').update({ stopped_reason: 'opted_out' }).eq('company_id', link.c).eq('recipient', link.e).is('stopped_reason', null);
  if (markError) console.error(`Stopped reminders could not be marked on the proposals (${markError.code ?? 'no code'})`);
  const name = await companyName(admin, link.c);
  return page('Reminders are off', `${link.e} won't get any more proposal reminders from ${name}.`);
}

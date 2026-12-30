import { NextResponse } from 'next/server';
import { authorizedWebhook, webhookSecret } from '@/lib/brevo-events';
import { authorizedCron } from '@/lib/cron';
import { parseInboundPayload, recordInboundReply } from '@/lib/inbound-reply';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 1_000_000;

/**
 * Where an inbound relay reports replies it saw in the reply-to inbox: Brevo Inbound Parsing pointed at a
 * subdomain whose mail is routed to it, or an n8n mailbox trigger watching support@scopeiron.ca. Brevo's
 * transactional webhook has no reply event, so without a relay pointed here (or a person recording replies
 * through the outreach cron route) a reply is just an email in an inbox nobody's process reads, and the
 * lead's follow-ups keep going. See docs/reply-handling.md for the setup options and the manual path.
 *
 * Takes either secret: the cron secret n8n already holds for the outreach workflow, so the relay needs no new
 * one, or BREVO_WEBHOOK_SECRET (32+ characters) for Brevo's own relay. With neither set it answers 503; with
 * neither in the request, 401. Recording never sends anything: a reply ends the lead's sequence, and an opt-out
 * also suppresses the address (lib/inbound-reply.ts). The reply text is never stored or echoed back: only its
 * sender, and the subject as the marking's note. A database failure answers 500, so the relay tries again.
 */
function allowed(request: Request): 'yes' | 'no' | 'not configured' {
  let cron: boolean | null = null;
  try {
    cron = authorizedCron(request);
  } catch {
    // CRON_SECRET is not set; the webhook secret may still be
  }
  const secret = webhookSecret();
  if (cron === null && !secret) return 'not configured';
  return cron || (secret && authorizedWebhook(request.headers.get('authorization'), secret)) ? 'yes' : 'no';
}

export async function POST(request: Request) {
  const access = allowed(request);
  if (access === 'not configured') {
    console.error('Inbound reply endpoint is not configured: set CRON_SECRET, or a BREVO_WEBHOOK_SECRET of 32 or more characters');
    return NextResponse.json({ ok: false, error: 'Not configured' }, { status: 503 });
  }
  if (access === 'no') {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return NextResponse.json({ ok: false, error: 'Too large' }, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ ok: false, error: 'Too large' }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: 'Body must be JSON' }, { status: 400 });
  }
  const replies = parseInboundPayload(body);
  if (!replies.length) return NextResponse.json({ ok: false, error: 'No reply with a usable sender address' }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const results = [];
  for (const reply of replies) {
    const marked = await recordInboundReply(admin, reply);
    results.push({ email: marked.email ?? reply.email, ok: marked.ok, status: marked.status ?? null, suppressed: marked.suppressed === true, leadFound: marked.leadFound ?? null, ignored: marked.ignored ?? null });
  }
  const ok = results.every((r) => r.ok);
  return NextResponse.json({ ok, recorded: results.filter((r) => r.ok && !r.ignored).length, results }, { status: ok ? 200 : 500 });
}

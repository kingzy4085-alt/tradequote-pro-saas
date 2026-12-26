import { NextResponse } from 'next/server';
import { authorizedWebhook, EmailEventsNotReady, ingestBrevoEvents, MAX_EVENTS_PER_CALL, webhookSecret } from '@/lib/brevo-events';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 1_000_000;

/**
 * Brevo's transactional webhook (delivered, opened, click, bounces, spam, unsubscribed), and replies from an
 * inbound relay if one is set up. See lib/brevo-events.ts for what is stored and what it changes.
 *
 * Fails closed: without BREVO_WEBHOOK_SECRET (32+ characters) it answers 503 and stores nothing; without the
 * secret in the request it answers 401. Brevo does not retry a 5xx: its docs say any 5xx, and any 4xx but 429, stops
 * its retries and discards the event. So the secret and the table must be in place before Brevo points here. A
 * repeated delivery never stores an event twice.
 */
export async function POST(request: Request) {
  const secret = webhookSecret();
  if (!secret) {
    console.error('Brevo webhook is not configured: BREVO_WEBHOOK_SECRET is missing or shorter than 32 characters');
    return NextResponse.json({ ok: false, error: 'Not configured' }, { status: 503 });
  }
  if (!authorizedWebhook(request.headers.get('authorization'), secret)) {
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
  // One event, or Brevo's batched delivery (an array)
  const events = Array.isArray(body) ? body : [body];
  if (events.length > MAX_EVENTS_PER_CALL) return NextResponse.json({ ok: false, error: `At most ${MAX_EVENTS_PER_CALL} events per call` }, { status: 413 });

  try {
    const summary = await ingestBrevoEvents(createSupabaseAdminClient(), events);
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    if (err instanceof EmailEventsNotReady) {
      console.error('Brevo webhook: outreach_email_events does not exist yet (apply 20261225120000_outreach_email_events.sql)');
      return NextResponse.json({ ok: false, error: 'Not ready' }, { status: 503 });
    }
    console.error('Brevo webhook failed', err instanceof Error ? err.message : 'unknown error');
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

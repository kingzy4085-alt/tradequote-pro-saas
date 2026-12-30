// Self-closing reply handling: a reply or an opt-out — however it is heard — must end the lead's sequence
// before the next follow-up goes out. Covers the three gaps this change closes: suppress() missing
// mixed-case lead addresses, webhook replies that could only be matched by the send's own message id, and
// plain-email replies/opt-outs having no recording path at all. The database is a fake; nothing is sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST as inboundPOST } from '@/app/api/email/inbound-reply/route';
import { ingestBrevoEvents, parseBrevoEvent } from '@/lib/brevo-events';
import { isOptOutMessage, parseInboundPayload, recordInboundReply } from '@/lib/inbound-reply';
import { suppress } from '@/lib/suppressions';
import { isPublicPath } from '@/middleware';

const SECRET = 'w'.repeat(40);
const NOW = new Date('2026-12-30T12:00:00Z');
const TS = Math.floor(NOW.getTime() / 1000) - 600;
const MID = '202612251700.1234567@smtp-relay.mailin.fr';

function world(extra: Record<string, Record<string, unknown>[]> = {}) {
  return fakeSupabase(
    {
      outreach_email_events: [],
      outreach_send_log: [
        { id: 'log1', lead_id: 'lead1', email: 'owner@sparky.ca', template: 'step-1-electrical', consent_basis: 'published_business_address', outcome: 'sent', provider_message_id: `<${MID}>` },
      ],
      outreach_leads: [
        { id: 'lead1', email: 'owner@sparky.ca', trade: 'electrical', status: 'sent' },
        // Stored mixed-case, as provider-history imports left some addresses
        { id: 'lead2', email: 'Boss@Pipes.ca', trade: 'plumbing', status: 'sent' },
        { id: 'lead3', email: 'crew@hvac.ca', trade: 'hvac', status: 'processing' },
      ],
      outreach_suppressions: [],
      ...extra,
    },
    { keys: { outreach_email_events: 'event_key' } },
  );
}
type World = ReturnType<typeof world>;
const lead = (w: World, id: string) => (w.tables.outreach_leads as Record<string, unknown>[]).find((l) => l.id === id);

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async () => {
    throw new Error('nothing should be sent');
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('suppress closes the sequence for any stored case', () => {
  it('moves a mixed-case lead out of the queue on unsubscribe, and a processing lead on bounce', async () => {
    const w = world();
    expect(await suppress(w as never, ['boss@pipes.ca'], 'unsubscribe', 'brevo_webhook')).toBe(true);
    expect(lead(w, 'lead2')).toMatchObject({ status: 'unsubscribed' });
    expect(await suppress(w as never, ['crew@hvac.ca'], 'bounce', 'brevo_webhook')).toBe(true);
    expect(lead(w, 'lead3')).toMatchObject({ status: 'bounced' });
    expect(w.tables.outreach_suppressions).toHaveLength(2);
  });
});

describe('webhook replies that are not the send itself', () => {
  it('takes the matched id from In-Reply-To when the payload names the reply’s own message id', () => {
    const p = parseBrevoEvent({ event: 'reply', email: 'owner@sparky.ca', 'message-id': '<the-reply@mail.example>', 'in-reply-to': `<${MID}>`, ts: TS }, NOW);
    expect(p.ok && p.row.provider_message_id).toBe(MID);
    const refs = parseBrevoEvent({ event: 'replied', email: 'owner@sparky.ca', references: `<other@mail.example> <${MID}>`, ts: TS }, NOW);
    expect(refs.ok && refs.row.provider_message_id).toBe(MID);
  });

  it('marks the lead replied from the sender address alone, with no message id anywhere', async () => {
    const w = world();
    const summary = await ingestBrevoEvents(w as never, [{ event: 'replied', email: 'Owner@Sparky.ca', ts: TS }], NOW);
    expect(summary.repliesMarked).toBe(1);
    expect(lead(w, 'lead1')).toMatchObject({ status: 'replied' });
  });

  it('marks the lead replied when a relay forwards In-Reply-To', async () => {
    const w = world();
    const summary = await ingestBrevoEvents(w as never, [{ event: 'reply', email: 'owner@sparky.ca', 'message-id': '<the-reply@mail.example>', 'in-reply-to': `<${MID}>`, ts: TS }], NOW);
    expect(summary).toMatchObject({ matchedSends: 1, repliesMarked: 1 });
    expect(lead(w, 'lead1')).toMatchObject({ status: 'replied' });
  });

  it('still ends the sequence when replied_at is not in the database yet, instead of throwing the event away', async () => {
    let updates = 0;
    const w = fakeSupabase(
      {
        outreach_email_events: [],
        outreach_send_log: [{ id: 'log1', lead_id: 'lead1', email: 'owner@sparky.ca', template: 'step-1-electrical', consent_basis: 'published_business_address', outcome: 'sent', provider_message_id: `<${MID}>` }],
        outreach_leads: [{ id: 'lead1', email: 'owner@sparky.ca', trade: 'electrical', status: 'sent' }],
        outreach_suppressions: [],
      },
      {
        keys: { outreach_email_events: 'event_key' },
        failOn: ({ table, op }) => (table === 'outreach_leads' && op === 'update' && ++updates === 1 ? { code: '42703', message: 'column "replied_at" does not exist' } : null),
      },
    );
    const summary = await ingestBrevoEvents(w as never, [{ event: 'replied', email: 'owner@sparky.ca', 'message-id': `<${MID}>`, ts: TS }], NOW);
    expect(summary.repliesMarked).toBe(1);
    expect((w.tables.outreach_leads as Record<string, unknown>[])[0]).toMatchObject({ status: 'replied' });
  });

  it('a Brevo unsubscribed event for a mixed-case lead suppresses it and ends its sequence', async () => {
    const w = world();
    const summary = await ingestBrevoEvents(w as never, [{ event: 'unsubscribed', email: 'boss@pipes.ca', ts: TS }], NOW);
    expect(summary.suppressed).toBe(1);
    expect(lead(w, 'lead2')).toMatchObject({ status: 'unsubscribed' });
  });
});

describe('inbound reply recording', () => {
  it('recognises only a whole-message opt-out, never a sentence inside a real reply', () => {
    expect(isOptOutMessage('Re: Your quote tool', 'Unsubscribe')).toBe(true);
    expect(isOptOutMessage(null, '  STOP. ')).toBe(true);
    expect(isOptOutMessage(null, 'Please remove me')).toBe(true);
    expect(isOptOutMessage('Unsubscribe', '')).toBe(true);
    expect(isOptOutMessage('Re: pricing', 'Not interested, we built our own. Please stop emailing.')).toBe(false);
    expect(isOptOutMessage('Re: pricing', 'What does it cost for a crew of six?')).toBe(false);
    expect(isOptOutMessage(null, '')).toBe(false);
  });

  it('parses Brevo Inbound Parsing items and a flat relay payload alike', () => {
    expect(parseInboundPayload({ items: [{ From: { Address: 'Owner@Sparky.ca', Name: 'Pat' }, Subject: 'Re: hi', RawTextBody: 'Tell me more' }] })).toEqual([
      { email: 'owner@sparky.ca', subject: 'Re: hi', text: 'Tell me more' },
    ]);
    expect(parseInboundPayload({ from: 'Pat <boss@pipes.ca>', subject: null, text: 'stop' })).toEqual([{ email: 'boss@pipes.ca', subject: null, text: 'stop' }]);
    expect(parseInboundPayload({ nope: true })).toEqual([]);
    expect(parseInboundPayload('junk')).toEqual([]);
  });

  it('a plain reply ends the sequence without suppressing; a plain opt-out suppresses', async () => {
    const w = world();
    const reply = await recordInboundReply(w as never, { email: 'owner@sparky.ca', subject: 'Re: hi', text: 'What does it cost?' });
    expect(reply).toMatchObject({ ok: true, status: 'replied', suppressed: false });
    expect(lead(w, 'lead1')).toMatchObject({ status: 'replied' });

    const optOut = await recordInboundReply(w as never, { email: 'boss@pipes.ca', subject: 'Re: hi', text: 'Unsubscribe' });
    expect(optOut).toMatchObject({ ok: true, status: 'unsubscribed', suppressed: true });
    expect(lead(w, 'lead2')).toMatchObject({ status: 'unsubscribed' });
    expect(w.tables.outreach_suppressions).toMatchObject([{ email: 'boss@pipes.ca', reason: 'unsubscribe', source: 'manual_reply' }]);
  });
});

describe('POST /api/email/inbound-reply', () => {
  const call = (body: unknown, auth?: string) =>
    inboundPOST(new Request('https://scopeiron.ca/api/email/inbound-reply', { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify(body) }));

  it('is reachable without a session, like the Brevo webhook', () => {
    expect(isPublicPath('/api/email/inbound-reply')).toBe(true);
  });

  it('fails closed: 503 without a configured secret, 401 without the secret, and records nothing', async () => {
    const w = world();
    mocks.admin = w;
    vi.stubEnv('BREVO_WEBHOOK_SECRET', 'short');
    expect((await call({ from: 'owner@sparky.ca', text: 'hi' }, 'Bearer short')).status).toBe(503);
    vi.stubEnv('BREVO_WEBHOOK_SECRET', SECRET);
    expect((await call({ from: 'owner@sparky.ca', text: 'hi' })).status).toBe(401);
    expect(lead(w, 'lead1')).toMatchObject({ status: 'sent' });
  });

  it('records a relayed opt-out and a relayed reply, and never echoes the reply text', async () => {
    const w = world();
    mocks.admin = w;
    vi.stubEnv('BREVO_WEBHOOK_SECRET', SECRET);
    const res = await call(
      { items: [{ From: { Address: 'boss@pipes.ca' }, Subject: 'Re: hi', RawTextBody: 'Unsubscribe' }, { From: { Address: 'owner@sparky.ca' }, Subject: 'Re: hi', RawTextBody: 'Secret pricing question' }] },
      `Bearer ${SECRET}`,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ ok: true, recorded: 2 });
    expect(JSON.stringify(json)).not.toContain('Secret pricing question');
    expect(lead(w, 'lead2')).toMatchObject({ status: 'unsubscribed' });
    expect(lead(w, 'lead1')).toMatchObject({ status: 'replied' });
  });

  it('answers 400 when the payload carries no usable sender', async () => {
    mocks.admin = world();
    vi.stubEnv('BREVO_WEBHOOK_SECRET', SECRET);
    expect((await call({ subject: 'hi', text: 'no sender' }, `Bearer ${SECRET}`)).status).toBe(400);
  });
});

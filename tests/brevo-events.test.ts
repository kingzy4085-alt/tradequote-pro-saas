// Brevo webhook ingestion: parsing, attribution to the engine's sends, idempotency, suppressions, and the
// route's fail-closed auth. The database is a fake and nothing leaves the process.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from './helpers/fake-supabase';

const mocks = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseAdminClient: () => mocks.admin }));

import { POST } from '@/app/api/email/brevo-webhook/route';
import { authorizedWebhook, ingestBrevoEvents, normalizeMessageId, parseBrevoEvent } from '@/lib/brevo-events';
import { isPublicPath } from '@/middleware';

const SECRET = 'w'.repeat(40);
const NOW = new Date('2026-12-25T18:00:00Z');
const TS = Math.floor(NOW.getTime() / 1000) - 600;
const MID = '202612251700.1234567@smtp-relay.mailin.fr';

function world(extra: Record<string, Record<string, unknown>[]> = {}) {
  return fakeSupabase(
    {
      outreach_email_events: [],
      outreach_send_log: [
        { id: 'log1', lead_id: 'lead1', email: 'owner@sparky.ca', template: 'step-2-followup', subject: 'Check it against a job you already priced', consent_basis: 'published_business_address', outcome: 'sent', provider_message_id: `<${MID}>` },
        { id: 'seed', lead_id: '00000000-0000-4000-8000-000000000000', email: 'support@scopeiron.ca', template: 'step-1-intro', consent_basis: 'seed_test', outcome: 'sent', provider_message_id: '<seed@smtp-relay.mailin.fr>' },
      ],
      outreach_leads: [
        { id: 'lead1', email: 'owner@sparky.ca', trade: 'Electrical contractor', status: 'sent' },
        { id: 'lead2', email: 'done@pipes.ca', trade: 'plumbing', status: 'unsubscribed' },
      ],
      outreach_suppressions: [],
      ...extra,
    },
    { keys: { outreach_email_events: 'event_key' } },
  );
}
type World = ReturnType<typeof world>;
const events = (w: World) => w.tables.outreach_email_events as Record<string, unknown>[];
const event = (e: Record<string, unknown>) => ({ email: 'owner@sparky.ca', 'message-id': `<${MID}>`, ts: TS, ts_event: TS + 5, ...e });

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

describe('parseBrevoEvent', () => {
  it('maps Brevo event names, keeping bounce type and proxy opens apart', () => {
    const kind = (name: string) => {
      const p = parseBrevoEvent(event({ event: name }), NOW);
      return p.ok ? [p.row.event, p.row.bounce_type, p.row.proxy_open] : p.ignored;
    };
    expect(kind('delivered')).toEqual(['delivered', null, false]);
    expect(kind('unique_opened')).toEqual(['opened', null, false]);
    expect(kind('unique_proxy_open')).toEqual(['opened', null, true]);
    expect(kind('click')).toEqual(['clicked', null, false]);
    expect(kind('hard_bounce')).toEqual(['bounced', 'hard', false]);
    expect(kind('softBounce')).toEqual(['bounced', 'soft', false]);
    expect(kind('spam')).toEqual(['complained', null, false]);
    expect(kind('unsubscribed')).toEqual(['unsubscribed', null, false]);
    expect(kind('replied')).toEqual(['replied', null, false]);
    expect(kind('request')).toMatch(/not counted/);
    expect(kind('deferred')).toMatch(/not counted/);
  });

  it('keeps a clicked link as host and path only: the unsubscribe query (address + signature) never lands', () => {
    const p = parseBrevoEvent(event({ event: 'click', link: 'https://scopeiron.ca/api/email/unsubscribe?e=owner%40sparky.ca&s=abc123' }), NOW);
    expect(p.ok && p.row.link_path).toBe('scopeiron.ca/api/email/unsubscribe');
    expect(JSON.stringify(p)).not.toContain('abc123');
  });

  it('takes the campaign from X-Mailin-custom, else from the clicked link', () => {
    const header = parseBrevoEvent(event({ event: 'opened', 'X-Mailin-custom': 'utm_campaign=step1-hvac&utm_content=subject-b' }), NOW);
    expect(header.ok && [header.row.utm_campaign, header.row.utm_content, header.row.asset_id]).toEqual(['step1-hvac', 'subject-b', null]);
    // The launch packet's names: campaign, variant as utm_content, and the creative's Asset ID
    const packet = parseBrevoEvent(event({ event: 'click', 'X-Mailin-custom': 'utm_campaign=scopeiron_pomelli_a_v1&utm_content=email_a_v1&asset_id=SI-A-01' }), NOW);
    expect(packet.ok && [packet.row.utm_campaign, packet.row.utm_content, packet.row.asset_id]).toEqual(['scopeiron_pomelli_a_v1', 'email_a_v1', 'si-a-01']);
    const link = parseBrevoEvent(event({ event: 'click', link: 'https://scopeiron.ca/free-calculators?utm_source=outreach&utm_campaign=step2-plumbing&utm_content=subject-a' }), NOW);
    expect(link.ok && [link.row.utm_campaign, link.row.utm_content]).toEqual(['step2-plumbing', 'subject-a']);
  });

  it('drops a campaign tag with a person in it', () => {
    const p = parseBrevoEvent(event({ event: 'opened', 'X-Mailin-custom': 'utm_campaign=kyle@example.com' }), NOW);
    expect(p.ok && p.row.utm_campaign).toBeNull();
  });

  it('reads tags as an array or as Brevo\'s JSON-in-a-string, and marks smoke tests', () => {
    const a = parseBrevoEvent(event({ event: 'delivered', tags: ['smoke-step1-general', 'smoke-test'] }), NOW);
    const b = parseBrevoEvent(event({ event: 'delivered', tag: '["campaign-x"]' }), NOW);
    expect(a.ok && [a.row.tags, a.row.is_test]).toEqual([['smoke-step1-general', 'smoke-test'], true]);
    expect(b.ok && [b.row.tags, b.row.is_test]).toEqual([['campaign-x'], false]);
  });

  it('gives the same event the same key, and a different event a different one', () => {
    const key = (e: Record<string, unknown>) => {
      const p = parseBrevoEvent(event(e), NOW);
      return p.ok ? p.row.event_key : null;
    };
    expect(key({ event: 'opened' })).toBe(key({ event: 'opened', ts_event: TS + 999 }));
    expect(key({ event: 'opened' })).not.toBe(key({ event: 'opened', ts: TS + 1 }));
    expect(key({ event: 'opened' })).not.toBe(key({ event: 'delivered' }));
    expect(key({ event: 'opened' })).toHaveLength(64);
  });

  it('refuses events with nothing to identify them, and strips message-id brackets', () => {
    expect(parseBrevoEvent({ event: 'delivered' }, NOW)).toEqual({ ok: false, ignored: 'no address and no message id' });
    expect(parseBrevoEvent('nope', NOW).ok).toBe(false);
    expect(normalizeMessageId(`<${MID}>`)).toBe(MID);
    expect(normalizeMessageId('has space')).toBeNull();
  });
});

describe('ingestBrevoEvents', () => {
  it('attributes an engine send by its logged message id: lead, campaign and variant', async () => {
    const w = world();
    const summary = await ingestBrevoEvents(w as never, [event({ event: 'delivered' })], NOW);
    expect(summary).toMatchObject({ received: 1, recorded: 1, matchedSends: 1, duplicates: 0 });
    expect(events(w)[0]).toMatchObject({ lead_id: 'lead1', utm_campaign: 'step2-electrical', utm_content: 'subject-b', provider_message_id: MID, is_test: false });
  });

  it('keeps the tag the email carried when the logged subject is no longer in the template, and never guesses one', async () => {
    const w = world();
    (w.tables.outreach_send_log[0] as Record<string, unknown>).subject = 'An older subject';
    await ingestBrevoEvents(w as never, [event({ event: 'delivered', 'X-Mailin-custom': 'utm_campaign=step2-electrical&utm_content=subject-a' }), event({ event: 'opened' })], NOW);
    expect(events(w).map((e) => e.utm_content)).toEqual(['subject-a', null]);
  });

  it('stores a retried delivery once', async () => {
    const w = world();
    await ingestBrevoEvents(w as never, [event({ event: 'opened' }), event({ event: 'opened' })], NOW);
    const again = await ingestBrevoEvents(w as never, [event({ event: 'opened' })], NOW);
    expect(events(w)).toHaveLength(1);
    expect(again).toMatchObject({ recorded: 0, duplicates: 1 });
  });

  it('marks seed sends as tests', async () => {
    const w = world();
    await ingestBrevoEvents(w as never, [{ event: 'delivered', email: 'support@scopeiron.ca', 'message-id': '<seed@smtp-relay.mailin.fr>', ts: TS }], NOW);
    expect(events(w)[0]).toMatchObject({ is_test: true });
  });

  it('suppresses hard bounces, invalid addresses, spam reports and unsubscribes, but not soft bounces', async () => {
    const w = world();
    const summary = await ingestBrevoEvents(
      w as never,
      [
        { event: 'hard_bounce', email: 'gone@a.ca', ts: TS },
        { event: 'invalid_email', email: 'typo@b.ca', ts: TS },
        { event: 'spam', email: 'angry@c.ca', ts: TS },
        { event: 'unsubscribed', email: 'owner@sparky.ca', ts: TS },
        { event: 'soft_bounce', email: 'full@d.ca', ts: TS },
      ],
      NOW,
    );
    const reasons = Object.fromEntries((w.tables.outreach_suppressions as { email: string; reason: string }[]).map((s) => [s.email, s.reason]));
    expect(reasons).toEqual({ 'gone@a.ca': 'hard_bounce', 'typo@b.ca': 'hard_bounce', 'angry@c.ca': 'complaint', 'owner@sparky.ca': 'unsubscribe' });
    expect(summary.suppressed).toBe(4);
    expect((w.tables.outreach_leads as { id: string; status: string }[]).find((l) => l.id === 'lead1')?.status).toBe('unsubscribed');
  });

  it('ends the sequence of a sent lead that replied, without classifying the reply', async () => {
    const w = world();
    const summary = await ingestBrevoEvents(w as never, [event({ event: 'replied' })], NOW);
    expect(summary.repliesMarked).toBe(1);
    const lead = (w.tables.outreach_leads as Record<string, unknown>[]).find((l) => l.id === 'lead1');
    expect(lead).toMatchObject({ status: 'replied', replied_at: NOW.toISOString() });
    expect(lead?.reply_classification).toBeUndefined();
  });

  it('fails loudly when the table is missing, so the route answers 503 instead of claiming the event was stored', async () => {
    const w = fakeSupabase({ outreach_send_log: [], outreach_leads: [] }, { failOn: ({ table }) => (table === 'outreach_email_events' ? { code: '42P01', message: 'missing' } : null) });
    await expect(ingestBrevoEvents(w as never, [event({ event: 'delivered' })], NOW)).rejects.toThrow(/does not exist yet/);
  });
});

describe('POST /api/email/brevo-webhook', () => {
  const call = (body: unknown, auth?: string) =>
    POST(new Request('https://scopeiron.ca/api/email/brevo-webhook', { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) }));

  it('is reachable without a session', () => {
    expect(isPublicPath('/api/email/brevo-webhook')).toBe(true);
  });

  it('answers 503 and stores nothing when the secret is missing or short', async () => {
    const w = world();
    mocks.admin = w;
    vi.stubEnv('BREVO_WEBHOOK_SECRET', 'short');
    expect((await call(event({ event: 'delivered' }), 'Bearer short')).status).toBe(503);
    expect(events(w)).toHaveLength(0);
  });

  it('answers 401 without the secret', async () => {
    const w = world();
    mocks.admin = w;
    vi.stubEnv('BREVO_WEBHOOK_SECRET', SECRET);
    expect((await call(event({ event: 'delivered' }))).status).toBe(401);
    expect((await call(event({ event: 'delivered' }), `Bearer ${SECRET}x`)).status).toBe(401);
    expect(events(w)).toHaveLength(0);
  });

  it('accepts Bearer or Basic auth, and a single event or a batch', async () => {
    const w = world();
    mocks.admin = w;
    vi.stubEnv('BREVO_WEBHOOK_SECRET', SECRET);
    const bearer = await call(event({ event: 'delivered' }), `Bearer ${SECRET}`);
    expect(bearer.status).toBe(200);
    expect(await bearer.json()).toMatchObject({ ok: true, recorded: 1 });
    const basic = await call([event({ event: 'unique_opened' }), event({ event: 'click', link: 'https://scopeiron.ca/free-calculators' })], `Basic ${Buffer.from(`brevo:${SECRET}`).toString('base64')}`);
    expect(await basic.json()).toMatchObject({ ok: true, received: 2, recorded: 2 });
  });

  it('refuses a body that is not JSON', async () => {
    mocks.admin = world();
    vi.stubEnv('BREVO_WEBHOOK_SECRET', SECRET);
    expect((await call('not json', `Bearer ${SECRET}`)).status).toBe(400);
  });

  it('answers 503 while the table is not applied', async () => {
    mocks.admin = fakeSupabase({ outreach_send_log: [], outreach_leads: [] }, { failOn: ({ table }) => (table === 'outreach_email_events' ? { code: 'PGRST205', message: 'missing' } : null) });
    vi.stubEnv('BREVO_WEBHOOK_SECRET', SECRET);
    expect((await call(event({ event: 'delivered' }), `Bearer ${SECRET}`)).status).toBe(503);
  });

  it('compares the secret without accepting an empty one', () => {
    expect(authorizedWebhook(null, SECRET)).toBe(false);
    expect(authorizedWebhook('Bearer ', SECRET)).toBe(false);
    expect(authorizedWebhook(`bearer ${SECRET}`, SECRET)).toBe(true);
  });
});

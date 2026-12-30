// Self-closing reply handling: a reply or an opt-out — however it is heard — must end the lead's sequence
// before the next follow-up goes out. Covers the three gaps this change closes: suppress() missing
// mixed-case lead addresses, webhook replies that could only be matched by the send's own message id, and
// plain-email replies/opt-outs having no recording path at all. The database is a fake; nothing is sent.
import { readFileSync } from 'node:fs';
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
  it('recognises a message that is only an opt-out, and leaves a real reply alone', () => {
    expect(isOptOutMessage('Re: Your quote tool', 'Unsubscribe')).toBe(true);
    expect(isOptOutMessage(null, '  STOP. ')).toBe(true);
    expect(isOptOutMessage(null, 'Please remove me')).toBe(true);
    expect(isOptOutMessage('Unsubscribe', '')).toBe(true);
    expect(isOptOutMessage('Re: pricing', 'What does it cost for a crew of six?')).toBe(false);
    expect(isOptOutMessage(null, '')).toBe(false);
  });

  it('parses Brevo Inbound Parsing items and a flat relay payload alike', () => {
    expect(parseInboundPayload({ items: [{ From: { Address: 'Owner@Sparky.ca', Name: 'Pat' }, Subject: 'Re: hi', RawTextBody: 'Tell me more' }] })).toEqual([
      { email: 'owner@sparky.ca', subject: 'Re: hi', text: 'Tell me more', automatic: false },
    ]);
    expect(parseInboundPayload({ from: 'Pat <boss@pipes.ca>', subject: null, text: 'stop' })).toEqual([{ email: 'boss@pipes.ca', subject: null, text: 'stop', automatic: false }]);
    expect(parseInboundPayload({ nope: true })).toEqual([]);
    expect(parseInboundPayload('junk')).toEqual([]);
  });

  it('a plain reply ends the sequence without suppressing; a plain opt-out suppresses', async () => {
    const w = world();
    const reply = await recordInboundReply(w as never, { email: 'owner@sparky.ca', subject: 'Re: hi', text: 'What does it cost?', automatic: false });
    expect(reply).toMatchObject({ ok: true, status: 'replied', suppressed: false });
    expect(lead(w, 'lead1')).toMatchObject({ status: 'replied' });

    const optOut = await recordInboundReply(w as never, { email: 'boss@pipes.ca', subject: 'Re: hi', text: 'Unsubscribe', automatic: false });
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
    vi.stubEnv('CRON_SECRET', '');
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

// Quoted underneath every real reply, with our own unsubscribe link in it
const QUOTED = [
  'On Tue, Dec 29, 2026 at 9:02 AM Scope Iron <support@scopeiron.ca>',
  'wrote:',
  '> How do you price a 200 A service upgrade?',
  '> Unsubscribe: https://scopeiron.ca/api/email/unsubscribe?e=x',
].join('\n');

describe('whose words count', () => {
  it('finds an opt-out above the quoted email, and in a longer sentence', () => {
    for (const text of ['Unsubscribe', 'STOP', 'Please unsubscribe me.\n\nDave\nSparky Electric', 'Not interested, we built our own. Please stop emailing.', 'Take us off your list please', 'Remove me from this list', "Don\u2019t email me again"]) {
      expect(isOptOutMessage('Re: How do you price it?', `${text}\n\n${QUOTED}`), text).toBe(true);
    }
    // What Gmail's own Unsubscribe button sends
    expect(isOptOutMessage('unsubscribe', 'This message was automatically generated by Gmail.')).toBe(true);
  });

  it('hears an opt-out however it is signed, phrased or placed', () => {
    const quoted = 'On Tue, Dec 29, 2026 at 8:03 AM Scope Iron <outreach@scopeiron.ca> wrote:\n> How do you price it?\n> Unsubscribe: https://scopeiron.ca/api/email/unsubscribe?e=x';
    for (const text of [
      'Stop\n\nDave\nSparky Electric', 'Stop\nDave', 'Remove me\n\nDave Smith', 'STOP\n\nEnvoyé de mon iPhone', 'STOP\n\nSent from Mail for Windows',
      'Remove me please', 'Hi Kyle,\n\nPlease take me off your list.\n\nDave', 'Please remove our company from your mailing list.', 'Remove dave@sparky.ca from your list',
      'Do not send me any more emails', "Don't email me again", 'I do not wish to receive these emails', 'We no longer want to receive your emails', 'Please stop these emails.', 'Stop sending me this',
      'Not interested, please unsubscribe me', 'No thanks. Remove me.', 'Can you unsubscribe me?', 'How do I unsubscribe?', 'I want to be removed from your list', 'I would like to opt out',
      'Got your mail about https://scopeiron.ca/tools, please unsubscribe me.', 'We already have software for this and\nwe like it, so please take us off your\nmailing list.',
      'Désabonnez-moi svp', 'Veuillez me retirer de votre liste', "Ne m'envoyez plus de courriels", 'Retirez-moi de votre liste SVP', 'Arrêtez',
      `${quoted}\n\nPlease unsubscribe me.`, `${quoted.split('\n').slice(0, 2).join('\n')}\nBy the hour. Remove me from this list.\n> Unsubscribe: https://scopeiron.ca/api/email/unsubscribe?e=x`,
    ]) expect(isOptOutMessage('Re: How do you price it?', text), text).toBe(true);
  });

  it('does not unsubscribe someone who is interested', () => {
    for (const text of [
      "My suppliers don't email me price updates. Does yours?", 'Can my clients unsubscribe from the proposal emails?', "Please don't unsubscribe me", "Don't take me off the list, I want to see it",
      'Looks good, tell me more.\n\nDave\nTo unsubscribe from Sparky updates click here', 'Can we stop the trial at any time?', 'Stop by the shop and show me', 'I need to stop losing money on small jobs',
      'Can it remove the old panel line from the quote?', "Don't contact me before Monday, I'm on a job. Then yes, show me", 'How do I send a quote?', 'Do your quotes go out by email or no?',
    ]) expect(isOptOutMessage('Re: How do you price it?', text), text).toBe(false);
  });

  it('hears an opt-out through formatting, misspelling and signatures', () => {
    for (const text of ['*Unsubscribe*', '"STOP"', '- unsubscribe', '(unsubscribe)', 'unsubscribe \u{1F64F}', '<p>Unsubscribe</p>', 'Unsubscribe<br>', 'Unsubscribe\u200b',
      'Unsubscribe&nbsp;', 'Don&#39;t email me again', 'unsubcribe', 'un-subscribe', 'Unsub me', 'Unsubscribe - Dave', 'Unsubscribe Sent from my iPhone'])
      expect(isOptOutMessage('Re: hi', text), text).toBe(true);
    for (const subject of ['Please unsubscribe', 'STOP', 'Remove me from your list'])
      expect(isOptOutMessage(subject, 'Dave Smith\nSparky Electric'), subject).toBe(true);
    // After "Re:" the subject is one we wrote
    expect(isOptOutMessage('Re: Stop writing quotes at night', 'Tell me more')).toBe(false);
  });

  it('hears the other ways people ask, in English and French', () => {
    for (const text of ['Stop emails', 'Quit emailing me', 'Quit sending me emails', 'Get me off this list', 'Take us off', 'Please remove me as I am retired', 'I asked to be removed from your list',
      'I told you to stop emailing me', 'Yes unsubscribe me', "Don't send me this", 'Cancel subscription', 'No emails please', 'Leave me alone', 'Lose my email', 'I do not wish to receive this',
      'Please do not reach out again', 'Please take my name off of your contact list', "I don't want to be on your list", 'Do not ever email me again', 'I withdraw my consent', 'Stop, not interested',
      'Please remove Dave from your list', 'No need to email me again', 'Effacez-moi de votre liste', "Don't contact me by phone or email", 'Unsubscribe from your emails',
      'You contacted me in error. Remove this email from your list.', 'I read what Scope Iron wrote:\nUnsubscribe me', 'Hi Scope Iron, I got what you wrote -\n\nPlease unsubscribe me', 'I would prefer not to receive these emails', 'I want off this list', 'Please refrain from contacting us again',
      'Je ne veux plus recevoir vos courriels', 'Je souhaite me d\u00e9sabonner', "Veuillez m'enlever de votre liste", 'Retirez mon adresse de votre liste', 'Ne me contactez plus', "Ne m'\u00e9crivez plus",
      "Arr\u00eatez de m'\u00e9crire", 'Pas int\u00e9ress\u00e9, merci de me retirer'])
      expect(isOptOutMessage('Re: hi', text), text).toBe(true);
  });

  it('does not suppress a lead who writes about their own mail, quotes or clients', () => {
    for (const text of ['I want to stop writing quotes by hand', 'I need to stop emailing PDFs to clients. Show me', "We don't send emails, only texts. Does it text?", "We don't email quotes, we print them",
      'I never message clients back in time', "I don't want to get emails from every client", 'No more emails to clients by hand, nice', 'Can you get us off our old system?', 'Can I get pricing from your list?',
      'How do I remove a customer from the list?', 'Can clients unsubscribe from my emails?', 'I want to stop with the paper quotes', 'Can I cancel?', "If you email me again next week I'll have time", 'How do I get off Excel?', 'How do we stop getting undercut?', 'Will I lose my contacts?',
      "Don't contact me by phone, email is better", 'I unsubscribed from Jobber. What is your price?', 'Sounds good. If you received it by accident please delete this email',
      'If you email me again in March I will look',
      'Je ne peux pas recevoir de paiements en ligne. Et vous?', 'Arr\u00eatez les pertes, \u00e7a me parle'])
      expect(isOptOutMessage('Re: hi', text), text).toBe(false);
  });

  it('never reads a confidentiality footer as an opt-out, in a reply or an out-of-office', async () => {
    const footer = 'This email is confidential. If you are not the intended recipient, please notify the sender and delete this email from your system.';
    expect(isOptOutMessage('Re: hi', `Yes, call me Tuesday.\n\nDave\n\n${footer}`)).toBe(false);
    expect(isOptOutMessage('Re: hi', `Please remove me from your list.\n\nDave\n\n${footer}`)).toBe(true);
    const w = world();
    const away = parseInboundPayload({ from: 'dave@pipes.ca', subject: 'OOO: hi', text: `Back January 5.\n\n${footer}` })[0];
    expect(await recordInboundReply(w as never, away)).toMatchObject({ ignored: 'automatic' });
  });

  it('stays quick on long junk', () => {
    const start = performance.now();
    for (const junk of [`x${'!'.repeat(19_990)}x`, `x${' ,'.repeat(9_990)}z`, `x${' ,please'.repeat(2_400)}z`, `remove ${'a@'.repeat(9_000)}`, 'i want to '.repeat(1_999)]) isOptOutMessage(null, junk);
    expect(performance.now() - start).toBeLessThan(1_500);
  });

  it('an opt-out also stops trial emails, and closes both rows when an address is stored twice', async () => {
    const w = world({ email_unsubscribes: [] });
    (w.tables.outreach_leads as Record<string, unknown>[]).push({ id: 'lead9', email: 'Owner@Sparky.ca', trade: 'electrical', status: 'sent' });
    const say = (email: string, text: string) => recordInboundReply(w as never, { email, subject: 'Re: hi', text, automatic: false });
    expect(await say('owner@sparky.ca', 'What does it cost?')).toMatchObject({ ok: true, status: 'replied' });
    expect([lead(w, 'lead1'), lead(w, 'lead9')]).toMatchObject([{ status: 'replied' }, { status: 'replied' }]);
    // Not a lead: a trial user answering a trial email. Asking twice keeps one row.
    expect(await say('trial@user.ca', 'Unsubscribe')).toMatchObject({ ok: true, suppressed: true });
    await say('trial@user.ca', 'Unsubscribe');
    expect(w.tables.email_unsubscribes).toMatchObject([{ email: 'trial@user.ca', scope: 'marketing' }]);
    expect(w.tables.email_unsubscribes).toHaveLength(1);
  });

  it('never reads our own quoted footer as an opt-out, however the original is marked', () => {
    const answer = 'We charge by the hour. What does yours cost?';
    const originals = [
      QUOTED,
      '-----Original Message-----\nFrom: Scope Iron\nUnsubscribe: https://scopeiron.ca/x',
      '________________________________\nFrom: Scope Iron <support@scopeiron.ca>\nUnsubscribe',
      'From: Scope Iron <support@scopeiron.ca>\nSent: Tuesday\nUnsubscribe',
      'Sent by Scope Iron, PO Box 1\nUnsubscribe',
    ];
    for (const original of originals) expect(isOptOutMessage('Re: hi', `${answer}\n\n${original}`), original).toBe(false);
    expect(isOptOutMessage('Re: hi', 'We had to stop work on that job. Remove the old panel first.')).toBe(false);
  });
});

describe('mail that is not a new reply', () => {
  const none = { subject: 'Re: hi', text: 'Thanks', automatic: false };

  it('an out-of-office changes nothing, by header or by subject, but an opt-out in one still counts', async () => {
    const w = world();
    const items = parseInboundPayload([
      { from: 'owner@sparky.ca', subject: 'Re: hi', text: 'Back Monday', headers: { 'auto-submitted': 'Auto-Submitted: auto-replied' } },
      { from: 'owner@sparky.ca', subject: 'Automatic reply: hi', text: 'Back Monday' },
    ]);
    for (const item of items) expect(await recordInboundReply(w as never, item)).toMatchObject({ ok: true, ignored: 'automatic' });
    expect(lead(w, 'lead1')).toMatchObject({ status: 'sent' });
    expect(parseInboundPayload({ from: 'a@b.ca', text: 'hi', headers: { 'auto-submitted': 'Auto-Submitted: no' } })[0].automatic).toBe(false);
    await recordInboundReply(w as never, { email: 'owner@sparky.ca', subject: 'unsubscribe', text: '', automatic: true });
    expect(lead(w, 'lead1')).toMatchObject({ status: 'unsubscribed' });
  });

  it('a customer who is not a lead changes nothing and is not an error', async () => {
    const w = world();
    expect(await recordInboundReply(w as never, { ...none, email: 'customer@shop.ca' })).toMatchObject({ ok: true, ignored: 'not_a_lead' });
    expect(w.tables.outreach_suppressions).toHaveLength(0);
  });

  it('a second message never erases an opt-out or a class a person chose', async () => {
    const w = world({
      outreach_leads: [
        { id: 'a', email: 'out@x.ca', status: 'unsubscribed' },
        { id: 'b', email: 'keen@x.ca', status: 'replied', reply_classification: 'interested' },
      ],
    });
    for (const email of ['out@x.ca', 'keen@x.ca']) expect(await recordInboundReply(w as never, { ...none, email })).toMatchObject({ ok: true, ignored: 'already_closed' });
    expect(lead(w, 'a')).toMatchObject({ status: 'unsubscribed' });
    expect(lead(w, 'b')).toMatchObject({ status: 'replied', reply_classification: 'interested' });
  });

  it('matches an address with an underscore exactly, never a lookalike', async () => {
    const w = world({ outreach_leads: [{ id: 'a', email: 'joexsmith@x.ca', status: 'sent' }, { id: 'b', email: 'Joe_Smith@x.ca', status: 'sent' }] });
    expect(await suppress(w as never, ['joe_smith@x.ca'], 'unsubscribe', 'test')).toBe(true);
    expect(lead(w, 'a')).toMatchObject({ status: 'sent' });
    expect(lead(w, 'b')).toMatchObject({ status: 'unsubscribed' });
    const asked = w.log.filter((l) => l.filters.some(([kind]) => kind === 'ilike')).flatMap((l) => l.filters.filter(([kind]) => kind === 'ilike').map(([, , v]) => v));
    expect(asked).toContain('joe\\_smith@x.ca');
  });

  it('only a reply is tied to a lead by address alone', async () => {
    const w = world();
    await ingestBrevoEvents(w as never, [{ event: 'delivered', email: 'owner@sparky.ca', ts: TS }], NOW);
    expect((w.tables.outreach_email_events as Record<string, unknown>[])[0]).toMatchObject({ event: 'delivered', lead_id: null });
  });
});

describe('the n8n support inbox workflow', () => {
  const raw = readFileSync('n8n/scopeiron-support-inbox-replies.json', 'utf8');
  const wf = JSON.parse(raw) as { active: boolean; nodes: { name: string; type: string; parameters: Record<string, unknown>; credentials?: Record<string, { id: unknown }> }[]; connections: Record<string, { main: { node: string }[][] }> };
  const node = (type: string) => wf.nodes.find((n) => n.type.endsWith(type))!;
  /** Runs the workflow's own code on emails shaped as n8n's Gmail Trigger returns them (Simplify off). */
  const tidy = (emails: Record<string, unknown>[]) =>
    (new Function('$input', node('.code').parameters.jsCode as string)({ all: () => emails.map((json) => ({ json })) }) as { json: Record<string, unknown> }[]).map((i) => i.json);
  const mail = (address: string, subject: string, text: string, headers = {}) => ({ id: 'm1', from: { value: [{ address, name: 'Pat' }], text: `Pat <${address}>` }, subject, text, headers: { from: `From: ${address}`, ...headers } });

  it('imports switched off, holds no secret, and only reads mail sent to our addresses', () => {
    expect(wf.active).toBe(false);
    expect(wf.nodes).toHaveLength(3);
    for (const n of wf.nodes) for (const c of Object.values(n.credentials ?? {})) expect(c.id).toBeNull();
    expect(raw).not.toMatch(/eyJ[A-Za-z0-9_-]{10}|xkeysib-|gmail\.com/);
    for (const email of raw.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []) expect(['hello@scopeiron.ca', 'support@scopeiron.ca', 'outreach@scopeiron.ca']).toContain(email);
    expect(node('.gmailTrigger').parameters).toMatchObject({ simple: false, filters: { q: '{to:hello@scopeiron.ca to:support@scopeiron.ca to:outreach@scopeiron.ca} -from:scopeiron.ca', readStatus: 'both' } });
    expect(node('.httpRequest').parameters).toMatchObject({ url: 'https://scopeiron.ca/api/email/inbound-reply', genericAuthType: 'httpBearerAuth' });
    for (const [from, c] of Object.entries(wf.connections)) for (const name of [from, ...c.main.flat().map((e) => e.node)]) expect(wf.nodes.some((n) => n.name === name)).toBe(true);
  });

  it('end to end: a test reply and a test opt-out stop both sequences, with the secret n8n already has', async () => {
    const w = world();
    mocks.admin = w;
    vi.stubEnv('CRON_SECRET', 'c'.repeat(40));
    vi.stubEnv('BREVO_WEBHOOK_SECRET', '');
    const bodies = tidy([
      mail('Owner@Sparky.ca', 'Re: How do you price it?', `What does it cost?\n\n${QUOTED}`),
      mail('boss@pipes.ca', 'Re: How do you price it?', `unsubscribe\n\n${QUOTED}`),
      mail('crew@hvac.ca', 'Automatic reply: hi', 'Back Monday', { 'auto-submitted': 'Auto-Submitted: auto-replied' }),
    ]);
    const answers = [];
    for (const body of bodies) {
      const res = await inboundPOST(new Request('https://scopeiron.ca/api/email/inbound-reply', { method: 'POST', headers: { authorization: `Bearer ${'c'.repeat(40)}` }, body: JSON.stringify(body) }));
      expect(res.status).toBe(200);
      answers.push(await res.json());
    }
    expect(answers.map((a) => [a.recorded, a.results[0].status, a.results[0].suppressed, a.results[0].ignored])).toEqual([
      [1, 'replied', false, null],
      [1, 'unsubscribed', true, null],
      [0, null, false, 'automatic'],
    ]);
    expect(lead(w, 'lead1')).toMatchObject({ status: 'replied', reply_classification: 'other' });
    expect(lead(w, 'lead2')).toMatchObject({ status: 'unsubscribed', reply_classification: 'unsubscribe' });
    expect(lead(w, 'lead3')).toMatchObject({ status: 'processing' });
    expect(w.tables.outreach_suppressions).toMatchObject([{ email: 'boss@pipes.ca', reason: 'unsubscribe' }]);
  });

  it('answers 500 when the database fails, so n8n tries again, and 401 to a wrong secret', async () => {
    mocks.admin = fakeSupabase({ outreach_leads: [] }, { failOn: () => ({ message: 'down' }) });
    vi.stubEnv('CRON_SECRET', 'c'.repeat(40));
    const call = (secret: string) => inboundPOST(new Request('https://scopeiron.ca/x', { method: 'POST', headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify({ from: 'owner@sparky.ca', text: 'hi' }) }));
    expect((await call('c'.repeat(40))).status).toBe(500);
    expect((await call('d'.repeat(40))).status).toBe(401);
  });
});

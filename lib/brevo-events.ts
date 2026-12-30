// Brevo's transactional webhook, recorded as rows of outreach_email_events so the campaign scoreboard
// (supabase/queries/utm_campaign_scoreboard.sql) can count delivered, opened, clicked, bounced and unsubscribed
// by utm_campaign. Brevo resends an event that got no answer in time (after a 5xx it drops the event instead), so
// every event has a key built from what Brevo sent, and the same event saved twice is one row.
//
// What it changes besides its own table, all through lib/suppressions.ts and all idempotent: a hard bounce,
// an invalid address, a spam report or an unsubscribe goes on the suppression list (the sender already pulls
// Brevo's refusals before each run; this just hears them sooner). A reply only moves a sent lead to 'replied',
// which ends its sequence. It never sends anything and never classifies a reply: that stays with markReply.
//
// A reply is matched to its send three ways, best first: the send's own message id, then the reply's
// In-Reply-To / References header (a relayed reply carries its own message id, not the send's), then the
// sender's address alone — a reply comes from the lead's address, so that match needs no headers at all.
//
// Privacy: a clicked link is stored as its path only. The unsubscribe link carries the address and its signature
// in the query string, and that never lands here.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Db } from '@/lib/automation';
import { scrubTag } from '@/lib/attribution';
import { loadTemplate, subjectMatcher } from '@/lib/outreach-email';
import { campaignOfSend, variantTag } from '@/lib/outreach-sequence';
import { anyCase, suppress, type SuppressReason } from '@/lib/suppressions';
import { utmTagsOf } from '@/lib/utm';

export const EMAIL_EVENTS = ['delivered', 'opened', 'clicked', 'bounced', 'unsubscribed', 'complained', 'replied'] as const;
export type EmailEvent = (typeof EMAIL_EVENTS)[number];
export type BounceType = 'hard' | 'soft' | 'blocked' | 'invalid';

/** Brevo's event names (and the camelCase spellings some payloads use) to ours. Anything else is acknowledged and not stored. */
const BREVO_EVENTS: Record<string, { event: EmailEvent; bounce?: BounceType; proxy?: boolean }> = {
  delivered: { event: 'delivered' },
  opened: { event: 'opened' },
  unique_opened: { event: 'opened' },
  uniqueopened: { event: 'opened' },
  proxy_open: { event: 'opened', proxy: true },
  unique_proxy_open: { event: 'opened', proxy: true },
  click: { event: 'clicked' },
  clicked: { event: 'clicked' },
  hard_bounce: { event: 'bounced', bounce: 'hard' },
  hardbounce: { event: 'bounced', bounce: 'hard' },
  soft_bounce: { event: 'bounced', bounce: 'soft' },
  softbounce: { event: 'bounced', bounce: 'soft' },
  blocked: { event: 'bounced', bounce: 'blocked' },
  invalid_email: { event: 'bounced', bounce: 'invalid' },
  invalid: { event: 'bounced', bounce: 'invalid' },
  unsubscribed: { event: 'unsubscribed' },
  unsubscribe: { event: 'unsubscribed' },
  spam: { event: 'complained' },
  complaint: { event: 'complained' },
  // Brevo's transactional webhook has no reply event. These come from an inbound relay (n8n, Brevo inbound parsing)
  // if one is ever pointed here.
  replied: { event: 'replied' },
  reply: { event: 'replied' },
};

/** Tags that mark a test send. Its events are stored but the scoreboard leaves them out. */
const TEST_TAGS = new Set(['smoke-test', 'seed-test', 'seed']);
const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MAX_EVENTS_PER_CALL = 500;

export interface EmailEventRow {
  event_key: string;
  event: EmailEvent;
  raw_event: string;
  bounce_type: BounceType | null;
  proxy_open: boolean;
  is_test: boolean;
  email: string | null;
  lead_id: string | null;
  provider_message_id: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  /** The creative's Asset ID (docs/launch-packet.md), when the send's X-Mailin-custom header named one. */
  asset_id: string | null;
  tags: string[];
  link_path: string | null;
  occurred_at: string;
}

export type Parsed = { ok: true; row: EmailEventRow } | { ok: false; ignored: string };

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Brevo's message id without its angle brackets, as the send log is matched on. */
export function normalizeMessageId(value: unknown): string | null {
  const id = str(value)?.replace(/^<+|>+$/g, '');
  return id && id.length <= 300 && !/\s/.test(id) ? id : null;
}

/**
 * The message a reply answers, from its In-Reply-To header, else the last id in References. A relayed reply
 * (Brevo inbound parsing, an n8n mailbox trigger) names the reply's own message id in `message-id`; the send it
 * answers is only in these headers. Without them a reply event could never be matched to its send.
 */
function replyTargetId(r: Record<string, unknown>): string | null {
  const direct = normalizeMessageId(r['in-reply-to'] ?? r.inReplyTo ?? r.in_reply_to ?? r.inreplyto);
  if (direct) return direct;
  const refs = r.references ?? r.References;
  const list = Array.isArray(refs) ? refs : typeof refs === 'string' ? refs.split(/\s+/) : [];
  for (const item of [...list].reverse()) {
    const id = normalizeMessageId(item);
    if (id) return id;
  }
  return null;
}

/** `tags` is an array; older payloads send `tag` as a string, sometimes a JSON-encoded array. Slugs only. */
function tagsOf(raw: Record<string, unknown>): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw.tags)) list = raw.tags;
  else if (typeof raw.tag === 'string') {
    try {
      const parsed = JSON.parse(raw.tag);
      list = Array.isArray(parsed) ? parsed : [raw.tag];
    } catch {
      list = [raw.tag];
    }
  } else if (Array.isArray(raw.tag)) list = raw.tag;
  return [...new Set(list.map((t) => scrubTag(t, 100)).filter((t): t is string => !!t))].slice(0, 10);
}

/** When it happened. `ts_epoch` is milliseconds; `ts` and `ts_event` are seconds; `date` is Brevo's own clock. */
function occurredAt(raw: Record<string, unknown>, now: Date): { iso: string; stamp: string } {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : undefined);
  const candidates: [unknown, number][] = [[raw.ts_epoch, 1], [raw.ts, 1000], [raw.ts_event, 1000]];
  for (const [value, scale] of candidates) {
    const n = num(value);
    if (n !== undefined) {
      const ms = n * scale;
      // Anything before 2020 or more than a day ahead is a bad clock, not an event
      if (ms > Date.UTC(2020, 0, 1) && ms < now.getTime() + 86_400_000) return { iso: new Date(ms).toISOString(), stamp: String(n) };
    }
  }
  const date = str(raw.date);
  if (date && !Number.isNaN(Date.parse(date))) return { iso: new Date(date).toISOString(), stamp: date };
  return { iso: now.toISOString(), stamp: '' };
}

/** A clicked link's path, never its query (the unsubscribe link carries the address there). */
function linkPath(value: unknown): string | null {
  const link = str(value);
  if (!link) return null;
  try {
    const url = new URL(link);
    return `${url.host}${url.pathname}`.toLowerCase().slice(0, 300);
  } catch {
    return null;
  }
}

/** The campaign tags the X-Mailin-custom header carried: `utm_campaign=…&utm_content=…&asset_id=…`. Slugs only. */
function customTags(value: unknown): { utm_campaign?: string; utm_content?: string; asset_id?: string } {
  const header = str(value);
  if (!header) return {};
  const params = new URLSearchParams(header);
  return { utm_campaign: scrubTag(params.get('utm_campaign'), 150), utm_content: scrubTag(params.get('utm_content'), 150), asset_id: scrubTag(params.get('asset_id'), 80) };
}

/** One webhook event as a row, or why it is not stored. Pure: the send log is matched later, in ingest. */
export function parseBrevoEvent(raw: unknown, now = new Date()): Parsed {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, ignored: 'not an object' };
  const r = raw as Record<string, unknown>;
  const rawEvent = str(r.event)?.toLowerCase();
  if (!rawEvent) return { ok: false, ignored: 'no event name' };
  const known = BREVO_EVENTS[rawEvent];
  if (!known) return { ok: false, ignored: `event ${rawEvent.slice(0, 40)} is not counted` };

  const emailText = str(r.email)?.toLowerCase();
  const email = emailText && ADDRESS.test(emailText) && emailText.length <= 320 ? emailText : null;
  // For a reply, the send it answers (In-Reply-To / References) is the id the send log can be matched on;
  // the reply's own message id matches nothing we sent.
  const messageId = (known.event === 'replied' ? replyTargetId(r) : null) ?? normalizeMessageId(r['message-id'] ?? r.messageId ?? r.message_id);
  if (!email && !messageId) return { ok: false, ignored: 'no address and no message id' };

  const tags = tagsOf(r);
  const when = occurredAt(r, now);
  const link = known.event === 'clicked' ? str(r.link ?? r.url) : undefined;
  // Campaign by evidence, best first: the header the engine sets, then the clicked link's own tags.
  // ingest() overrides both with the send log when the message id matches a logged send.
  const fromHeader = customTags(r['X-Mailin-custom'] ?? r['x-mailin-custom']);
  const fromLink = link ? utmTagsOf(link) : {};

  const event_key = createHash('sha256')
    .update([rawEvent, messageId ?? '', email ?? '', when.stamp, link ? linkPath(link) ?? '' : ''].join('|'))
    .digest('hex');
  return {
    ok: true,
    row: {
      event_key,
      event: known.event,
      raw_event: rawEvent.slice(0, 40),
      bounce_type: known.bounce ?? null,
      proxy_open: known.proxy === true,
      is_test: tags.some((t) => TEST_TAGS.has(t)),
      email,
      lead_id: null,
      provider_message_id: messageId,
      utm_campaign: fromHeader.utm_campaign ?? fromLink.utm_campaign ?? null,
      utm_content: fromHeader.utm_content ?? fromLink.utm_content ?? null,
      asset_id: fromHeader.asset_id ?? null,
      tags,
      link_path: link ? linkPath(link) : null,
      occurred_at: when.iso,
    },
  };
}

/** The subject variant a logged send carried, read back from its subject line. Null if that can't be told. */
function variantOfSend(send: { template: string; subject?: string | null }): 'a' | 'b' | null {
  try {
    return subjectMatcher(loadTemplate(send.template))(send.subject ?? '');
  } catch {
    return null;
  }
}

const TABLE_MISSING = new Set(['42P01', 'PGRST205']);
export class EmailEventsNotReady extends Error {}

type DbError = { code?: string; message: string } | null;
function check(error: DbError) {
  if (!error) return;
  if (TABLE_MISSING.has(error.code ?? '')) throw new EmailEventsNotReady('outreach_email_events does not exist yet');
  throw new Error(error.message);
}

/** What a stored event means for future sends. Soft bounces and blocked sends change nothing. */
function suppressionFor(row: EmailEventRow): SuppressReason | null {
  if (row.event === 'complained') return 'complaint';
  if (row.event === 'unsubscribed') return 'unsubscribe';
  if (row.event === 'bounced' && (row.bounce_type === 'hard' || row.bounce_type === 'invalid')) return 'bounce';
  return null;
}

export interface IngestSummary {
  received: number;
  recorded: number;
  duplicates: number;
  ignored: number;
  matchedSends: number;
  suppressed: number;
  repliesMarked: number;
}

/**
 * Stores the parsed events, attributing each to the engine's send when its message id is in the send log.
 * Throws when the table is missing (EmailEventsNotReady) or a write fails, so the route answers 5xx. Brevo does
 * not retry a 5xx (it discards the event). A repeated delivery stores nothing twice and repeats only idempotent
 * suppressions.
 */
export async function ingestBrevoEvents(admin: Db, payload: unknown[], now = new Date()): Promise<IngestSummary> {
  const summary: IngestSummary = { received: payload.length, recorded: 0, duplicates: 0, ignored: 0, matchedSends: 0, suppressed: 0, repliesMarked: 0 };
  const rows: EmailEventRow[] = [];
  for (const raw of payload) {
    const parsed = parseBrevoEvent(raw, now);
    if (parsed.ok) rows.push(parsed.row);
    else summary.ignored++;
  }
  const unique = [...new Map(rows.map((r) => [r.event_key, r])).values()];
  if (!unique.length) return summary;

  // The engine's own sends: the send log names the lead and template, which name the campaign exactly.
  const ids = [...new Set(unique.flatMap((r) => (r.provider_message_id ? [r.provider_message_id, `<${r.provider_message_id}>`] : [])))];
  const sends = new Map<string, { lead_id: string; template: string; subject?: string | null; consent_basis: string; email: string }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from('outreach_send_log').select('lead_id, template, subject, consent_basis, email, provider_message_id').in('provider_message_id', ids.slice(i, i + 200));
    check(error);
    for (const s of (data ?? []) as { lead_id: string; template: string; subject?: string | null; consent_basis: string; email: string; provider_message_id: string }[]) {
      const id = normalizeMessageId(s.provider_message_id);
      if (id) sends.set(id, s);
    }
  }
  const leadIds = [...new Set([...sends.values()].map((s) => s.lead_id))];
  const trades = new Map<string, string | null>();
  for (let i = 0; i < leadIds.length; i += 200) {
    const { data, error } = await admin.from('outreach_leads').select('id, trade').in('id', leadIds.slice(i, i + 200));
    check(error);
    for (const l of (data ?? []) as { id: string; trade: string | null }[]) trades.set(l.id, l.trade);
  }
  for (const row of unique) {
    const send = row.provider_message_id ? sends.get(row.provider_message_id) : undefined;
    if (!send) continue;
    summary.matchedSends++;
    const address = (row.email ?? send.email ?? '').toLowerCase();
    row.lead_id = send.lead_id;
    row.email = row.email ?? (address || null);
    row.utm_campaign = campaignOfSend(send.template, trades.get(send.lead_id));
    // The subject that went out. If the log can't tell, the tag the email itself carried stays. Never a guess from
    // the 50/50 split: a promoted winner (lib/outreach-ab.ts) or a retry can differ from it.
    const variant = variantOfSend(send);
    if (variant) row.utm_content = variantTag(variant);
    if (send.consent_basis === 'seed_test') row.is_test = true;
  }

  // A reply with no send matched: fall back to the address itself. A reply arrives from the lead's own address, and a
  // relay may carry no usable message id at all; without this, such a reply was stored with no lead and the
  // sequence kept going. Stored addresses are not all lowercase, so the match is confirmed in code.
  const unresolved = [...new Set(unique.filter((r) => r.event === 'replied' && !r.lead_id && r.email).map((r) => r.email!))];
  const byEmail = new Map<string, string>();
  for (const email of unresolved) {
    const { data, error } = await admin.from('outreach_leads').select('id, email').ilike('email', anyCase(email)).limit(5);
    check(error);
    for (const l of (data ?? []) as { id: string; email: string }[]) {
      if (String(l.email).trim().toLowerCase() === email) {
        byEmail.set(email, l.id);
        break;
      }
    }
  }
  if (byEmail.size) for (const row of unique) if (row.event === 'replied' && !row.lead_id && row.email) row.lead_id = byEmail.get(row.email) ?? row.lead_id;

  // Already stored? Then it is a repeated delivery: count it, don't write it.
  const known = new Set<string>();
  const keys = unique.map((r) => r.event_key);
  for (let i = 0; i < keys.length; i += 200) {
    const { data, error } = await admin.from('outreach_email_events').select('event_key').in('event_key', keys.slice(i, i + 200));
    check(error);
    for (const r of (data ?? []) as { event_key: string }[]) known.add(r.event_key);
  }
  const fresh = unique.filter((r) => !known.has(r.event_key));
  summary.duplicates = unique.length - fresh.length;
  for (let i = 0; i < fresh.length; i += 200) {
    const { data, error } = await admin.from('outreach_email_events').upsert(fresh.slice(i, i + 200), { onConflict: 'event_key', ignoreDuplicates: true }).select('event_key');
    check(error);
    summary.recorded += data?.length ?? 0;
  }

  // Side effects run for every event, repeats included: they are idempotent, and a repeat of a delivery whose
  // suppression failed must still suppress. Brevo repeats only a delivery that got no answer, never a 5xx; for an
  // event lost that way, the copy of Brevo's lists before each real batch (pullFromBrevo) still suppresses.
  for (const reason of ['bounce', 'complaint', 'unsubscribe'] as const) {
    const emails = [...new Set(unique.filter((r) => r.email && suppressionFor(r) === reason).map((r) => r.email!))];
    if (!emails.length) continue;
    if (!(await suppress(admin, emails, reason, 'brevo_webhook'))) throw new Error('the suppression list could not be saved');
    summary.suppressed += emails.length;
  }
  const replied = [...new Set(unique.filter((r) => r.event === 'replied').map((r) => r.lead_id).filter((id): id is string => !!id))];
  if (replied.length) {
    // 'sent' or 'uncertain' only: a lead already classified, suppressed or mid-send keeps its status.
    const { data, error } = await admin.from('outreach_leads').update({ status: 'replied', replied_at: now.toISOString() }).in('id', replied).in('status', ['sent', 'uncertain']).select('id');
    if (error && (error.code === '42703' || error.code === 'PGRST204' || /replied_at/.test(error.message))) {
      // replied_at arrives with the outreach canonical migration (20261220120000). Where it is not applied
      // yet, the status alone still ends the sequence — markReply makes the same trade — instead of throwing,
      // which would make the route answer 500 and Brevo discard the event for good.
      const { data: plain, error: plainError } = await admin.from('outreach_leads').update({ status: 'replied' }).in('id', replied).in('status', ['sent', 'uncertain']).select('id');
      check(plainError);
      summary.repliesMarked = plain?.length ?? 0;
    } else {
      check(error);
      summary.repliesMarked = data?.length ?? 0;
    }
  }
  return summary;
}

/** The webhook secret, or null when it is missing or too short to trust. */
export function webhookSecret(): string | null {
  const secret = (process.env.BREVO_WEBHOOK_SECRET || '').trim();
  return secret.length >= 32 ? secret : null;
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * True when the request carries the secret, as `Authorization: Bearer <secret>` (Brevo's webhook "auth" setting)
 * or as the password of Basic auth (`https://brevo:<secret>@…` in the webhook URL). Hashed first, so the comparison
 * is constant-time and leaks nothing about the secret's length.
 */
export function authorizedWebhook(authorization: string | null, secret: string): boolean {
  const header = (authorization ?? '').trim();
  let given = '';
  if (/^bearer\s+/i.test(header)) given = header.replace(/^bearer\s+/i, '');
  else if (/^basic\s+/i.test(header)) {
    try {
      const decoded = Buffer.from(header.replace(/^basic\s+/i, ''), 'base64').toString('utf8');
      given = decoded.slice(decoded.indexOf(':') + 1);
    } catch {
      given = '';
    }
  }
  return timingSafeEqual(digest(given), digest(secret)) && given.length > 0;
}

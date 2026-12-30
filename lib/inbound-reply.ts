// Inbound replies: what a lead's answer looks like when it reaches us at all. Brevo's transactional webhook
// has no reply event — a reply is a plain email to the reply-to address (support@scopeiron.ca unless
// EMAIL_REPLY_TO says otherwise), and nothing in Brevo, the app or the n8n outreach workflow was watching
// that inbox, so replies and plain-email opt-outs were never recorded and the sequence kept sending
// (docs/reply-handling.md). This file is the recording half for any relay that can see the inbox — Brevo
// Inbound Parsing, an n8n mailbox trigger — through POST /api/email/inbound-reply. It never sends anything.
//
// Recording follows the house rule in lib/outreach-reply.ts: a reply is never classified by guessing at its
// text. Any reply ends the sequence (class 'other'). The one exception is a message that is nothing but an
// opt-out — "unsubscribe", "stop", "remove me" and the like, alone — because that is not a classification
// guess, it is the instruction itself, and CASL requires honouring it: it is recorded as 'unsubscribe',
// which suppresses the address everywhere.
import type { Db } from '@/lib/automation';
import { markReply, type ReplyMarking } from '@/lib/outreach-reply';

export interface InboundReply {
  email: string;
  subject: string | null;
  text: string;
}

const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MAX_INBOUND_PER_CALL = 50;

/** A whole message (or a subject with an empty body) that is only an opt-out instruction, nothing else. */
const OPT_OUT_ONLY =
  /^(unsubscribe|unsub|stop|end|quit|opt[\s-]?out|remove me|remove|take me off( your| the)? list|please remove me|no more( e-?mails?)?|do not (e-?mail|contact) me|please stop( e-?mailing me)?)[.! ]*$/i;

export function isOptOutMessage(subject: string | null, text: string): boolean {
  const body = text.replace(/\s+/g, ' ').trim();
  if (body) return OPT_OUT_ONLY.test(body);
  const subj = (subject ?? '').replace(/^((re|fwd?)\s*:\s*)+/i, '').trim();
  return !!subj && OPT_OUT_ONLY.test(subj);
}

const asRecord = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** An address out of a From value: a bare address, "Name <address>", or Brevo's { Address, Name } object. */
function addressOf(value: unknown): string | null {
  const obj = asRecord(value);
  const raw = str(obj?.Address ?? obj?.address) ?? str(value);
  if (!raw) return null;
  const angled = /<([^<>]+)>/.exec(raw)?.[1] ?? raw;
  const email = angled.trim().toLowerCase();
  return ADDRESS.test(email) && email.length <= 320 ? email : null;
}

function one(item: Record<string, unknown>): InboundReply | null {
  const email = addressOf(item.From ?? item.from ?? item.email ?? item.sender ?? item.SenderEmail);
  if (!email) return null;
  const subject = str(item.Subject ?? item.subject) ?? null;
  // Brevo Inbound Parsing names the plain body RawTextBody; a normalized relay (n8n) usually sends text/body.
  const text = str(item.RawTextBody ?? item.text ?? item.body ?? item.plainText ?? item.ExtractedMarkdownMessage) ?? '';
  return { email, subject: subject ? subject.slice(0, 300) : null, text: text.slice(0, 20_000) };
}

/**
 * The replies in one inbound payload, in the shapes the relays send: Brevo Inbound Parsing's
 * `{ items: [...] }`, or a single flat `{ from, subject, text }` (an array of those works too).
 * Anything unparseable is skipped, never guessed at.
 */
export function parseInboundPayload(body: unknown): InboundReply[] {
  const root = asRecord(body);
  const items: unknown[] = Array.isArray(body) ? body : Array.isArray(root?.items) ? root!.items : root ? [root] : [];
  const out: InboundReply[] = [];
  for (const item of items) {
    const record = asRecord(item);
    if (!record) continue;
    const parsed = one(record);
    if (parsed) out.push(parsed);
    if (out.length >= MAX_INBOUND_PER_CALL) break;
  }
  return out;
}

/**
 * Records one inbound reply through markReply: a whole-message opt-out is suppressed as 'unsubscribe';
 * anything else is 'other', which moves the lead to 'replied' and ends its sequence without pretending to
 * know what the reply meant. The subject is kept as the note, for the human who reads the inbox next.
 */
export async function recordInboundReply(admin: Db, reply: InboundReply): Promise<ReplyMarking> {
  const optOut = isOptOutMessage(reply.subject, reply.text);
  return markReply(admin, { email: reply.email, classification: optOut ? 'unsubscribe' : 'other', note: reply.subject });
}

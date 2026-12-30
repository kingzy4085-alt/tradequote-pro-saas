// Inbound replies: what a lead's answer looks like when it reaches us at all. Brevo's transactional webhook
// has no reply event — a reply is a plain email to the reply-to address (support@scopeiron.ca unless
// EMAIL_REPLY_TO says otherwise), and nothing in Brevo, the app or the n8n outreach workflow was watching
// that inbox, so replies and plain-email opt-outs were never recorded and the sequence kept sending
// (docs/reply-handling.md). This file is the recording half for any relay that can see the inbox — Brevo
// Inbound Parsing, an n8n mailbox trigger — through POST /api/email/inbound-reply. It never sends anything.
//
// Recording follows the house rule in lib/outreach-reply.ts: a reply is never classified by guessing at its
// text. Any reply ends the sequence (class 'other'). The one exception is an opt-out: a message that is only
// "stop" or "remove me", or one that asks in so many words to be unsubscribed or not emailed again. CASL
// requires honouring that, so it is recorded as 'unsubscribe', which suppresses the address everywhere.
// Only the sender's own words count: the email they are answering is quoted underneath and has our own
// "Unsubscribe" link in it. An automatic answer (out of office) is not a reply and changes nothing.
import type { Db } from '@/lib/automation';
import { markReply, type ReplyMarking } from '@/lib/outreach-reply';
import { anyCase } from '@/lib/suppressions';

export interface InboundReply {
  email: string;
  subject: string | null;
  text: string;
  /** An out-of-office or other machine answer, by its mail headers or its subject. */
  automatic: boolean;
}

const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MAX_INBOUND_PER_CALL = 50;

/** A whole message (or a subject with an empty body) that is only an opt-out instruction, nothing else. */
const OPT_OUT_ONLY =
  /^(unsubscribe|unsub|stop|end|quit|opt[\s-]?out|remove me|remove|take me off( your| the)? list|please remove me|no more( e-?mails?)?|do not (e-?mail|contact) me|please stop( e-?mailing me)?)[.! ]*$/i;

/** Asks to be left alone, inside a longer message. Each phrase is an instruction about email, not a topic. */
const OPT_OUT_REQUEST =
  /\bunsubscribe\b|\bopt (me|us) out\b|\b(remove|take) (me|us|this (e-?mail|address)|my (e-?mail|address)|our (e-?mail|address))\b.{0,30}\b(from|off)\b|\bstop (e-?mailing|contacting|messaging|sending)\b|\b(do not|don['\u2019]?t) (e-?mail|contact|message) (me|us)\b|\bno (more|further) e-?mails?\b/i;

/** Where the quoted original starts, in the ways mail programs mark it. The last one is our own footer. */
const QUOTE_START =
  /^\s*(>|on\b.{0,300}\bwrote:|le\b.{0,300}\ba [\u00e9e]crit\s*:|-{2,}\s*(original|forwarded) message|_{8,}\s*$|from:\s.+)|scopeiron\.ca\/|^\s*sent by scope iron\b/i;

/** The sender's own words: the message up to the email it quotes. */
export function ownWords(text: string): string {
  // Long "On … wrote:" lines are wrapped onto the next line; join them so the marker is seen
  const lines = text.replace(/\r\n?/g, '\n').replace(/^([ \t]*On\b[^\n]{0,200})\n([^\n]{0,200}wrote:)/gim, '$1 $2').split('\n');
  const end = lines.findIndex((line) => QUOTE_START.test(line));
  return (end === -1 ? lines : lines.slice(0, end)).join('\n').replace(/^\s*(sent from my|get outlook for)\b.*$/gim, '').trim();
}

export function isOptOutMessage(subject: string | null, text: string): boolean {
  // Gmail's own Unsubscribe button sends "unsubscribe" as the subject over a line of Gmail's text
  if (/^unsubscribe[.! ]*$/i.test((subject ?? '').trim())) return true;
  const body = ownWords(text).replace(/\s+/g, ' ').trim();
  if (body) return OPT_OUT_ONLY.test(body) || OPT_OUT_REQUEST.test(body);
  const subj = (subject ?? '').replace(/^((re|fwd?)\s*:\s*)+/i, '').trim();
  return !!subj && OPT_OUT_ONLY.test(subj);
}

const asRecord = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** RFC 3834's header, the older ones mail programs still send, or the subject those programs write. */
function isAutomatic(item: Record<string, unknown>, subject: string | null): boolean {
  const headers = asRecord(item.Headers ?? item.headers) ?? {};
  const named = Object.entries(headers).some(([key, value]) => {
    const name = key.toLowerCase();
    const said = String(value ?? '').toLowerCase();
    if (name === 'auto-submitted') return /auto-(replied|generated|notified)/.test(said);
    if (name === 'precedence') return /auto[_-]reply/.test(said);
    return name === 'x-autoreply' || name === 'x-autorespond' || name === 'x-autoresponder';
  });
  return named || /^(automatic reply|auto[- ]?reply|autoreply|out of office|r[\u00e9e]ponse automatique)\b/i.test((subject ?? '').trim());
}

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
  return { email, subject: subject ? subject.slice(0, 300) : null, text: text.slice(0, 20_000), automatic: isAutomatic(item, subject) };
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

export interface InboundResult extends ReplyMarking {
  /** Set when there was nothing to record: not a failure, and nothing was changed. */
  ignored?: 'automatic' | 'not_a_lead' | 'already_closed';
}

/**
 * Records one inbound reply through markReply: an opt-out is suppressed as 'unsubscribe'; anything else is
 * 'other', which moves the lead to 'replied' and ends its sequence without pretending to know what the reply
 * meant. The subject is kept as the note, for the human who reads the inbox next.
 *
 * The support inbox also gets customers' mail, and people write twice. So a plain message from someone who is
 * not a lead changes nothing, and neither does one from a lead that already unsubscribed, bounced or replied:
 * marking it 'other' again would erase an opt-out or a class a person chose. An opt-out is always recorded.
 */
export async function recordInboundReply(admin: Db, reply: InboundReply): Promise<InboundResult> {
  const optOut = isOptOutMessage(reply.subject, reply.text);
  if (optOut) return markReply(admin, { email: reply.email, classification: 'unsubscribe', note: reply.subject });
  if (reply.automatic) return { ok: true, email: reply.email, ignored: 'automatic' };
  const { data, error } = await admin.from('outreach_leads').select('email, status').ilike('email', anyCase(reply.email)).limit(5);
  if (error || !data) return { ok: false, email: reply.email, reason: 'the lead queue could not be read; nothing was changed' };
  const lead = (data as { email: string; status: string }[]).find((l) => String(l.email).trim().toLowerCase() === reply.email);
  if (!lead) return { ok: true, email: reply.email, leadFound: false, ignored: 'not_a_lead' };
  if (['unsubscribed', 'bounced', 'replied'].includes(lead.status)) return { ok: true, email: reply.email, leadFound: true, status: lead.status, ignored: 'already_closed' };
  return markReply(admin, { email: reply.email, classification: 'other', note: reply.subject });
}

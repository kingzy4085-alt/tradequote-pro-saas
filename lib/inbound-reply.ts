// Inbound replies: what a lead's answer looks like when it reaches us at all. Brevo's transactional webhook
// has no reply event — a reply is a plain email to the reply-to address (support@scopeiron.ca unless
// EMAIL_REPLY_TO says otherwise), and nothing in Brevo, the app or the n8n outreach workflow was watching
// that inbox, so replies and plain-email opt-outs were never recorded and the sequence kept sending
// (docs/reply-handling.md). This file is the recording half for any relay that can see the inbox — Brevo
// Inbound Parsing, an n8n mailbox trigger — through POST /api/email/inbound-reply. It never sends anything.
//
// Recording follows the house rule in lib/outreach-reply.ts: a reply is never classified by guessing at its
// text. Any reply ends the sequence (class 'other'). The one exception is an opt-out: a line that is only
// "stop", or a sentence that asks in so many words, in English or French, to be unsubscribed or not emailed
// again. CASL requires honouring that, so it is recorded as 'unsubscribe', which suppresses the address everywhere.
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

/** Lower case, no accents, straight apostrophes: "Désabonnez-moi" and "desabonnez-moi" read the same. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();

/** A line or sentence that is only an opt-out word. Too short to look for inside a longer sentence. */
const OPT_OUT_ONLY = /^(unsubscribe|unsub|stop|end|quit|remove|opt[ -]?out|no more|arret|arretez|desabonnement|desabonner|desinscription|desinscrire)$/;

/** Words that may come before the instruction. No negation is here, so "please don't unsubscribe me" never matches. */
const LEAD_IN =
  /^(?:(?:please|pls|plz|kindly|just|also|and|so|but|then|can|could|would|will|you|i|i'd|we|we'd|(?:want|like|wish|need|ask|asking|request|requesting)(?: to)?|be|hi|hello|hey|thanks|no thanks|not interested|immediately|svp|s'il vous plait|merci de|veuillez|bonjour|pouvez-vous|je veux|je voudrais|me|nous)[ ,]+)*/;

const MAIL = String.raw`(?:e-?mails?|messages?|mail|mailings?|newsletters?|spam|communications?|correspondence)`;
const WHO = String.raw`(?:me|us|this (?:e-?mail|address|company|business)|(?:my|our) (?:e-?mail|address|company|business|name|contact|info)\w*|\S+@\S+)`;
/** An instruction to stop writing, at the start of a clause. */
const OPT_OUT_REQUEST = new RegExp(
  '^(?:' +
    [
      String.raw`unsubscribed?(?:$| (?:${WHO}|from|now|immediately)\b)`,
      String.raw`opt[ -]?(?:out$|out (?:of|from) (?:this|these|your|all|any|further|the) (?:\w+ )?(?:${MAIL}|list)|(?:me|us) out)`,
      String.raw`(?:remove|removed|delete|take|taken|drop)(?: ${WHO})? (?:from|off)(?:$| (?:of )?(?:your|the|this|that|all|any|future|further|list|mailing|${MAIL}))`,
      String.raw`(?:remove|delete) ${WHO}$`,
      String.raw`stop (?:e-?mailing|contacting|messaging|spamming|writing)\b`,
      String.raw`stop sending(?:$| (?:me|us|these|this|those|your|any|more|${MAIL})\b)`,
      String.raw`stop (?:these|this|those|the|your|all|any)(?: \w+)? ${MAIL}`,
      String.raw`(?:do not|don't|dont|never) (?:e-?mail|contact|message|write|spam)(?:$| (?:to )?(?:${WHO}|again|here|anymore)\b(?!.*\b(?:until|before)\b))`,
      String.raw`(?:do not|don't|dont|never) send (?:(?:me|us) )?(?:(?:any|more|another|further|these|this|those|your|such) )*(?:${MAIL}|anything)`,
      String.raw`(?:do not|don't|dont|no longer) (?:want|wish|care|need)(?: to)? (?:be (?:contacted|e-?mailed)|hear from you|(?:(?:receive|receiving|get|getting) )?(?:(?:any|more|further|these|this|those|your|such) )+(?:\w+ )?${MAIL}|(?:receive|get) ${MAIL})`,
      String.raw`no (?:more|further) (?:${MAIL}|contact)`,
      String.raw`how (?:do|can) (?:i|we) (?:unsubscribe|opt out|get off|stop (?:getting|receiving|these|your))`,
      // French, for the crews outside Quebec who answer in it
      String.raw`(?:desabonne[rz]?|desinscri(?:re|vez|s))(?:$|[ -](?:moi|nous|de|du)\b)`,
      String.raw`(?:retire[rz]?|supprime[rz]?|enleve[rz]?)(?:$|[ -](?:moi|nous)\b.*|(?: \S+){0,4}) (?:de|des|du) (?:votre|vos|la|cette) (?:liste|courriels?|envois?)`,
      String.raw`(?:retirez|supprimez|enlevez)-(?:moi|nous)$`,
      String.raw`ne (?:plus |(?:me |nous |m'|nous ))(?:.{0,20})(?:contacte|ecri|envoye|recevoir)\w*`,
      String.raw`(?:arretez|cessez) (?:de m|de nous|vos|ces|les)`,
      String.raw`plus de courriels?`,
    ].join('|') +
    ')',
);

/** Where an original starts when the mail program does not mark each of its lines. The rest is not the sender's. */
const ORIGINAL_START =
  /^\s*(-{2,}\s*(original|forwarded) message|_{8,}\s*$|from:\s.+|de\s*:\s.+@|sent by scope iron\b|--\s*$)|scopeiron\.ca\/api\/email\/unsubscribe/i;
const ATTRIBUTION = /^\s*(on\b.{0,300}\bwrote:|le\b.{0,300}\ba [\u00e9e]crit\s*:)\s*$/i;
const SENT_FROM = /^\s*(sent from (my|mail|outlook|yahoo|samsung)|get outlook for|envoy[\u00e9e] (de|depuis|\u00e0 partir de) )/i;

/** The sender's own words, above, between or below the lines they quote. */
export function ownWords(text: string): string {
  // Long "On … wrote:" lines are wrapped onto the next line; join them so the marker is seen
  const lines = text.replace(/\r\n?/g, '\n').replace(/^([ \t]*On\b[^\n]{0,200})\n([^\n]{0,200}wrote:)/gim, '$1 $2').split('\n');
  const own: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    // A quoted line is never theirs, and never ends the message: people answer underneath too
    if (/^\s*>/.test(lines[i])) {
      own.push('');
      continue;
    }
    if (ORIGINAL_START.test(lines[i])) break;
    if (ATTRIBUTION.test(lines[i])) {
      // With ">" on the quoted lines, anything without one is theirs. Without it, the rest can't be told apart.
      const next = lines.slice(i + 1).find((l) => l.trim());
      if (!next || !/^\s*>/.test(next)) break;
    } else own.push(SENT_FROM.test(lines[i]) ? '' : lines[i]);
  }
  return own.join('\n').trim();
}

/** "Remove me, please." and "Remove me" are the same request. */
const bare = (s: string) => s.replace(/[\s.!?,]+$/, '').replace(/(?:[ ,]+(?:please|pls|plz|thanks|thank you|now|immediately|asap|svp|s'il vous plait|merci))+$/, '').trim();

function asksToStop(text: string): boolean {
  const said = plain(text);
  // Each line as written, and each sentence with its wrapped lines joined
  const lines = said.split('\n').map((l) => l.replace(/\s+/g, ' ').trim());
  const sentences = said.split(/\n\s*\n/).flatMap((p) => p.replace(/\s+/g, ' ').split(/[.!?]+(?:\s|$)/));
  return [...lines, ...sentences].some((unit) => {
    if (OPT_OUT_ONLY.test(bare(unit.trim().replace(/^(?:please|no thanks|not interested)[ ,]+/, '')))) return true;
    return unit.split(/[,;:]\s|\s[-\u2013\u2014]+\s|(?=\bplease\b)|(?=\b(?:and|so|but)\b)/).some((clause) => OPT_OUT_REQUEST.test(bare(clause.trim()).replace(LEAD_IN, '')));
  });
}

export function isOptOutMessage(subject: string | null, text: string): boolean {
  // Gmail's own Unsubscribe button sends "unsubscribe" as the subject over a line of Gmail's text
  if (/^unsubscribe[.! ]*$/i.test((subject ?? '').trim())) return true;
  const body = ownWords(text);
  if (body) return asksToStop(body);
  return asksToStop((subject ?? '').replace(/^((re|fwd?)\s*:\s*)+/i, ''));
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

const CLOSED = ['unsubscribed', 'bounced', 'replied'];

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
  if (optOut) {
    // Trial emails read this list, not outreach_suppressions, and they name this inbox as the contact. Same row as
    // the unsubscribe link writes. Production has no unique index on it, so look first, then insert.
    const list = () => admin.from('email_unsubscribes');
    const { data: existing, error: readError } = await list().select('email').eq('email', reply.email).eq('scope', 'marketing').limit(1);
    const { error } = existing?.length ? { error: null } : await list().insert({ email: reply.email, scope: 'marketing' });
    const marked = await markReply(admin, { email: reply.email, classification: 'unsubscribe', note: reply.subject });
    if (readError || (error && error.code !== '23505')) return { ...marked, ok: false, reason: 'the unsubscribe could not be saved for trial emails; send it again' };
    return marked;
  }
  if (reply.automatic) return { ok: true, email: reply.email, ignored: 'automatic' };
  const { data, error } = await admin.from('outreach_leads').select('email, status').ilike('email', anyCase(reply.email)).limit(5);
  if (error || !data) return { ok: false, email: reply.email, reason: 'the lead queue could not be read; nothing was changed' };
  const leads = (data as { email: string; status: string }[]).filter((l) => String(l.email).trim().toLowerCase() === reply.email);
  // The same address can be stored twice in different cases; one row still being emailed is what matters
  const lead = leads.find((l) => !CLOSED.includes(l.status)) ?? leads[0];
  if (!lead) return { ok: true, email: reply.email, leadFound: false, ignored: 'not_a_lead' };
  if (CLOSED.includes(lead.status)) return { ok: true, email: reply.email, leadFound: true, status: lead.status, ignored: 'already_closed' };
  return markReply(admin, { email: reply.email, classification: 'other', note: reply.subject });
}

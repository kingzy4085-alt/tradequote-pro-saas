// Manual reply marking for cold outreach. A human (or n8n, on a human's say-so) records what a reply meant;
// this never sends anything and never guesses from the reply text. Marking a reply always ends the sequence:
// negative classes go on the suppression list, the rest move the lead to 'replied', which the sender never picks.
import type { Db } from '@/lib/automation';
import { anyCase, suppress, type SuppressReason } from '@/lib/suppressions';

export const REPLY_CLASSES = ['interested', 'not_interested', 'unsubscribe', 'bounce', 'out_of_office', 'wrong_person', 'other'] as const;
export type ReplyClass = (typeof REPLY_CLASSES)[number];

/** Classes that mean "never email this address again", and the suppression each one records. */
const SUPPRESSING: Partial<Record<ReplyClass, SuppressReason>> = {
  not_interested: 'not_interested',
  unsubscribe: 'unsubscribe',
  bounce: 'bounce',
};

const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface ReplyMarking {
  ok: boolean;
  /** Plain-words reason when ok is false, or a caveat when only part of the marking landed. */
  reason?: string;
  email?: string;
  classification?: ReplyClass;
  /** False when no lead row carries the address (a negative class is still suppressed). */
  leadFound?: boolean;
  /** The lead's status after marking, when a lead was found and updated. */
  status?: string;
  suppressed?: boolean;
  /** True when the classification itself was stored on the lead (needs the reply columns). */
  recorded?: boolean;
}

/**
 * Records a manually classified reply. Fail-closed: an unknown class or a malformed address changes nothing.
 * For a suppressing class the suppression is written first, so even if storing the classification then fails
 * (for example before the reply columns exist), the address is already off every future send.
 */
export async function markReply(admin: Db, input: { email?: unknown; classification?: unknown; note?: unknown }): Promise<ReplyMarking> {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const classification = typeof input.classification === 'string' ? input.classification.trim().toLowerCase() : '';
  if (!ADDRESS.test(email)) return { ok: false, reason: 'email is not a valid address' };
  if (!(REPLY_CLASSES as readonly string[]).includes(classification)) {
    return { ok: false, reason: `classification must be one of ${REPLY_CLASSES.join(', ')}` };
  }
  const replyClass = classification as ReplyClass;
  const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim().slice(0, 500) : null;

  const { data: leads, error: leadError } = await admin.from('outreach_leads').select('id, email, status').ilike('email', anyCase(email)).limit(5);
  if (leadError || !leads) return { ok: false, email, classification: replyClass, reason: 'the lead queue could not be read; nothing was changed' };
  // Every row for the address: the same one can be stored twice in different cases, and each is emailed on its own
  const matches = (leads as { id: string; email: string; status: string }[]).filter((l) => String(l.email).trim().toLowerCase() === email);
  const lead = matches[0];
  const ids = matches.map((l) => l.id);

  const suppressReason = SUPPRESSING[replyClass];
  if (suppressReason) {
    if (!(await suppress(admin, [email], suppressReason, 'manual_reply'))) {
      return { ok: false, email, classification: replyClass, leadFound: !!lead, reason: 'the suppression could not be saved; nothing was marked' };
    }
  }
  if (!lead) {
    return suppressReason
      ? { ok: true, email, classification: replyClass, leadFound: false, suppressed: true, recorded: false }
      : { ok: false, email, classification: replyClass, leadFound: false, reason: 'no lead carries that address; nothing was changed' };
  }

  const status = suppressReason ? (replyClass === 'bounce' ? 'bounced' : 'unsubscribed') : 'replied';
  const { error } = await admin
    .from('outreach_leads')
    .update({ status, reply_classification: replyClass, replied_at: new Date().toISOString(), reply_note: note })
    .in('id', ids);
  if (error) {
    // The sequence is still ended: a suppressing class already moved the lead via suppress(). For the rest,
    // fall back to the status alone, which is what stops follow-ups, and say the classification was not stored.
    if (!suppressReason) {
      const { error: statusError } = await admin.from('outreach_leads').update({ status }).in('id', ids);
      if (statusError) return { ok: false, email, classification: replyClass, leadFound: true, reason: 'the lead could not be updated; it may still be followed up — mark it replied by hand' };
    }
    return {
      ok: true,
      email,
      classification: replyClass,
      leadFound: true,
      status,
      suppressed: !!suppressReason,
      recorded: false,
      reason: 'the reply was marked and the sequence ended, but the classification was not stored (reply columns missing — apply the outreach canonical migration)',
    };
  }
  return { ok: true, email, classification: replyClass, leadFound: true, status, suppressed: !!suppressReason, recorded: true };
}

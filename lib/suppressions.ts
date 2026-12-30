// One place for "never email this address again". Opt-outs, bounces, complaints and "not interested" replies all end
// up in outreach_suppressions, whichever of the site, Brevo or n8n heard first, and opt-outs go back to Brevo.
import type { Db } from '@/lib/automation';

const BREVO_TIMEOUT_MS = 15_000;
const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** For ilike: matches whatever the case, with LIKE's wildcards (an address may hold `_`) taken literally. */
export const anyCase = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** What a caller says, and the reason the table stores for it. */
export const SUPPRESS_REASONS = { unsubscribe: 'unsubscribe', bounce: 'hard_bounce', complaint: 'complaint', not_interested: 'dnc' } as const;
export type SuppressReason = keyof typeof SUPPRESS_REASONS;

/**
 * Adds addresses to the suppression list and takes them out of the outreach queue. False if either can't be saved.
 * The table has no unique index on email, so it looks first, then inserts. Doing it twice changes nothing.
 */
export async function suppress(admin: Db, emails: Iterable<string>, reason: SuppressReason, source: string): Promise<boolean> {
  const list = [...new Set([...emails].map((e) => e.trim().toLowerCase()))].filter((e) => ADDRESS.test(e));
  const leadStatus = reason === 'bounce' ? 'bounced' : 'unsubscribed';
  // 'processing' too: a lead claimed by a running batch must still come out of the queue. The sender only
  // writes its outcome while the lead is still processing, so it cannot overwrite this afterwards.
  const ACTIVE = ['pending', 'sent', 'uncertain', 'processing'];
  for (let i = 0; i < list.length; i += 100) {
    const batch = list.slice(i, i + 100);
    const { data, error } = await admin.from('outreach_suppressions').select('email').in('email', batch);
    if (error || !data) return false;
    const known = new Set(data.map((r: { email: string }) => r.email));
    const fresh = batch.filter((email) => !known.has(email));
    if (fresh.length) {
      const { error: saveError } = await admin.from('outreach_suppressions').insert(fresh.map((email) => ({ email, reason: SUPPRESS_REASONS[reason], source })));
      if (saveError) return false;
    }
    const { error: leadError } = await admin.from('outreach_leads').update({ status: leadStatus }).in('email', batch).in('status', ACTIVE);
    if (leadError) return false;
    // Not every stored lead address is lowercase (provider-history imports kept the case the address arrived
    // in), and an exact .in('email', …) silently misses those rows — the sender hit the same trap and works
    // around it in lib/outreach.ts. Resolve any lead the exact update could not have touched, case-insensitively,
    // confirm the match in code, and move it by id.
    // Without this, a webhook or one-click unsubscribe for a mixed-case lead recorded the suppression but left
    // the lead in 'sent', so its next follow-up still went out.
    for (const email of batch) {
      const { data: near, error: nearError } = await admin.from('outreach_leads').select('id, email').ilike('email', anyCase(email)).in('status', ACTIVE).limit(5);
      if (nearError || !near) return false;
      const ids = (near as { id: string; email: string }[]).filter((l) => String(l.email).trim().toLowerCase() === email).map((l) => l.id);
      if (!ids.length) continue;
      const { error: byIdError } = await admin.from('outreach_leads').update({ status: leadStatus }).in('id', ids).in('status', ACTIVE);
      if (byIdError) return false;
    }
  }
  return true;
}

async function brevoGet<T>(apiKey: string, path: string): Promise<T> {
  const res = await fetch(`https://api.brevo.com/v3${path}`, { headers: { 'api-key': apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(BREVO_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Every address Brevo won't deliver to: hard bounces and spam reports from the last 90 days, and its blocked list. Throws if it can't say. */
export async function brevoRefusals(apiKey: string): Promise<Map<string, SuppressReason>> {
  const refused = new Map<string, SuppressReason>();
  // Brevo leaves the list out of the reply when it is empty
  for (let offset = 0; ; offset += 100) {
    const { contacts = [] } = await brevoGet<{ contacts?: { email: string; reason?: { code?: string } }[] }>(apiKey, `/smtp/blockedContacts?limit=100&offset=${offset}`);
    for (const c of contacts) refused.set(c.email.trim().toLowerCase(), c.reason?.code === 'hardBounce' ? 'bounce' : c.reason?.code === 'contactFlaggedAsSpam' ? 'complaint' : 'unsubscribe');
    if (contacts.length < 100) break;
  }
  for (const [event, reason] of [['hardBounces', 'bounce'], ['spam', 'complaint']] as const) {
    for (let offset = 0; ; offset += 1000) {
      const { events = [] } = await brevoGet<{ events?: { email: string }[] }>(apiKey, `/smtp/statistics/events?event=${event}&days=90&limit=1000&offset=${offset}`);
      for (const e of events) refused.set(e.email.trim().toLowerCase(), reason);
      if (events.length < 1000) break;
    }
  }
  return refused;
}

/** Copies Brevo's refusals into our list. Throws if Brevo can't be read; false if our side can't be saved. */
export async function pullFromBrevo(admin: Db, apiKey: string): Promise<{ ok: boolean; refused: Map<string, SuppressReason> }> {
  const refused = await brevoRefusals(apiKey);
  for (const reason of ['bounce', 'complaint', 'unsubscribe'] as const) {
    const emails = [...refused].filter(([, r]) => r === reason).map(([email]) => email);
    if (emails.length && !(await suppress(admin, emails, reason, 'brevo'))) return { ok: false, refused };
  }
  return { ok: true, refused };
}

/**
 * Tells Brevo not to send campaigns to this address. It is a courtesy copy: our own list is checked before every
 * send, so a failure here is logged and nothing more.
 */
export async function blockInBrevo(email: string): Promise<boolean> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  if (!apiKey) return false;
  try {
    const res = await fetch('https://api.brevo.com/v3/contacts', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), emailBlacklisted: true, updateEnabled: true }),
      signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
    });
    if (!res.ok) console.warn(`Brevo did not record an opt-out (HTTP ${res.status})`);
    return res.ok;
  } catch (err) {
    console.warn('Brevo did not record an opt-out', err instanceof Error ? err.message : err);
    return false;
  }
}

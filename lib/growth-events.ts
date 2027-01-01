// The event list n8n and the scoreboard both run on. Public pages record visits as they happen. Everything
// inside the app is read back from the records themselves by sweepEvents, so a sale, signature or invoice is
// counted from the row that proves it and no customer request ever waits on this.
import { createHash, createHmac } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AttributionSchema, scrubTag, TRADE_IDS, type Attribution } from './attribution';
import { SAMPLE_PREFIX } from './first-win';

/** Sent to n8n. Adding or renaming one changes the contract in docs/n8n-events.md. */
export const SENT_EVENTS = [
  'lead_captured', 'calculator_completed', 'demo_completed', 'trial_started', 'first_quote_created', 'proposal_sent', 'proposal_signed', 'change_order_signed',
  'progress_invoice_created', 'crew_invited', 'subscription_started', 'subscription_cancelled', 'trial_expiring', 'payment_failed', 'winback_eligible', 'unsubscribe', 'suppression',
] as const;
/**
 * What a visitor's browser may report. landing_viewed, calculator_started and the three signup steps are only
 * counted, never sent. The signup steps are what a browser says, not proof: trial_cta_click is a click on a
 * "Start free trial" button (tool = where the button is), signup_started is the first edit of the signup form,
 * and signup_submitted is a signup request the auth service accepted. Only the companies row (trial_started)
 * proves a trial exists.
 */
export const BROWSER_EVENTS = ['landing_viewed', 'calculator_started', 'calculator_completed', 'demo_completed', 'trial_cta_click', 'signup_started', 'signup_submitted'] as const;
export type EventType = (typeof SENT_EVENTS)[number] | (typeof BROWSER_EVENTS)[number];

export interface GrowthEvent {
  /** The same thing always gets the same key. */
  key: string;
  type: EventType;
  company_id?: string | null;
  trade?: string | null;
  province?: string | null;
  campaign?: string | null;
  data?: Record<string, unknown>;
  occurred_at: string;
}

type Db = SupabaseClient;
type Row = Record<string, unknown>;
type DbError = { code?: string; message: string } | null;
const DAY = 86_400_000;
const PAGE = 1000;
/** How far back a sweep looks. A missed day is picked up; records from before this shipped are left alone. */
const LOOK_BACK_DAYS = 7;
const MAX_ATTEMPTS = 8;
const BATCH = 50;

export const TABLE_MISSING = new Set(['42P01', 'PGRST205']);
export class EventsNotReady extends Error {}

function check(error: DbError) {
  if (!error) return;
  if (TABLE_MISSING.has(error.code ?? '')) throw new EventsNotReady('growth_events does not exist yet');
  throw new Error(error.message);
}

async function unsaved(admin: Db, events: GrowthEvent[]): Promise<GrowthEvent[]> {
  const unique = [...new Map(events.map((e) => [e.key, e])).values()];
  const known = new Set<string>();
  for (let i = 0; i < unique.length; i += 100) {
    const { data, error } = await admin.from('growth_events').select('key').in('key', unique.slice(i, i + 100).map((e) => e.key));
    check(error);
    for (const r of data ?? []) known.add(r.key);
  }
  return unique.filter((e) => !known.has(e.key));
}

/** Saves the events not already saved. Returns how many were new. */
export async function recordEvents(admin: Db, events: GrowthEvent[]): Promise<number> {
  const fresh = (await unsaved(admin, events)).map((e) => ({ data: {}, ...e }));
  let added = 0;
  for (let i = 0; i < fresh.length; i += 100) {
    const { data, error } = await admin.from('growth_events').upsert(fresh.slice(i, i + 100), { onConflict: 'key', ignoreDuplicates: true }).select('key');
    check(error);
    added += data?.length ?? 0;
  }
  return added;
}

async function all(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: DbError }>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    // A source table this database doesn't have holds nothing to report
    if (error && TABLE_MISSING.has(error.code ?? '')) return rows;
    if (error) throw new Error(error.message);
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : undefined);

/** Campaign tags worth passing on, first-tagged and last-tagged side by side. Never the visitor's saved quote. */
const tags = (a: Attribution) => ({
  utm_source: a.utm_source,
  utm_medium: a.utm_medium,
  utm_campaign: a.utm_campaign,
  utm_content: a.utm_content,
  first_tagged_at: a.first_tagged_at,
  last_utm_source: a.last_utm_source,
  last_utm_medium: a.last_utm_medium,
  last_utm_campaign: a.last_utm_campaign,
  last_utm_content: a.last_utm_content,
  landing: a.landing,
  referrer: a.referrer,
  tool: a.tool,
});

/** Reads what has happened lately and records it. `now` is passed in so tests can pick the day. */
export async function sweepEvents(admin: Db, now = new Date()): Promise<{ found: number; added: number }> {
  const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  const since = ago(LOOK_BACK_DAYS);
  const seen = now.toISOString();
  const recent = (table: string, columns: string, when = 'created_at') => all((a, b) => admin.from(table).select(columns).gt(when, since).order('id', { ascending: true }).range(a, b));
  const [companies, estimates, sentShares, signedShares, changes, invoices, invites, leads, optOuts, suppressed] = await Promise.all([
    all((a, b) => admin.from('companies').select('id, province, created_at, trial_ends_at, subscription_status, stripe_subscription_id, current_period_end').order('id', { ascending: true }).range(a, b)),
    recent('estimates', 'id, company_id, title, created_at'),
    recent('proposal_shares', 'id, company_id, proposal_id, created_at'),
    recent('proposal_shares', 'id, company_id, proposal_id, decision, decided_at', 'decided_at'),
    recent('change_orders', 'id, company_id, status, signature, approved_at', 'approved_at'),
    recent('invoices', 'id, company_id, project_id, created_at'),
    recent('invitations', 'id, company_id, created_at'),
    recent('leads', 'id, email, data, created_at'),
    // All of them, not just the latest: whoever sends has to know every address that said no
    all((a, b) => admin.from('email_unsubscribes').select('email, scope').order('email', { ascending: true }).order('scope', { ascending: true }).range(a, b)),
    all((a, b) => admin.from('outreach_suppressions').select('id, email, domain, reason').order('id', { ascending: true }).range(a, b)),
  ]);

  const events: GrowthEvent[] = [];
  const add = (type: EventType, id: unknown, company_id: unknown, occurred_at: unknown, data: Record<string, unknown> = {}) => events.push({ key: `${type}:${id}`, type, company_id: (company_id as string) ?? null, occurred_at: iso(occurred_at)!, data });

  const firstQuotes = new Map<string, Row>();
  for (const e of estimates) {
    if (!e.company_id || str(e.title)?.startsWith(SAMPLE_PREFIX)) continue;
    const held = firstQuotes.get(String(e.company_id));
    if (!held || iso(e.created_at)! < iso(held.created_at)!) firstQuotes.set(String(e.company_id), e);
  }
  if (firstQuotes.size) {
    // A company that was already quoting before the look-back is not on its first quote
    const older = await all((a, b) => admin.from('estimates').select('id, company_id, title').in('company_id', [...firstQuotes.keys()]).lt('created_at', since).order('id', { ascending: true }).range(a, b));
    for (const e of older) if (!str(e.title)?.startsWith(SAMPLE_PREFIX)) firstQuotes.delete(String(e.company_id));
  }
  for (const [c, e] of firstQuotes) add('first_quote_created', c, c, e.created_at, { estimate_id: String(e.id) });
  for (const s of sentShares) if (s.proposal_id) add('proposal_sent', s.proposal_id, s.company_id, s.created_at, { proposal_id: s.proposal_id });
  for (const s of signedShares) if (s.decision === 'accepted') add('proposal_signed', s.proposal_id ?? s.id, s.company_id, s.decided_at, { proposal_id: s.proposal_id });
  for (const c of changes) if (c.status === 'Approved' && c.signature) add('change_order_signed', c.id, c.company_id, c.approved_at, { change_order_id: c.id });
  for (const i of invoices) if (i.project_id) add('progress_invoice_created', i.id, i.company_id, i.created_at, { invoice_id: i.id, project_id: i.project_id });
  for (const i of invites) add('crew_invited', i.id, i.company_id, i.created_at);

  for (const c of companies) {
    const status = c.subscription_status;
    const ends = iso(c.trial_ends_at);
    const period = iso(c.current_period_end);
    const sub = str(c.stripe_subscription_id);
    if (iso(c.created_at)! > since) add('trial_started', c.id, c.id, c.created_at, { trial_ends_at: ends });
    if (status === 'trialing' && ends && ends > seen && ends < ago(-2)) add('trial_expiring', `${c.id}:${ends.slice(0, 10)}`, c.id, seen, { trial_ends_at: ends });
    // Stripe keeps the exact times. These carry the time we first saw the change, at most one sweep late
    if (sub && status === 'active') add('subscription_started', sub, c.id, seen);
    if (sub && status === 'past_due') add('payment_failed', `${sub}:${period?.slice(0, 10) ?? ''}`, c.id, seen);
    if (sub && status === 'canceled') add('subscription_cancelled', sub, c.id, seen);
    const lapsed = status === 'canceled' ? period : status === 'trialing' && !sub ? ends : undefined;
    if (lapsed && lapsed < ago(14) && lapsed > ago(45)) add('winback_eligible', c.id, c.id, seen, { lapsed_at: lapsed });
  }

  for (const l of leads) {
    const d = (l.data ?? {}) as { source?: string; tool?: string; trade?: string; province?: string; consent?: { marketing?: boolean; at?: string; wording?: string }; attribution?: unknown };
    const a = AttributionSchema.parse(d.attribution ?? {});
    const agreed = d.consent?.marketing === true;
    events.push({
      key: `lead_captured:${l.id}`,
      type: 'lead_captured',
      occurred_at: iso(l.created_at)!,
      // Lead data is whatever was stored with the form: only a known trade / province code counts.
      trade: d.trade && (TRADE_IDS as readonly string[]).includes(d.trade) ? d.trade : a.trade,
      province: d.province && /^[A-Z]{2}$/.test(d.province) ? d.province : a.province,
      campaign: a.utm_campaign,
      // The address goes out only with the consent that allows it to be used
      data: { ...tags(a), source: scrubTag(d.source, 60), tool: scrubTag(d.tool, 80) ?? a.tool, marketing_consent: agreed, ...(agreed ? { email: l.email, consent_at: d.consent?.at, consent_wording: d.consent?.wording } : {}) },
    });
  }
  for (const u of optOuts) events.push({ key: `unsubscribe:${hash(`${u.scope}:${String(u.email).toLowerCase()}`)}`, type: 'unsubscribe', occurred_at: seen, data: { email: u.email, scope: u.scope } });
  for (const s of suppressed) events.push({ key: `suppression:${s.id}`, type: 'suppression', occurred_at: seen, data: { email: s.email, domain: s.domain, reason: s.reason } });

  // Where each company came from: its owner's signup tags
  const fresh = await unsaved(admin, events);
  const ids = [...new Set(fresh.flatMap((e) => e.company_id ?? []))];
  if (ids.length) {
    const provinceOf = new Map(companies.map((c) => [c.id, str(c.province)]));
    const from = new Map<string, Attribution>();
    const owners = await all((a, b) => admin.from('company_users').select('user_id, company_id').eq('role', 'owner').in('company_id', ids).order('user_id', { ascending: true }).range(a, b));
    for (const o of owners) {
      const { data } = await admin.auth.admin.getUserById(String(o.user_id));
      from.set(String(o.company_id), AttributionSchema.parse(data?.user?.user_metadata?.attribution ?? {}));
    }
    for (const e of fresh) {
      if (!e.company_id) continue;
      const a = from.get(e.company_id) ?? {};
      Object.assign(e, { trade: a.trade, province: provinceOf.get(e.company_id) ?? a.province, campaign: a.utm_campaign });
      // The trial and the payment both carry the full tags, so a paid customer can be traced to the
      // platform and post (utm_source / utm_content), not just the campaign every social post shares.
      if (e.type === 'trial_started' || e.type === 'subscription_started') e.data = { ...e.data, ...tags(a) };
    }
  }
  return { found: events.length, added: await recordEvents(admin, fresh) };
}

/** `t=<unix seconds>,v1=<hex>`: HMAC-SHA256 of "<t>.<body>". The time is signed so an old message can't be replayed. */
export function signature(secret: string, body: string, seconds: number): string {
  return `t=${seconds},v1=${createHmac('sha256', secret).update(`${seconds}.${body}`).digest('hex')}`;
}

/** Where to send events, or null. Both settings are needed: an unsigned event is never sent. */
export function eventTarget(): { url: string; secret: string } | null {
  const url = process.env.EVENTS_WEBHOOK_URL?.trim();
  const secret = process.env.EVENTS_WEBHOOK_SECRET?.trim();
  return url?.startsWith('https://') && secret && secret.length >= 32 ? { url, secret } : null;
}

/** Sends what is waiting. A failure waits 5 minutes, then twice as long each time, and stops after 8 tries. */
export async function deliverEvents(admin: Db, now = new Date()): Promise<{ sent: number; failed: number; reason?: string }> {
  const target = eventTarget();
  if (!target) return { sent: 0, failed: 0, reason: 'EVENTS_WEBHOOK_URL (https) and EVENTS_WEBHOOK_SECRET (32 or more characters) are not both set' };
  const { data, error } = await admin
    .from('growth_events')
    .select('id, key, type, company_id, trade, province, campaign, data, occurred_at, attempts')
    .is('delivered_at', null)
    .in('type', [...SENT_EVENTS])
    .lt('attempts', MAX_ATTEMPTS)
    .lt('next_attempt_at', now.toISOString())
    .order('occurred_at', { ascending: true })
    .limit(BATCH);
  check(error);
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  for (const e of data ?? []) {
    // The daily job waits 30 seconds for this route. What is left goes next time
    if (Date.now() - started > 12_000) break;
    const attempts = Number(e.attempts) + 1;
    // Claim it first, so two runs at once can't both send it
    const { data: mine, error: claimError } = await admin
      .from('growth_events')
      .update({ attempts, next_attempt_at: new Date(now.getTime() + 5 * 60_000 * 2 ** (attempts - 1)).toISOString() })
      .eq('id', e.id)
      .eq('attempts', e.attempts)
      .select('id');
    check(claimError);
    if (!mine?.length) continue;
    const body = JSON.stringify({ id: e.key, event: e.type, occurred_at: e.occurred_at, company_id: e.company_id, trade: e.trade, province: e.province, campaign: e.campaign, data: e.data });
    let problem = '';
    try {
      const res = await fetch(target.url, {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-ScopeIron-Event-Id': e.key, 'X-ScopeIron-Signature': signature(target.secret, body, Math.floor(Date.now() / 1000)) },
        body,
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) problem = `HTTP ${res.status}`;
    } catch (err) {
      problem = err instanceof Error ? err.name : 'Network error';
    }
    const { error: saveError } = await admin.from('growth_events').update(problem ? { last_error: problem } : { delivered_at: new Date().toISOString(), last_error: null }).eq('id', e.id);
    check(saveError);
    if (problem) failed++;
    else sent++;
  }
  return { sent, failed };
}

// Cold outreach, run by n8n and the daily cron. Fails closed: if a switch, cap, opt-out list, bounce list or template
// can't be read, nothing is sent.
import { randomUUID } from 'node:crypto';
import { OUTREACH_SENDER, verifiedSenders } from './brevo-sender';
import type { Db } from '@/lib/automation';
import { env } from '@/lib/env';
import { pullFromBrevo, type SuppressReason } from '@/lib/suppressions';
import { loadTemplate, renderTemplate, type OutreachTemplate } from '@/lib/outreach-email';
import { ALL_TEMPLATES, campaignFor, ctaUrl, leadScore, maxStep, nextStep, stepOfTemplate, templateFor, TRADE_JOBS, tradeOf, variantFor, variantTag, type OutreachStep } from '@/lib/outreach-sequence';
import { COUNT_SENDS_FROM, capDay, openProvinces, perRun, warmup } from '@/lib/outreach-schedule';
import { loadSubjectState, subjectVariant, type Variant } from '@/lib/outreach-ab';
import { SenderPlan, firstSender, globalCap, loadSenders, markSender, senderConfig, senderOf, senderView, type SenderView } from '@/lib/outreach-senders';
import { planPriceMonthly } from '@/lib/plan';
import { unsubscribeUrl } from '@/lib/trial-emails';

const BATCH_LIMIT = 25;
const BREVO_TIMEOUT_MS = 15_000;
const PAGE = 1000;
const DAY_MS = 86_400_000;
const TEMPLATE = 'step-1-intro';
/** At most this many emails to one company domain in a day, across every step. */
export const DOMAIN_DAILY_CAP = 2;
/** How many leads each queue read ranks. Wider than any run, so ranking covers the queue, not just its oldest rows. */
const POOL_SIZE = 200;
/** Sent leads are read in pages of this many, with their send log, until enough follow-ups are due. */
const FOLLOW_UP_PAGE = 100;
/** At most this many pages of sent leads are read per run. */
const FOLLOW_UP_PAGES = 20;
/** Why the law allows the email. The same list as outreach/import-leads.cjs. A lead without one is never picked. */
export const CONSENT_BASES = ['express_consent', 'existing_business_relationship', 'published_business_address', 'disclosed_business_address'];

/** An inquiry is good for six months and a purchase for two years. The table doesn't say which, so the shorter one applies. */
const RELATIONSHIP_DAYS = 180;
const dateOnly = (t: number) => new Date(t).toISOString().slice(0, 10);

/** True if the lead says where the address came from, when, and why the email is about their work, and that still counts. */
export function consentProven(lead: { consent_basis?: string | null; consent_source?: string | null; consent_found_on?: string | null; relevance_note?: string | null }, now: Date): boolean {
  const found = lead.consent_found_on ?? '';
  return (
    CONSENT_BASES.includes(lead.consent_basis ?? '') &&
    !!lead.consent_source?.trim() &&
    !!lead.relevance_note?.trim() &&
    /^\d{4}-\d{2}-\d{2}$/.test(found) &&
    found <= dateOnly(now.getTime()) &&
    (lead.consent_basis !== 'existing_business_relationship' || found >= dateOnly(now.getTime() - RELATIONSHIP_DAYS * DAY_MS))
  );
}

/** Scheduled sends are a preview unless OUTREACH_DRY_RUN says plainly to send. The batch then checks its own two switches as well. */
export const outreachDryRun = (): boolean => (process.env.OUTREACH_DRY_RUN || '').trim().toLowerCase() !== 'false';

export interface OutreachSummary {
  dryRun: boolean;
  /** Why nothing was attempted, or why the batch stopped early. */
  reason?: string;
  sendingEnabled: boolean;
  brevoConfigured: boolean;
  /** False while BUSINESS_MAILING_ADDRESS is missing; nothing can be sent without it. */
  addressConfigured: boolean;
  /** Warm-up week, and today's cap: the lower of that week's and daily_cap in outreach_settings. */
  week?: number;
  dailyCap?: number;
  sentToday?: number;
  processed: number;
  sent: number;
  wouldSend: number;
  suppressed: number;
  uncertain: number;
  /** Left alone because the proof of consent is incomplete or too old. */
  noConsent: number;
  /** True only with a successful own-inbox seed in the last 30 days. A real batch refuses without it. */
  seedReady: boolean;
  /** Sends (or would-sends on a dry run) by sequence step. */
  byStep: Record<OutreachStep, number>;
  /** Left for a later run because their domain already had its share today. */
  domainSkipped: number;
  /** Each listed sender's state, once the run got far enough to work it out. */
  senders?: SenderView[];
  /** Left for a later run because no sender may send it now: a follow-up whose own sender is paused, off or full. */
  senderWaiting: number;
  /** Claims left in 'processing' past their expiry when the run started (a crashed run). */
  stuckProcessing: number;
  /** Of those, how many this run healed. Always 0 on a dry run, which never writes. */
  reaped: number;
}

/** Matches whatever the case, with LIKE's wildcards (an address may hold `_`) taken literally. */
const anyCase = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** True or false when the lists give a clear answer, null when one can't be read. */
export async function isOptedOut(admin: Db, email: string): Promise<boolean | null> {
  const domain = email.split('@')[1] ?? '';
  const [unsubscribed, byEmail, byDomain] = await Promise.all([
    admin.from('email_unsubscribes').select('email').ilike('email', anyCase(email)).eq('scope', 'marketing').limit(1),
    admin.from('outreach_suppressions').select('id').eq('email', email).limit(1),
    admin.from('outreach_suppressions').select('id').eq('domain', domain).limit(1),
  ]);
  if ([unsubscribed, byEmail, byDomain].some((r) => r.error || !r.data)) return null;
  return [unsubscribed, byEmail, byDomain].some((r) => r.data!.length > 0);
}

/**
 * Outcomes that use up the cap. 'attempted' is a send in flight or one whose run crashed after claiming: it may
 * have gone out, so it counts. 'refused' is Brevo saying nothing went out, so it does not. Seed rows never count.
 * Counting reads the send log, never outreach_leads.sent_at: a follow-up claim overwrites sent_at, which used to
 * erase the earlier step from the cap and the warm-up.
 */
export const COUNTED_OUTCOMES = ['attempted', 'sent', 'uncertain'];

/** When every counted send since the warm-up began went out, or null if that can't be read. */
async function sendTimes(admin: Db): Promise<string[] | null> {
  const times: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from('outreach_send_log').select('created_at, consent_basis').gt('created_at', COUNT_SENDS_FROM).in('outcome', COUNTED_OUTCOMES).order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error || !data) return null;
    const counted = data.filter((r: { consent_basis?: string }) => r.consent_basis !== 'seed_test');
    // A counted row with no readable time can't be placed in a cap day: refuse rather than undercount.
    if (counted.some((r: { created_at?: string }) => !Number.isFinite(Date.parse(String(r.created_at))))) return null;
    times.push(...counted.map((r: { created_at: string }) => String(r.created_at)));
    if (data.length < PAGE) return times;
  }
}

/** Counted sends on today's cap day, or null if they can't be counted. */
async function countToday(admin: Db, now: Date): Promise<number | null> {
  // A day is at most 25 hours long
  const { data, error } = await admin.from('outreach_send_log').select('created_at, consent_basis').gt('created_at', new Date(now.getTime() - DAY_MS - 3_600_000).toISOString()).in('outcome', COUNTED_OUTCOMES);
  if (error || !data) return null;
  const counted = data.filter((r: { consent_basis?: string }) => r.consent_basis !== 'seed_test');
  if (counted.some((r: { created_at?: string }) => !Number.isFinite(Date.parse(String(r.created_at))))) return null;
  return counted.filter((r: { created_at: string }) => capDay(new Date(String(r.created_at))) === capDay(now)).length;
}

/**
 * Whether today's counted sends, this run's own attempted row included, now exceed the daily cap or the domain's
 * cap, or its sender's own cap. Read after the row is written, so it sees every overlapping run that has also written one.
 */
async function overCap(admin: Db, now: Date, domain: string, dailyCap: number, from: { address: string; cap: number | null }): Promise<'daily cap' | 'domain cap' | 'sender cap' | 'unreadable' | null> {
  const { data, error } = await admin.from('outreach_send_log').select('email, created_at, consent_basis, detail').in('outcome', COUNTED_OUTCOMES).gte('created_at', new Date(now.getTime() - DAY_MS - 3_600_000).toISOString()).limit(5000);
  if (error || !data) return 'unreadable';
  const today = (data as { email?: string | null; created_at: string; consent_basis?: string; detail?: string | null }[]).filter((r) => r.consent_basis !== 'seed_test' && Number.isFinite(Date.parse(String(r.created_at))) && capDay(new Date(r.created_at)) === capDay(now));
  if (today.length > dailyCap) return 'daily cap';
  if (domain && today.filter((r) => String(r.email ?? '').trim().toLowerCase().split('@')[1] === domain).length > DOMAIN_DAILY_CAP) return 'domain cap';
  if (from.cap !== null && today.filter((r) => senderOf(r.detail) === from.address).length > from.cap) return 'sender cap';
  return null;
}

/**
 * Why the last 7 days say to stop, null if they look fine, undefined if they can't be read. One spam complaint is enough:
 * at this volume it is already past the 0.3% where mail providers start blocking. So are two bounces over 3% of sends.
 * A complaint counts from the suppression list or from Brevo's events: someone who had already unsubscribed is on the
 * list for that, so their later complaint is only in the events. Sends are counted from the log; bounces are leads now marked bounced whose last send was in the window.
 * It also stops when one address got the same step twice in the window. That is not a threshold: it should never
 * happen, so if it does a send safeguard has failed, and nothing more goes out until someone has looked.
 */
export async function reputationProblem(admin: Db, now: Date): Promise<string | null | undefined> {
  const since = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const [sends, bouncedLeads, complaints, reported] = await Promise.all([
    admin.from('outreach_send_log').select('consent_basis, email, template').gt('created_at', since).in('outcome', COUNTED_OUTCOMES),
    admin.from('outreach_leads').select('id').eq('status', 'bounced').gt('sent_at', since),
    admin.from('outreach_suppressions').select('id').eq('reason', 'complaint').gt('created_at', since).limit(1),
    admin.from('outreach_email_events').select('id').eq('event', 'complained').eq('is_test', false).gt('occurred_at', since).limit(1),
  ]);
  if (sends.error || !sends.data || bouncedLeads.error || !bouncedLeads.data || complaints.error || !complaints.data || reported.error || !reported.data) return undefined;
  if (complaints.data.length || reported.data.length) return 'someone reported spam in the last 7 days';
  const counted = (sends.data as { consent_basis?: string; email?: string | null; template?: string | null }[]).filter((r) => r.consent_basis !== 'seed_test');
  const seen = new Set<string>();
  for (const row of counted) {
    const address = String(row.email ?? '').trim().toLowerCase();
    if (!address || !row.template) continue;
    const key = `${address}|${stepOfTemplate(row.template)}`;
    if (seen.has(key)) return `one address was sent step ${stepOfTemplate(row.template)} twice in the last 7 days, so a send safeguard failed`;
    seen.add(key);
  }
  const total = counted.length;
  const bounced = bouncedLeads.data.length;
  return bounced >= 2 && total > 0 && bounced / total > 0.03 ? `${bounced} of ${total} emails bounced in the last 7 days` : null;
}

/**
 * How long a claim may sit in 'processing' before its run is presumed dead. A run is capped at 300s and one Brevo
 * call at 15s, so 30 minutes is far past any live claim; the claim time is sent_at, which claiming sets to now.
 */
export const CLAIM_TTL_MS = 30 * 60_000;

/** Leads stranded in 'processing' past the claim expiry, or null if they can't be read. */
async function stuckClaims(admin: Db, now: Date): Promise<{ id: string; sent_at?: string | null }[] | null> {
  const { data, error } = await admin.from('outreach_leads').select('id, sent_at').eq('status', 'processing').lt('sent_at', new Date(now.getTime() - CLAIM_TTL_MS).toISOString()).limit(200);
  if (error || !data) return null;
  return data as { id: string; sent_at?: string | null }[];
}

/**
 * Heals claims a crashed run stranded in 'processing', from send-log proof only. The log row is written before
 * Brevo is called, so: no log row means nothing was sent and the lead goes back in the queue; a 'sent' row means
 * it went out; a 'refused' row means it did not; 'attempted'/'uncertain' may have gone out, so the lead is set
 * aside as uncertain and never retried automatically. Returns how many were healed, or null if any read or write
 * failed — the caller then sends nothing.
 */
async function reapStuckClaims(admin: Db, now: Date): Promise<number | null> {
  const stuck = await stuckClaims(admin, now);
  if (stuck === null) return null;
  let healed = 0;
  for (const lead of stuck) {
    const { data: log, error: logError } = await admin.from('outreach_send_log').select('outcome, created_at').eq('lead_id', lead.id).order('created_at', { ascending: true }).limit(100);
    if (logError || !log) return null;
    const rows = log as { outcome: string; created_at: string }[];
    const sentRows = rows.filter((r) => r.outcome === 'sent');
    const last = rows[rows.length - 1];
    // Back to 'sent' only with log proof an earlier step went out; otherwise back to the queue.
    const backTo = sentRows.length ? { status: 'sent', sent_at: sentRows[sentRows.length - 1].created_at } : { status: 'pending', sent_at: null };
    const next =
      !last || last.outcome === 'refused'
        ? { ...backTo, last_error: 'claim expired before the send was recorded; put back by the reaper' }
        : last.outcome === 'sent'
          ? { status: 'sent', sent_at: last.created_at, last_error: null }
          : { status: 'uncertain', last_error: 'claim expired with the send outcome unknown; never retried automatically' };
    // Only while still processing, so a suppression or reply that landed meanwhile is never overwritten.
    const { data: updated, error } = await admin.from('outreach_leads').update(next).eq('id', lead.id).eq('status', 'processing').select('id');
    if (error) return null;
    if (updated?.length) healed++;
  }
  return healed;
}

/** Only the word true turns sending on. Missing, blank or anything else leaves it off. */
export const outreachEnabled = () => (process.env.OUTREACH_ENABLED || '').trim().toLowerCase() === 'true';

type Recipient = { company_name?: string | null; contact_name?: string | null; personalized_line?: string | null; trade?: string | null; province?: string | null };

/** The email as Brevo takes it. The seed test and the real batch both use this, so the seed shows what a lead would get. */
function compose(template: OutreachTemplate, email: string, to: Recipient, step: OutreachStep = 1, { variant = variantFor(email, step), seed = false, from = OUTREACH_SENDER }: { variant?: Variant; seed?: boolean; from?: string } = {}) {
  const siteUrl = (process.env.OUTREACH_SITE_URL || 'https://scopeiron.ca').replace(/\/$/, '');
  const replyTo = env.emailReplyTo() || 'support@scopeiron.ca';
  const link = unsubscribeUrl(siteUrl, email, env.unsubscribeSecret());
  const campaign = campaignFor(step, tradeOf(to.trade));
  const message = renderTemplate(template, {
    GREETING: to.personalized_line?.trim() || `Hi ${to.contact_name?.trim() || 'there'},`,
    COMPANY_NAME: to.company_name?.trim() || 'your crew',
    BUSINESS_ADDRESS: env.businessAddress(),
    UNSUBSCRIBE_URL: link,
    // sip_self keeps our own test clicks out of the visitor counts (lib/track.ts)
    CTA_URL: `${ctaUrl(siteUrl, step, tradeOf(to.trade), variant, to.province)}${seed ? '&sip_self=1' : ''}`,
    JOB: TRADE_JOBS[tradeOf(to.trade)],
    PRICE: planPriceMonthly(),
  }, variant);
  const body = JSON.stringify({
    sender: { name: 'Kyle Ingalls · Scope Iron Pro', email: from },
    replyTo: { email: replyTo, name: 'Scope Iron Pro' },
    to: [{ email, name: to.contact_name || to.company_name || undefined }],
    headers: {
      // The link only. With a mailto here too, Gmail can email the opt-out to the reply inbox, where nothing records it.
      'List-Unsubscribe': `<${link}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      // Brevo hands this back on every webhook event, so lib/brevo-events.ts can name the campaign even
      // when the send log can't be matched. Campaign slugs only, never the address.
      'X-Mailin-custom': new URLSearchParams({ utm_campaign: campaign, utm_content: variantTag(variant) }).toString(),
    },
    // Lets Brevo's own statistics be filtered by campaign and subject variant
    tags: [campaign, variantTag(variant)],
    subject: message.subject,
    htmlContent: message.html,
    textContent: message.text,
  });
  return { subject: message.subject, body };
}

/** Our own inboxes. A seed test can't reach any other address. */
export const SEED_INBOXES = ['support@scopeiron.ca', 'hello@scopeiron.ca'] as const;
const SEED_LEAD_ID = '00000000-0000-4000-8000-000000000000';

export interface SeedSummary {
  dryRun: boolean;
  reason?: string;
  /** Readiness for a real seed, reported on dry runs too so blockers are visible before anyone flips a switch. */
  outreachEnabled: boolean;
  brevoConfigured: boolean;
  addressConfigured: boolean;
  /** The step-1 template loads and carries the CASL address + unsubscribe placeholders. */
  templateReady: boolean;
  /** UNSUBSCRIBE_SECRET (or its CRON_SECRET fallback) is set, so unsubscribe links can be signed. */
  unsubscribeConfigured: boolean;
  /** Every blocker for a real seed, in plain words. Empty means ready — it never means approved. */
  blockers: string[];
  results: { email: string; outcome: 'would send' | 'sent' | 'opted out' | 'failed'; detail?: string }[];
}

/**
 * Sends the real email to our own inboxes, to check delivery and the opt-out link before sending_enabled goes on.
 * A dry run unless dryRun is exactly false. Like the batch, a real one needs OUTREACH_ENABLED, readable opt-out lists
 * and a written send log. It doesn't need sending_enabled, and takes no recipient from the caller. `from` tests another
 * sender: it must be listed in lib/sending-domains.json (it may still be off) and be verified in Brevo.
 */
export async function runSeedTest(admin: Db, options: { dryRun?: boolean; from?: unknown } = {}): Promise<SeedSummary> {
  const dryRun = options.dryRun !== false;
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  let templateReady = false;
  try {
    // Every step and trade variant must load before any of them can go to a prospect.
    templateReady = ALL_TEMPLATES.every((name) => {
      const t = loadTemplate(name);
      return [t.html, t.text].every((part) => part.includes('{{BUSINESS_ADDRESS}}') && part.includes('{{UNSUBSCRIBE_URL}}') && part.includes('{{CTA_URL}}'));
    });
  } catch {
    templateReady = false;
  }
  const unsubscribeConfigured = !!((process.env.UNSUBSCRIBE_SECRET || process.env.CRON_SECRET || '').trim());
  const summary: SeedSummary = {
    dryRun,
    results: [],
    outreachEnabled: outreachEnabled(),
    brevoConfigured: !!apiKey,
    addressConfigured: !!(process.env.BUSINESS_MAILING_ADDRESS || '').trim(),
    templateReady,
    unsubscribeConfigured,
    blockers: [],
  };
  summary.blockers = [
    ...(summary.outreachEnabled ? [] : ['OUTREACH_ENABLED is not set to true']),
    ...(summary.brevoConfigured ? [] : ['BREVO_API_KEY is not set']),
    ...(summary.addressConfigured ? [] : ['BUSINESS_MAILING_ADDRESS is not set']),
    ...(templateReady ? [] : ['an outreach template is missing its business-address, unsubscribe or calculator-link placeholder']),
    ...(unsubscribeConfigured ? [] : ['UNSUBSCRIBE_SECRET / CRON_SECRET is not set, so unsubscribe links cannot be signed']),
  ];
  const stop = (reason: string) => ({ ...summary, reason });
  if (!dryRun && !outreachEnabled()) return stop('OUTREACH_ENABLED is not set to true');
  if (!dryRun && !apiKey) return stop('BREVO_API_KEY is not set');
  if (!(process.env.BUSINESS_MAILING_ADDRESS || '').trim()) return stop('BUSINESS_MAILING_ADDRESS is not set');
  if (!templateReady) return stop('an email template could not be loaded, or is missing its business-address, unsubscribe or calculator-link placeholder');
  if (!unsubscribeConfigured) return stop('UNSUBSCRIBE_SECRET / CRON_SECRET is not set, so unsubscribe links cannot be signed');
  const listed = senderConfig();
  if ('error' in listed) return stop(`lib/sending-domains.json is not valid: ${listed.error}`);
  const from = options.from === undefined ? OUTREACH_SENDER : listed.config.senders.find((s) => s.address === options.from)?.address;
  if (!from) return stop('that sender is not listed in lib/sending-domains.json');
  if (!dryRun && from !== OUTREACH_SENDER && !(await verifiedSenders([from]))?.has(from)) return stop('that sender is not verified in Brevo, or Brevo could not be asked');

  for (const email of SEED_INBOXES) {
    const optedOut = await isOptedOut(admin, email);
    if (optedOut === null) return stop('an opt-out list could not be read');
    if (optedOut) {
      summary.results.push({ email, outcome: 'opted out' });
      continue;
    }
    const { subject, body } = compose(loadTemplate(TEMPLATE), email, { company_name: 'Scope Iron Pro (seed test)' }, 1, { seed: true, from });
    if (dryRun) {
      summary.results.push({ email, outcome: 'would send' });
      continue;
    }
    const id = randomUUID();
    const { error } = await admin.from('outreach_send_log').insert({ id, lead_id: SEED_LEAD_ID, email, template: TEMPLATE, subject, consent_basis: 'seed_test', consent_source: 'Our own inbox', detail: markSender(undefined, from) ?? null, created_at: new Date().toISOString() });
    if (error) return stop('the send log could not be written');
    let outcome: 'sent' | 'refused' | 'uncertain' = 'uncertain';
    let detail: string | undefined;
    let messageId: string | null = null;
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
      });
      if (res.ok) {
        outcome = 'sent';
        messageId = (await res.json().catch(() => null))?.messageId ?? null;
      } else {
        if (res.status < 500) outcome = 'refused';
        detail = `HTTP ${res.status}`;
      }
    } catch (err) {
      detail = err instanceof Error ? err.message : 'Network error';
    }
    const { error: logError } = await admin.from('outreach_send_log').update({ outcome, finished_at: new Date().toISOString(), detail: markSender(detail, from) ?? null, provider_message_id: messageId }).eq('id', id);
    if (logError) console.error('Seed test log not updated; the entry stays as attempted', logError);
    summary.results.push({ email, outcome: outcome === 'sent' ? 'sent' : 'failed', detail });
  }
  return summary;
}

/** A batch refuses to run once the last successful seed is 30 days old, so it is renewed a week before. */
const SEED_RENEW_DAYS = 23;
/** At most one try a day, so a refused address isn't tried every hour. A little under a day, because the job drifts. */
const SEED_RETRY_MS = 20 * 60 * 60_000;

/**
 * Seed tests for the hourly job, which has nobody to ask for them. An address gets one when it is switched on and its
 * last success is SEED_RENEW_DAYS old, or when its line says `seedTest: true` and it has none yet. Like a batch it
 * needs both switches. It can only write to SEED_INBOXES. It proves that Brevo accepted the email, not that it
 * missed the spam folder: a person still checks that before a new address is switched on.
 */
export async function runDueSeedTests(admin: Db, now = new Date()): Promise<{ domain: string; sent: number; reason?: string }[]> {
  const listed = senderConfig();
  if ('error' in listed || !outreachEnabled()) return [];
  const { data: settings, error } = await admin.from('outreach_settings').select('sending_enabled').limit(1).maybeSingle();
  if (error || settings?.sending_enabled !== true) return [];
  const { data: log, error: logError } = await admin.from('outreach_send_log').select('outcome, detail, created_at').eq('consent_basis', 'seed_test').order('created_at', { ascending: false }).limit(1000);
  if (logError || !log) return [];

  const done: { domain: string; sent: number; reason?: string }[] = [];
  for (const sender of listed.config.senders) {
    const mine = (log as { outcome: string | null; detail: string | null; created_at: string }[]).filter((r) => senderOf(r.detail) === sender.address);
    const newest = (rows: typeof mine) => Math.max(0, ...rows.map((r) => Date.parse(r.created_at)));
    const passed = newest(mine.filter((r) => r.outcome === 'sent'));
    const due = sender.enabled ? now.getTime() - passed > SEED_RENEW_DAYS * DAY_MS : sender.seedTest && !passed;
    if (!due || now.getTime() - newest(mine) < SEED_RETRY_MS) continue;
    const seed = await runSeedTest(admin, { dryRun: false, from: sender.address });
    // An inbox that opted out is skipped without a log row. When that is all of them, say so, or it reads as a plain 0.
    const reason = seed.reason ?? (seed.results.every((r) => r.outcome === 'opted out') ? 'every test inbox is on the do-not-email list' : undefined);
    done.push({ domain: sender.domain, sent: seed.results.filter((r) => r.outcome === 'sent').length, ...(reason ? { reason } : {}) });
  }
  return done;
}

/** A successful seed to our own inboxes in the last 30 days, or null if the log can't be read. */
async function seedProven(admin: Db, now: Date): Promise<boolean | null> {
  const { data, error } = await admin.from('outreach_send_log').select('id').eq('consent_basis', 'seed_test').eq('outcome', 'sent').gte('created_at', new Date(now.getTime() - 30 * DAY_MS).toISOString()).limit(1);
  if (error || !data) return null;
  return data.length > 0;
}

/**
 * A dry run unless dryRun is exactly false. A real run also needs sending_enabled in outreach_settings (the kill
 * switch) and OUTREACH_ENABLED. A dry run reads the same queue and opt-out lists but never writes and never calls Brevo.
 */
export async function runOutreachBatch(admin: Db, options: { dryRun?: boolean } = {}): Promise<OutreachSummary> {
  const dryRun = options.dryRun !== false;
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const summary: OutreachSummary = { dryRun, seedReady: false, sendingEnabled: false, brevoConfigured: !!apiKey, addressConfigured: !!(process.env.BUSINESS_MAILING_ADDRESS || '').trim(), processed: 0, sent: 0, wouldSend: 0, suppressed: 0, uncertain: 0, noConsent: 0, byStep: { 1: 0, 2: 0, 3: 0 }, domainSkipped: 0, senderWaiting: 0, stuckProcessing: 0, reaped: 0 };
  const stop = (reason: string) => ({ ...summary, reason });
  const listed = senderConfig();
  if ('error' in listed) return stop(`lib/sending-domains.json is not valid: ${listed.error}`);

  const { data: settings, error: settingsError } = await admin.from('outreach_settings').select('sending_enabled, daily_cap').limit(1).maybeSingle();
  if (settingsError || !settings) return stop('outreach_settings could not be read');
  summary.sendingEnabled = settings.sending_enabled === true;
  if (!dryRun && !summary.sendingEnabled) return stop('sending is switched off in outreach_settings');
  if (!dryRun && !outreachEnabled()) return stop('OUTREACH_ENABLED is not set to true');
  if (!dryRun && !apiKey) return stop('BREVO_API_KEY is not set');
  if (!dryRun && !summary.addressConfigured) return stop('BUSINESS_MAILING_ADDRESS is not set');

  const templates = new Map<string, OutreachTemplate>();
  try {
    for (const name of ALL_TEMPLATES) templates.set(name, loadTemplate(name));
  } catch (err) {
    console.error('Outreach template could not be loaded', err);
    return stop('an email template could not be loaded');
  }

  const now = new Date();
  const seeded = await seedProven(admin, now);
  if (seeded === null) return stop('the send log could not be read');
  summary.seedReady = seeded;
  if (!dryRun && !seeded) return stop('no successful seed test in the last 30 days: run the seed test to our own inboxes first');
  // A crashed run can strand a lead in 'processing'. A real run heals those first, from send-log proof, and
  // sends nothing if it can't. A dry run only reports how many are stuck; it never writes.
  const stuck = await stuckClaims(admin, now);
  if (stuck === null) return stop('stranded claims could not be read');
  summary.stuckProcessing = stuck.length;
  if (!dryRun && stuck.length) {
    const reaped = await reapStuckClaims(admin, now);
    if (reaped === null) return stop('stranded claims could not be healed; nothing was sent');
    summary.reaped = reaped;
  }
  const [times, sentToday] = await Promise.all([sendTimes(admin), countToday(admin, now)]);
  if (!times || sentToday === null) return stop('past sends could not be counted');
  const ramp = warmup(times, now);
  const loaded = await loadSenders(admin, now, { verify: !dryRun });
  const dailyCap = Math.min(globalCap(ramp.cap, Number(settings.daily_cap)), 'problem' in loaded ? Infinity : loaded.totalCapAt(now));
  Object.assign(summary, { week: ramp.week, dailyCap, sentToday });
  const provinces = openProvinces(now);
  if (!provinces.length) return stop('outside sending hours');
  const limit = Math.min(BATCH_LIMIT, perRun(dailyCap), dailyCap - sentToday);
  if (!(limit > 0)) return stop('daily cap reached');

  let refusals = new Map<string, SuppressReason>();
  if (!dryRun) {
    try {
      const pulled = await pullFromBrevo(admin, apiKey);
      if (!pulled.ok) return stop('bounces could not be recorded');
      refusals = pulled.refused;
    } catch (err) {
      console.error('Brevo bounces could not be read', err);
      return stop(`Brevo's bounce list could not be read (${err instanceof Error ? err.message : 'network error'})`);
    }
  }

  const problem = await reputationProblem(admin, now);
  if (problem === undefined) return stop('the opt-out list, or recent bounces, could not be read');
  if (problem) return stop(`stopped for review: ${problem}`);

  // Which addresses may send right now, and how much each has left
  if ('problem' in loaded) return stop(loaded.reason);
  summary.senders = loaded.senders.map(senderView);
  const plan = new SenderPlan(loaded.senders);
  if (!plan.open) return stop(`no sender may send now: ${loaded.senders.map((s) => `${s.domain} ${s.state === 'active' ? 'reached its own cap' : `${s.state} (${s.reason})`}`).join('; ')}`);

  // A pool wider than the run limit, ranked by leadScore, so the cap goes to the strongest consent,
  // core trades and named contacts first instead of whoever was imported first. It was limit * 4 (12 rows in
  // week 1), which ranked only the oldest rows and let a few domain-capped leads crowd out a run.
  const poolSize = POOL_SIZE;
  const leadColumns = 'id, email, company_name, contact_name, personalized_line, trade, province, status, sent_at, consent_basis, consent_source, consent_found_on, relevance_note';
  const consentQuery = (status: string) =>
    admin
      .from('outreach_leads')
      .select(leadColumns)
      .eq('status', status)
      .in('consent_basis', CONSENT_BASES)
      .eq('refusal_checked', true)
      // Left out here as well as below, so leads without proof can't fill the batch and block the ones behind them
      .gt('consent_found_on', '2000-01-01')
      .gt('relevance_note', '')
      .or(`consent_basis.neq.existing_business_relationship,consent_found_on.gte.${dateOnly(now.getTime() - RELATIONSHIP_DAYS * DAY_MS)}`)
      .in('province', provinces)
      .order('created_at', { ascending: true })
      // An import gives every row the same time. A fixed order keeps overlapping runs on the same leads, where claiming stops them.
      .order('id', { ascending: true })
      .limit(poolSize);
  // Also where this stops if the consent columns have not been added to the table
  const { data: pending, error: leadsError } = await consentQuery('pending');
  if (leadsError || !pending) return stop('the lead queue, or its proof of consent, could not be read');

  type LeadRow = (typeof pending)[number] & { trade?: string | null; province?: string | null; status?: string; sent_at?: string | null };
  const candidates: { lead: LeadRow; step: OutreachStep; from?: string | null }[] = (pending as LeadRow[])
    .map((lead) => ({ lead, step: 1 as OutreachStep, score: leadScore(lead, now) }))
    .sort((a, b) => b.score - a.score)
    .map(({ lead, step }) => ({ lead, step }));

  // Follow-ups: due steps for leads already sent step 1, proven by the send log, never by status alone.
  // A reply, bounce or unsubscribe moves a lead out of 'sent', which ends its sequence here.
  const stepCap = maxStep();
  if (stepCap > 1) {
    // A finished sequence stays 'sent' for good, so the due window is applied in the query and the sent leads are
    // read page by page. Reading a fixed number of the oldest 'sent' rows first, then filtering, let the earliest
    // recipients hold every slot, and nobody behind them ever got a follow-up.
    const dueFrom = new Date(now.getTime() - 4 * DAY_MS).toISOString();
    const staleBefore = new Date(now.getTime() - 45 * DAY_MS).toISOString();
    const found: { lead: LeadRow; step: OutreachStep; score: number; from: string | null }[] = [];
    for (let page = 0; page < FOLLOW_UP_PAGES && found.length < poolSize; page++) {
      const { data: sentLeads, error: sentError } = await admin
        .from('outreach_leads')
        .select(leadColumns)
        .eq('status', 'sent')
        .in('consent_basis', CONSENT_BASES)
        .eq('refusal_checked', true)
        .gt('consent_found_on', '2000-01-01')
        .gt('relevance_note', '')
        .or(`consent_basis.neq.existing_business_relationship,consent_found_on.gte.${dateOnly(now.getTime() - RELATIONSHIP_DAYS * DAY_MS)}`)
        .in('province', provinces)
        .lte('sent_at', dueFrom)
        .gte('sent_at', staleBefore)
        // Oldest touch first, so a due follow-up is sent before it goes stale
        .order('sent_at', { ascending: true })
        .order('id', { ascending: true })
        .range(page * FOLLOW_UP_PAGE, (page + 1) * FOLLOW_UP_PAGE - 1);
      if (sentError || !sentLeads) return stop('the lead queue, or its proof of consent, could not be read');
      const due = (sentLeads as LeadRow[]).filter((lead) => {
        const at = Date.parse(lead.sent_at || '');
        return Number.isFinite(at) && now.getTime() - at >= 4 * DAY_MS && now.getTime() - at <= 45 * DAY_MS;
      });
      if (due.length) {
        const { data: log, error: logError } = await admin
          .from('outreach_send_log')
          .select('lead_id, template, created_at, detail')
          .in('lead_id', due.map((l) => l.id))
          .eq('outcome', 'sent')
          .limit(1000);
        if (logError || !log) return stop('the send log could not be read');
        const byLead = new Map<string, { step: OutreachStep; at: Date }[]>();
        for (const row of log as { lead_id: string; template: string; created_at: string }[]) {
          const list = byLead.get(row.lead_id) ?? [];
          list.push({ step: stepOfTemplate(row.template), at: new Date(row.created_at) });
          byLead.set(row.lead_id, list);
        }
        for (const lead of due) {
          const step = nextStep(byLead.get(lead.id) ?? [], now, stepCap);
          if (step === null || step === 1) continue;
          // Only from the address that sent the first email. If that one isn't sending, the follow-up waits.
          const from = firstSender((log as { lead_id: string; template: string; created_at: string; detail?: string | null }[]).filter((r) => r.lead_id === lead.id));
          if (plan.isActive(from)) found.push({ lead, step, score: leadScore(lead, now), from });
          else summary.senderWaiting++;
        }
      }
      if (sentLeads.length < FOLLOW_UP_PAGE) break;
    }
    if (found.length) {
      const followUps = found.sort((a, b) => b.score - a.score).map(({ lead, step, from }) => ({ lead, step, from }));
      // Follow-ups convert better than first touches, so they take up to half the run; new leads fill the rest.
      const merged = [...followUps.slice(0, Math.ceil(limit / 2)), ...candidates, ...followUps.slice(Math.ceil(limit / 2))];
      candidates.length = 0;
      candidates.push(...merged);
    }
  }

  // One company domain never gets more than DOMAIN_DAILY_CAP emails a day, however many addresses it has.
  const domainToday = new Map<string, number>();
  {
    const { data: todaysLog, error: logError } = await admin
      .from('outreach_send_log')
      .select('email, created_at, consent_basis')
      .in('outcome', COUNTED_OUTCOMES)
      .gte('created_at', new Date(now.getTime() - DAY_MS - 3_600_000).toISOString())
      .limit(1000);
    if (logError || !todaysLog) return stop('the send log could not be read');
    for (const row of todaysLog as { email?: string; created_at: string; consent_basis?: string }[]) {
      if (row.consent_basis === 'seed_test') continue;
      if (!Number.isFinite(Date.parse(String(row.created_at)))) return stop('the send log could not be read');
      if (!row.email || capDay(new Date(row.created_at)) !== capDay(now)) continue;
      const domain = row.email.split('@')[1]?.toLowerCase();
      if (domain) domainToday.set(domain, (domainToday.get(domain) ?? 0) + 1);
    }
  }

  // Which subject each email gets. Never stops a run: if the numbers can't be read, it is the 50/50 split.
  const subjects = dryRun ? null : await loadSubjectState(admin, now);

  let actionable = 0;
  for (const { lead, step, from: firstFrom } of candidates) {
    if (actionable >= limit || !plan.open) break;
    summary.processed++;
    const email = String(lead.email).trim().toLowerCase();
    // Saved in mixed case, so the update above missed it
    const refused = refusals.get(email);
    if (refused) {
      await admin.from('outreach_leads').update({ status: refused === 'bounce' ? 'bounced' : 'unsubscribed' }).eq('id', lead.id);
      summary.suppressed++;
      continue;
    }
    if (!consentProven(lead, now)) {
      summary.noConsent++;
      continue;
    }
    const optedOut = await isOptedOut(admin, email);
    if (optedOut === null) return stop('an opt-out list could not be read');
    if (optedOut) {
      if (!dryRun) await admin.from('outreach_leads').update({ status: 'unsubscribed' }).eq('id', lead.id);
      summary.suppressed++;
      continue;
    }
    const domain = email.split('@')[1] ?? '';
    if ((domainToday.get(domain) ?? 0) >= DOMAIN_DAILY_CAP) {
      summary.domainSkipped++;
      continue;
    }
    const from = plan.pick(email, firstFrom);
    if (!from) {
      summary.senderWaiting++;
      continue;
    }
    plan.take(from);
    domainToday.set(domain, (domainToday.get(domain) ?? 0) + 1);
    actionable++;
    if (dryRun) {
      summary.wouldSend++;
      summary.byStep[step]++;
      continue;
    }

    // Built before the claim, so a missing setting can't strand a claimed lead
    const templateName = templateFor(step, tradeOf(lead.trade));
    const { subject, body } = compose(templates.get(templateName)!, email, lead, step, { from, variant: subjects ? subjectVariant(subjects, { leadId: lead.id, email, step, template: templateName }) : undefined });

    // Switching sending off stops a batch that is already running
    const { data: still, error: stillError } = await admin.from('outreach_settings').select('sending_enabled').limit(1).maybeSingle();
    if (stillError || still?.sending_enabled !== true) return stop('sending was switched off during the batch');

    // n8n and the daily cron can overlap, so count again right before each send
    const sentNow = await countToday(admin, now);
    if (sentNow === null) return stop('past sends could not be counted');
    if (sentNow >= dailyCap) return stop('daily cap reached');

    // Claim the row only while it is still as this run read it, so overlapping runs can't email the same person twice.
    // A lead stays 'sent' after a follow-up, so a follow-up also needs the time of the last send to be unchanged.
    // sent_at is set now, so a send that times out or is never recorded still counts toward the cap.
    const claim = admin.from('outreach_leads').update({ status: 'processing', sent_at: new Date().toISOString() }).eq('id', lead.id);
    const { data: claimed, error: claimError } = await (step === 1 ? claim.eq('status', 'pending') : claim.eq('status', 'sent').eq('sent_at', lead.sent_at)).select('id');
    if (claimError) return stop('a lead could not be claimed');
    if (!claimed?.length) continue;

    // Written before the email goes, so there is never a send without a record of why it was allowed
    const logId = randomUUID();
    const { error: logError } = await admin.from('outreach_send_log').insert({ id: logId, lead_id: lead.id, email, template: templateName, subject, consent_basis: lead.consent_basis, consent_source: lead.consent_source, outcome: 'attempted', created_at: new Date().toISOString(), ...(from === OUTREACH_SENDER ? {} : { detail: markSender(undefined, from) }) });
    const release = () => admin.from('outreach_leads').update({ status: step === 1 ? 'pending' : 'sent', sent_at: step === 1 ? null : lead.sent_at }).eq('id', lead.id).eq('status', 'processing');
    if (logError) {
      await release();
      return stop('the send log could not be written');
    }
    const finish = async (outcome: 'sent' | 'refused' | 'uncertain', more: { detail?: string; provider_message_id?: string | null } = {}) => {
      const detail = markSender(more.detail, from);
      const { error } = await admin.from('outreach_send_log').update({ outcome, finished_at: new Date().toISOString(), ...more, ...(detail ? { detail } : {}) }).eq('id', logId);
      if (error) console.error('Outreach send log not updated; the entry stays as attempted', error);
    };

    // Overlapping runs (the schedule, Run now, the daily cron) each counted before claiming, so two of them can both
    // see room for one more. Every send is logged as attempted before Brevo is called, so counting again now sees
    // every overlapping run that got this far. A run that finds the day, or this domain, over its cap holds back:
    // two runs can both hold back, but they can never both send past it.
    const over = await overCap(admin, now, domain, dailyCap, { address: from, cap: loaded.senders.find((s) => s.address === from)!.cap });
    if (over) {
      await release();
      await finish('refused', { detail: over === 'unreadable' ? 'held back: past sends could not be counted' : `held back: an overlapping run reached the ${over} first` });
      if (over === 'unreadable') return stop('past sends could not be counted');
      if (over === 'daily cap') return stop('daily cap reached');
      if (over === 'sender cap') summary.senderWaiting++;
      else summary.domainSkipped++;
      continue;
    }

    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
      });
      if (res.status >= 400 && res.status < 500) {
        // Refused, so nothing went out and it doesn't count toward the cap. The next lead would likely fail the same way.
        // The key, credits or rate limit: the lead is fine and goes back in the queue. Anything else may be about this
        // lead, so it is set aside for a look instead of blocking the queue.
        const status = [401, 402, 403, 429].includes(res.status) ? (step === 1 ? 'pending' : 'sent') : 'uncertain';
        const detail = `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`;
        await admin.from('outreach_leads').update({ status, sent_at: status === 'sent' ? lead.sent_at : null, last_error: detail }).eq('id', lead.id).eq('status', 'processing');
        await finish('refused', { detail });
        return stop(`Brevo refused the email (HTTP ${res.status})`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const payload = await res.json();
      const { error } = await admin
        .from('outreach_leads')
        .update({ status: 'sent', brevo_message_id: payload.messageId ?? null, sent_at: new Date().toISOString(), last_error: null })
        .eq('id', lead.id)
        .eq('status', 'processing');
      if (error) console.error('Outreach email sent but not recorded; the lead stays claimed', error);
      await finish('sent', { provider_message_id: payload.messageId ?? null });
      summary.sent++;
      summary.byStep[step]++;
    } catch (err) {
      // It may have gone out, so it is never retried automatically
      await admin.from('outreach_leads').update({ status: 'uncertain', last_error: err instanceof Error ? err.message : 'Network error' }).eq('id', lead.id).eq('status', 'processing');
      await finish('uncertain', { detail: err instanceof Error ? err.message : 'Network error' });
      summary.uncertain++;
    }
  }
  return summary;
}

export interface OutreachScoreboard {
  seedReady: boolean;
  sendingEnabled: boolean;
  week: number;
  dailyCap: number;
  sentToday: number;
  queue: { pending: number; sent: number; bounced: number; unsubscribed: number; uncertain: number; replied: number; processing: number; other: number };
  /** Claims stranded in 'processing' past their expiry; the next real run heals them before sending. */
  stuckProcessing: number;
  pendingByTrade: Record<string, number>;
  pendingByProvince: Record<string, number>;
  pendingByConsent: Record<string, number>;
  /** Follow-ups whose gap has passed and whose sequence is unfinished. */
  followUpsDue: number;
  sends7d: number;
  sends30d: number;
  sendsByStep30d: Record<OutreachStep, number>;
  bounces7d: number;
  complaints7d: number;
  unsubscribes30d: number;
}

/** Counts only, never addresses: what n8n and Kyle watch to decide whether to scale, hold or stop. */
export async function outreachScoreboard(admin: Db): Promise<OutreachScoreboard | { reason: string }> {
  const now = new Date();
  const [settings, leads, log, suppressions] = await Promise.all([
    admin.from('outreach_settings').select('sending_enabled, daily_cap').limit(1).maybeSingle(),
    admin.from('outreach_leads').select('id, status, trade, province, consent_basis, sent_at').limit(5000),
    admin.from('outreach_send_log').select('lead_id, template, outcome, consent_basis, created_at').gte('created_at', new Date(now.getTime() - 30 * DAY_MS).toISOString()).limit(5000),
    admin.from('outreach_suppressions').select('reason, created_at').gte('created_at', new Date(now.getTime() - 30 * DAY_MS).toISOString()).limit(5000),
  ]);
  if (settings.error || !settings.data || leads.error || !leads.data || log.error || !log.data || suppressions.error || !suppressions.data) {
    return { reason: 'outreach tables could not be read' };
  }
  const times = await sendTimes(admin);
  const sentToday = await countToday(admin, now);
  const seeded = await seedProven(admin, now);
  const stuck = await stuckClaims(admin, now);
  if (!times || sentToday === null || seeded === null || stuck === null) return { reason: 'past sends could not be counted' };
  const loaded = await loadSenders(admin, now);
  if ('problem' in loaded && loaded.problem === 'read') return { reason: loaded.reason };
  const ramp = warmup(times, now);
  const board: OutreachScoreboard = {
    stuckProcessing: stuck.length,
    seedReady: seeded,
    sendingEnabled: settings.data.sending_enabled === true,
    week: ramp.week,
    dailyCap: Math.min(globalCap(ramp.cap, Number(settings.data.daily_cap)), 'problem' in loaded ? 0 : loaded.totalCapAt(now)),
    sentToday,
    queue: { pending: 0, sent: 0, bounced: 0, unsubscribed: 0, uncertain: 0, replied: 0, processing: 0, other: 0 },
    pendingByTrade: {},
    pendingByProvince: {},
    pendingByConsent: {},
    followUpsDue: 0,
    sends7d: 0,
    sends30d: 0,
    sendsByStep30d: { 1: 0, 2: 0, 3: 0 },
    bounces7d: 0,
    complaints7d: 0,
    unsubscribes30d: 0,
  };
  const bump = (record: Record<string, number>, key: string) => (record[key] = (record[key] ?? 0) + 1);
  const sentLeadIds = new Set<string>();
  for (const lead of leads.data as { id: string; status: string; trade?: string; province?: string; consent_basis?: string; sent_at?: string }[]) {
    if (lead.status in board.queue) board.queue[lead.status as keyof typeof board.queue]++;
    else board.queue.other++;
    if (lead.status === 'pending') {
      bump(board.pendingByTrade, tradeOf(lead.trade));
      bump(board.pendingByProvince, lead.province || 'unknown');
      bump(board.pendingByConsent, lead.consent_basis || 'none');
    }
    if (lead.status === 'sent') sentLeadIds.add(lead.id);
  }
  const byLead = new Map<string, { step: OutreachStep; at: Date }[]>();
  for (const row of log.data as { lead_id: string; template: string; outcome: string; consent_basis: string; created_at: string }[]) {
    if (row.outcome !== 'sent' || row.consent_basis === 'seed_test') continue;
    const age = now.getTime() - Date.parse(row.created_at);
    board.sends30d++;
    board.sendsByStep30d[stepOfTemplate(row.template)]++;
    if (age <= 7 * DAY_MS) board.sends7d++;
    const list = byLead.get(row.lead_id) ?? [];
    list.push({ step: stepOfTemplate(row.template), at: new Date(row.created_at) });
    byLead.set(row.lead_id, list);
  }
  for (const id of sentLeadIds) {
    const step = nextStep(byLead.get(id) ?? [], now, maxStep());
    if (step !== null && step > 1) board.followUpsDue++;
  }
  for (const row of suppressions.data as { reason: string; created_at: string }[]) {
    const age = now.getTime() - Date.parse(row.created_at);
    if (row.reason === 'hard_bounce' && age <= 7 * DAY_MS) board.bounces7d++;
    if (row.reason === 'complaint' && age <= 7 * DAY_MS) board.complaints7d++;
    if (row.reason === 'unsubscribe') board.unsubscribes30d++;
  }
  return board;
}

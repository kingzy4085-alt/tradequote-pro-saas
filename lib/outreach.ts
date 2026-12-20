// Cold outreach, run by n8n and the daily cron. Fails closed: if a switch, cap, opt-out list, bounce list or template
// can't be read, nothing is sent.
import { randomUUID } from 'node:crypto';
import { OUTREACH_SENDER } from './brevo-sender';
import type { Db } from '@/lib/automation';
import { env } from '@/lib/env';
import { pullFromBrevo, type SuppressReason } from '@/lib/suppressions';
import { loadTemplate, renderTemplate, type OutreachTemplate } from '@/lib/outreach-email';
import { COUNT_SENDS_FROM, capDay, openProvinces, perRun, warmup } from '@/lib/outreach-schedule';
import { unsubscribeUrl } from '@/lib/trial-emails';

const BATCH_LIMIT = 25;
const BREVO_TIMEOUT_MS = 15_000;
const PAGE = 1000;
const DAY_MS = 86_400_000;
const TEMPLATE = 'step-1-intro';
/** Why the law allows the email. The same list as outreach/import-leads.cjs. A lead without one is never picked. */
export const CONSENT_BASES = ['express_consent', 'existing_business_relationship', 'published_business_address', 'disclosed_business_address'];

/** An inquiry is good for six months and a purchase for two years. The table doesn't say which, so the shorter one applies. */
const RELATIONSHIP_DAYS = 180;
const dateOnly = (t: number) => new Date(t).toISOString().slice(0, 10);

/** True if the lead says where the address came from, when, and why the email is about their work, and that still counts. */
function consentProven(lead: { consent_basis?: string | null; consent_source?: string | null; consent_found_on?: string | null; relevance_note?: string | null }, now: Date): boolean {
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

/** When every send since the warm-up began went out, or null if that can't be read. */
async function sendTimes(admin: Db): Promise<string[] | null> {
  const times: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from('outreach_leads').select('sent_at').gt('sent_at', COUNT_SENDS_FROM).order('sent_at', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error || !data) return null;
    times.push(...data.map((r: { sent_at: string }) => String(r.sent_at)));
    if (data.length < PAGE) return times;
  }
}

/** Emails sent on today's cap day, or null if they can't be counted. */
async function countToday(admin: Db, now: Date): Promise<number | null> {
  // A day is at most 25 hours long
  const { data, error } = await admin.from('outreach_leads').select('sent_at').gt('sent_at', new Date(now.getTime() - DAY_MS - 3_600_000).toISOString());
  if (error || !data) return null;
  return data.filter((r: { sent_at: string }) => capDay(new Date(String(r.sent_at))) === capDay(now)).length;
}

/**
 * Why the last 7 days say to stop, null if they look fine, undefined if they can't be read. One spam complaint is enough:
 * at this volume it is already past the 0.3% where mail providers start blocking. So are two bounces over 3% of sends.
 */
async function trouble(admin: Db, now: Date): Promise<string | null | undefined> {
  const since = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const [sends, complaints] = await Promise.all([
    admin.from('outreach_leads').select('status').gt('sent_at', since),
    admin.from('outreach_suppressions').select('id').eq('reason', 'complaint').gt('created_at', since).limit(1),
  ]);
  if (sends.error || !sends.data || complaints.error || !complaints.data) return undefined;
  if (complaints.data.length) return 'someone reported spam in the last 7 days';
  const bounced = sends.data.filter((r: { status: string }) => r.status === 'bounced').length;
  return bounced >= 2 && bounced / sends.data.length > 0.03 ? `${bounced} of ${sends.data.length} emails bounced in the last 7 days` : null;
}

/** Only the word true turns sending on. Missing, blank or anything else leaves it off. */
export const outreachEnabled = () => (process.env.OUTREACH_ENABLED || '').trim().toLowerCase() === 'true';

type Recipient = { company_name?: string | null; contact_name?: string | null; personalized_line?: string | null };

/** The email as Brevo takes it. The seed test and the real batch both use this, so the seed shows what a lead would get. */
function compose(template: OutreachTemplate, email: string, to: Recipient) {
  const siteUrl = (process.env.OUTREACH_SITE_URL || 'https://scopeiron.ca').replace(/\/$/, '');
  const replyTo = env.emailReplyTo() || 'support@scopeiron.ca';
  const link = unsubscribeUrl(siteUrl, email, env.unsubscribeSecret());
  const message = renderTemplate(template, {
    GREETING: to.personalized_line?.trim() || `Hi ${to.contact_name?.trim() || 'there'},`,
    COMPANY_NAME: to.company_name?.trim() || 'your crew',
    BUSINESS_ADDRESS: env.businessAddress(),
    UNSUBSCRIBE_URL: link,
  });
  const body = JSON.stringify({
    sender: { name: 'Kyle Ingalls · Scope Iron Pro', email: OUTREACH_SENDER },
    replyTo: { email: replyTo, name: 'Scope Iron Pro' },
    to: [{ email, name: to.contact_name || to.company_name || undefined }],
    headers: {
      'List-Unsubscribe': `<mailto:${replyTo}?subject=unsubscribe>, <${link}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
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
 * and a written send log. It doesn't need sending_enabled, and takes no address from the caller.
 */
export async function runSeedTest(admin: Db, options: { dryRun?: boolean } = {}): Promise<SeedSummary> {
  const dryRun = options.dryRun !== false;
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  let templateReady = false;
  try {
    const t = loadTemplate(TEMPLATE);
    templateReady = [t.html, t.text].every((part) => part.includes('{{BUSINESS_ADDRESS}}') && part.includes('{{UNSUBSCRIBE_URL}}'));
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
    ...(templateReady ? [] : ['the step-1 template is missing its business-address or unsubscribe placeholder']),
    ...(unsubscribeConfigured ? [] : ['UNSUBSCRIBE_SECRET / CRON_SECRET is not set, so unsubscribe links cannot be signed']),
  ];
  const stop = (reason: string) => ({ ...summary, reason });
  if (!dryRun && !outreachEnabled()) return stop('OUTREACH_ENABLED is not set to true');
  if (!dryRun && !apiKey) return stop('BREVO_API_KEY is not set');
  if (!(process.env.BUSINESS_MAILING_ADDRESS || '').trim()) return stop('BUSINESS_MAILING_ADDRESS is not set');
  if (!templateReady) return stop('the email template could not be loaded, or is missing its business-address or unsubscribe placeholder');
  if (!unsubscribeConfigured) return stop('UNSUBSCRIBE_SECRET / CRON_SECRET is not set, so unsubscribe links cannot be signed');

  for (const email of SEED_INBOXES) {
    const optedOut = await isOptedOut(admin, email);
    if (optedOut === null) return stop('an opt-out list could not be read');
    if (optedOut) {
      summary.results.push({ email, outcome: 'opted out' });
      continue;
    }
    const { subject, body } = compose(loadTemplate(TEMPLATE), email, { company_name: 'Scope Iron Pro (seed test)' });
    if (dryRun) {
      summary.results.push({ email, outcome: 'would send' });
      continue;
    }
    const id = randomUUID();
    const { error } = await admin.from('outreach_send_log').insert({ id, lead_id: SEED_LEAD_ID, email, template: TEMPLATE, subject, consent_basis: 'seed_test', consent_source: 'Our own inbox' });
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
    const { error: logError } = await admin.from('outreach_send_log').update({ outcome, finished_at: new Date().toISOString(), detail: detail ?? null, provider_message_id: messageId }).eq('id', id);
    if (logError) console.error('Seed test log not updated; the entry stays as attempted', logError);
    summary.results.push({ email, outcome: outcome === 'sent' ? 'sent' : 'failed', detail });
  }
  return summary;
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
  const summary: OutreachSummary = { dryRun, seedReady: false, sendingEnabled: false, brevoConfigured: !!apiKey, addressConfigured: !!(process.env.BUSINESS_MAILING_ADDRESS || '').trim(), processed: 0, sent: 0, wouldSend: 0, suppressed: 0, uncertain: 0, noConsent: 0 };
  const stop = (reason: string) => ({ ...summary, reason });

  const { data: settings, error: settingsError } = await admin.from('outreach_settings').select('sending_enabled, daily_cap').limit(1).maybeSingle();
  if (settingsError || !settings) return stop('outreach_settings could not be read');
  summary.sendingEnabled = settings.sending_enabled === true;
  if (!dryRun && !summary.sendingEnabled) return stop('sending is switched off in outreach_settings');
  if (!dryRun && !outreachEnabled()) return stop('OUTREACH_ENABLED is not set to true');
  if (!dryRun && !apiKey) return stop('BREVO_API_KEY is not set');
  if (!dryRun && !summary.addressConfigured) return stop('BUSINESS_MAILING_ADDRESS is not set');

  let template: OutreachTemplate;
  try {
    template = loadTemplate(TEMPLATE);
  } catch (err) {
    console.error('Outreach template could not be loaded', err);
    return stop('the email template could not be loaded');
  }

  const now = new Date();
  const seeded = await seedProven(admin, now);
  if (seeded === null) return stop('the send log could not be read');
  summary.seedReady = seeded;
  if (!dryRun && !seeded) return stop('no successful seed test in the last 30 days: run the seed test to our own inboxes first');
  const [times, sentToday] = await Promise.all([sendTimes(admin), countToday(admin, now)]);
  if (!times || sentToday === null) return stop('past sends could not be counted');
  const ramp = warmup(times, now);
  const dailyCap = Math.min(ramp.cap, Number(settings.daily_cap));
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

  const problem = await trouble(admin, now);
  if (problem === undefined) return stop('the opt-out list, or recent bounces, could not be read');
  if (problem) return stop(`stopped for review: ${problem}`);

  const { data: leads, error: leadsError } = await admin
    .from('outreach_leads')
    .select('id, email, company_name, contact_name, personalized_line, consent_basis, consent_source, consent_found_on, relevance_note')
    .eq('status', 'pending')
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
    .limit(limit);
  // Also where this stops if the consent columns have not been added to the table
  if (leadsError || !leads) return stop('the lead queue, or its proof of consent, could not be read');

  for (const lead of leads) {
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
    if (dryRun) {
      summary.wouldSend++;
      continue;
    }

    // Built before the claim, so a missing setting can't strand a claimed lead
    const { subject, body } = compose(template, email, lead);

    // Switching sending off stops a batch that is already running
    const { data: still, error: stillError } = await admin.from('outreach_settings').select('sending_enabled').limit(1).maybeSingle();
    if (stillError || still?.sending_enabled !== true) return stop('sending was switched off during the batch');

    // n8n and the daily cron can overlap, so count again right before each send
    const sentNow = await countToday(admin, now);
    if (sentNow === null) return stop('past sends could not be counted');
    if (sentNow >= dailyCap) return stop('daily cap reached');

    // Claim the row only while it is still pending, so overlapping runs can't email the same person twice.
    // sent_at is set now, so a send that times out or is never recorded still counts toward the cap.
    const { data: claimed, error: claimError } = await admin.from('outreach_leads').update({ status: 'processing', sent_at: new Date().toISOString() }).eq('id', lead.id).eq('status', 'pending').select('id');
    if (claimError) return stop('a lead could not be claimed');
    if (!claimed?.length) continue;

    // Written before the email goes, so there is never a send without a record of why it was allowed
    const logId = randomUUID();
    const { error: logError } = await admin.from('outreach_send_log').insert({ id: logId, lead_id: lead.id, email, template: TEMPLATE, subject, consent_basis: lead.consent_basis, consent_source: lead.consent_source });
    if (logError) {
      await admin.from('outreach_leads').update({ status: 'pending', sent_at: null }).eq('id', lead.id);
      return stop('the send log could not be written');
    }
    const finish = async (outcome: 'sent' | 'refused' | 'uncertain', more: { detail?: string; provider_message_id?: string | null } = {}) => {
      const { error } = await admin.from('outreach_send_log').update({ outcome, finished_at: new Date().toISOString(), ...more }).eq('id', logId);
      if (error) console.error('Outreach send log not updated; the entry stays as attempted', error);
    };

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
        const status = [401, 402, 403, 429].includes(res.status) ? 'pending' : 'uncertain';
        const detail = `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`;
        await admin.from('outreach_leads').update({ status, sent_at: null, last_error: detail }).eq('id', lead.id);
        await finish('refused', { detail });
        return stop(`Brevo refused the email (HTTP ${res.status})`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const payload = await res.json();
      const { error } = await admin
        .from('outreach_leads')
        .update({ status: 'sent', brevo_message_id: payload.messageId ?? null, sent_at: new Date().toISOString(), last_error: null })
        .eq('id', lead.id);
      if (error) console.error('Outreach email sent but not recorded; the lead stays claimed', error);
      await finish('sent', { provider_message_id: payload.messageId ?? null });
      summary.sent++;
    } catch (err) {
      // It may have gone out, so it is never retried automatically
      await admin.from('outreach_leads').update({ status: 'uncertain', last_error: err instanceof Error ? err.message : 'Network error' }).eq('id', lead.id);
      await finish('uncertain', { detail: err instanceof Error ? err.message : 'Network error' });
      summary.uncertain++;
    }
  }
  return summary;
}

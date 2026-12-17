// Cold outreach, run by n8n and the daily cron. Fails closed: if a switch, cap, opt-out list, bounce list or template
// can't be read, nothing is sent.
import { OUTREACH_SENDER } from './brevo-sender';
import type { Db } from '@/lib/automation';
import { env } from '@/lib/env';
import { loadTemplate, renderTemplate, type OutreachTemplate } from '@/lib/outreach-email';
import { COUNT_SENDS_FROM, capDay, openProvinces, perRun, warmup } from '@/lib/outreach-schedule';
import { unsubscribeUrl } from '@/lib/trial-emails';

const BATCH_LIMIT = 25;
const BREVO_TIMEOUT_MS = 15_000;
const PAGE = 1000;
const DAY_MS = 86_400_000;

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
}

/** Matches whatever the case, with LIKE's wildcards (an address may hold `_`) taken literally. */
const anyCase = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** True or false when the lists give a clear answer, null when one can't be read. */
async function isOptedOut(admin: Db, email: string): Promise<boolean | null> {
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

/** Addresses Brevo reports as hard bounced or marked as spam in the last 90 days. Throws if it can't say. */
async function brevoRefusals(apiKey: string): Promise<{ bounced: Set<string>; complained: Set<string> }> {
  const read = async (event: string) => {
    const emails = new Set<string>();
    for (let offset = 0; ; offset += PAGE) {
      const res = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?event=${event}&days=90&limit=${PAGE}&offset=${offset}`, {
        headers: { 'api-key': apiKey, accept: 'application/json' },
        signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Brevo leaves `events` out when there are none
      const { events = [] } = (await res.json()) as { events?: { email: string }[] };
      for (const e of events) emails.add(e.email.trim().toLowerCase());
      if (events.length < PAGE) return emails;
    }
  };
  const [bounced, complained] = await Promise.all([read('hardBounces'), read('spam')]);
  return { bounced, complained };
}

/** Records bounces and complaints on the leads themselves, so they are never queued again. */
async function markRefused(admin: Db, emails: Set<string>, status: 'bounced' | 'unsubscribed'): Promise<boolean> {
  const list = [...emails];
  for (let i = 0; i < list.length; i += 100) {
    const { error } = await admin.from('outreach_leads').update({ status }).in('email', list.slice(i, i + 100)).in('status', ['pending', 'sent', 'uncertain']);
    if (error) return false;
  }
  return true;
}

/** A dry run reads the same queue and opt-out lists but never writes and never calls Brevo. */
export async function runOutreachBatch(admin: Db, { dryRun = false } = {}): Promise<OutreachSummary> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const summary: OutreachSummary = { dryRun, sendingEnabled: false, brevoConfigured: !!apiKey, addressConfigured: !!(process.env.BUSINESS_MAILING_ADDRESS || '').trim(), processed: 0, sent: 0, wouldSend: 0, suppressed: 0, uncertain: 0 };
  const stop = (reason: string) => ({ ...summary, reason });

  const { data: settings, error: settingsError } = await admin.from('outreach_settings').select('sending_enabled, daily_cap').limit(1).maybeSingle();
  if (settingsError || !settings) return stop('outreach_settings could not be read');
  summary.sendingEnabled = settings.sending_enabled === true;
  if (!dryRun && !summary.sendingEnabled) return stop('sending is switched off in outreach_settings');
  const flag = (process.env.OUTREACH_ENABLED || '').trim().toLowerCase();
  if (!dryRun && ['0', 'false', 'no', 'off'].includes(flag)) return stop('OUTREACH_ENABLED switches sending off');
  if (!dryRun && !apiKey) return stop('BREVO_API_KEY is not set');
  if (!dryRun && !summary.addressConfigured) return stop('BUSINESS_MAILING_ADDRESS is not set');

  let template: OutreachTemplate;
  try {
    template = loadTemplate('step-1-intro');
  } catch (err) {
    console.error('Outreach template could not be loaded', err);
    return stop('the email template could not be loaded');
  }

  const now = new Date();
  const [times, sentToday] = await Promise.all([sendTimes(admin), countToday(admin, now)]);
  if (!times || sentToday === null) return stop('past sends could not be counted');
  const ramp = warmup(times, now);
  const dailyCap = Math.min(ramp.cap, Number(settings.daily_cap));
  Object.assign(summary, { week: ramp.week, dailyCap, sentToday });
  const provinces = openProvinces(now);
  if (!provinces.length) return stop('outside sending hours');
  const limit = Math.min(BATCH_LIMIT, perRun(dailyCap), dailyCap - sentToday);
  if (!(limit > 0)) return stop('daily cap reached');

  let refusals = { bounced: new Set<string>(), complained: new Set<string>() };
  if (!dryRun) {
    try {
      refusals = await brevoRefusals(apiKey);
    } catch (err) {
      console.error('Brevo bounces could not be read', err);
      return stop(`Brevo's bounce list could not be read (${err instanceof Error ? err.message : 'network error'})`);
    }
    if (!(await markRefused(admin, refusals.bounced, 'bounced')) || !(await markRefused(admin, refusals.complained, 'unsubscribed'))) return stop('bounces could not be recorded');
  }

  const { data: leads, error: leadsError } = await admin
    .from('outreach_leads')
    .select('id, email, company_name, contact_name, personalized_line')
    .eq('status', 'pending')
    .in('province', provinces)
    .order('created_at', { ascending: true })
    // An import gives every row the same time. A fixed order keeps overlapping runs on the same leads, where claiming stops them.
    .order('id', { ascending: true })
    .limit(limit);
  if (leadsError || !leads) return stop('the lead queue could not be read');

  const siteUrl = (process.env.OUTREACH_SITE_URL || 'https://scopeiron.ca').replace(/\/$/, '');
  const replyTo = env.emailReplyTo() || 'hello@scopeiron.ca';

  for (const lead of leads) {
    summary.processed++;
    const email = String(lead.email).trim().toLowerCase();
    // Saved in mixed case, so the update above missed it
    if (refusals.bounced.has(email) || refusals.complained.has(email)) {
      await admin.from('outreach_leads').update({ status: refusals.bounced.has(email) ? 'bounced' : 'unsubscribed' }).eq('id', lead.id);
      summary.suppressed++;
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
    const link = unsubscribeUrl(siteUrl, email, env.unsubscribeSecret());
    const message = renderTemplate(template, {
      GREETING: lead.personalized_line?.trim() || `Hi ${lead.contact_name?.trim() || 'there'},`,
      COMPANY_NAME: lead.company_name?.trim() || 'your crew',
      BUSINESS_ADDRESS: env.businessAddress(),
      UNSUBSCRIBE_URL: link,
    });
    const body = JSON.stringify({
      sender: { name: 'Kyle Ingalls · Scope Iron Pro', email: OUTREACH_SENDER },
      replyTo: { email: replyTo, name: 'Scope Iron Pro' },
      to: [{ email, name: lead.contact_name || lead.company_name || undefined }],
      headers: {
        'List-Unsubscribe': `<mailto:${replyTo}?subject=unsubscribe>, <${link}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      subject: message.subject,
      htmlContent: message.html,
      textContent: message.text,
    });

    // n8n and the daily cron can overlap, so count again right before each send
    const sentNow = await countToday(admin, now);
    if (sentNow === null) return stop('past sends could not be counted');
    if (sentNow >= dailyCap) return stop('daily cap reached');

    // Claim the row only while it is still pending, so overlapping runs can't email the same person twice.
    // sent_at is set now, so a send that times out or is never recorded still counts toward the cap.
    const { data: claimed, error: claimError } = await admin.from('outreach_leads').update({ status: 'processing', sent_at: new Date().toISOString() }).eq('id', lead.id).eq('status', 'pending').select('id');
    if (claimError) return stop('a lead could not be claimed');
    if (!claimed?.length) continue;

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
        return stop(`Brevo refused the email (HTTP ${res.status})`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const payload = await res.json();
      const { error } = await admin
        .from('outreach_leads')
        .update({ status: 'sent', brevo_message_id: payload.messageId ?? null, sent_at: new Date().toISOString(), last_error: null })
        .eq('id', lead.id);
      if (error) console.error('Outreach email sent but not recorded; the lead stays claimed', error);
      summary.sent++;
    } catch (err) {
      // It may have gone out, so it is never retried automatically
      await admin.from('outreach_leads').update({ status: 'uncertain', last_error: err instanceof Error ? err.message : 'Network error' }).eq('id', lead.id);
      summary.uncertain++;
    }
  }
  return summary;
}

// The cold outreach part of the daily cron. Fails closed: if a switch, cap or opt-out list can't be read, nothing is sent.
import type { Db } from '@/lib/automation';
import { env } from '@/lib/env';
import { unsubscribeUrl } from '@/lib/trial-emails';

const BATCH_LIMIT = 25;
const BREVO_TIMEOUT_MS = 15_000;

export interface OutreachSummary {
  dryRun: boolean;
  /** Why nothing was attempted, or why the batch stopped early. */
  reason?: string;
  sendingEnabled: boolean;
  brevoConfigured: boolean;
  processed: number;
  sent: number;
  wouldSend: number;
  suppressed: number;
  uncertain: number;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** True or false when the lists give a clear answer, null when one can't be read. */
async function isOptedOut(admin: Db, email: string): Promise<boolean | null> {
  const domain = email.split('@')[1] ?? '';
  const [unsubscribed, byEmail, byDomain] = await Promise.all([
    admin.from('email_unsubscribes').select('email').eq('email', email).eq('scope', 'marketing').limit(1),
    admin.from('outreach_suppressions').select('id').eq('email', email).limit(1),
    admin.from('outreach_suppressions').select('id').eq('domain', domain).limit(1),
  ]);
  if ([unsubscribed, byEmail, byDomain].some((r) => r.error || !r.data)) return null;
  return [unsubscribed, byEmail, byDomain].some((r) => r.data!.length > 0);
}

/** A dry run reads the same queue and opt-out lists but never writes and never calls Brevo. */
export async function runOutreachBatch(admin: Db, { dryRun = false } = {}): Promise<OutreachSummary> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const summary: OutreachSummary = { dryRun, sendingEnabled: false, brevoConfigured: !!apiKey, processed: 0, sent: 0, wouldSend: 0, suppressed: 0, uncertain: 0 };
  const stop = (reason: string) => ({ ...summary, reason });

  const { data: settings, error: settingsError } = await admin.from('outreach_settings').select('sending_enabled, daily_cap').limit(1).maybeSingle();
  if (settingsError || !settings) return stop('outreach_settings could not be read');
  summary.sendingEnabled = settings.sending_enabled === true;
  if (!dryRun && !summary.sendingEnabled) return stop('sending is switched off in outreach_settings');
  const flag = (process.env.OUTREACH_ENABLED || '').trim().toLowerCase();
  if (!dryRun && ['0', 'false', 'no', 'off'].includes(flag)) return stop('OUTREACH_ENABLED switches sending off');
  if (!dryRun && !apiKey) return stop('BREVO_API_KEY is not set');

  const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const { data: sentToday, error: sentError } = await admin.from('outreach_leads').select('id').gt('sent_at', dayStart);
  if (sentError || !sentToday) return stop("today's sends could not be counted");
  const limit = Math.min(BATCH_LIMIT, Number(settings.daily_cap) - sentToday.length);
  if (!(limit > 0)) return stop('daily cap reached');

  const { data: leads, error: leadsError } = await admin
    .from('outreach_leads')
    .select('id, email, company_name, contact_name, personalized_line')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(limit);
  if (leadsError || !leads) return stop('the lead queue could not be read');

  const siteUrl = (process.env.OUTREACH_SITE_URL || 'https://scopeiron.ca').replace(/\/$/, '');
  const replyTo = env.emailReplyTo() || 'hello@scopeiron.ca';

  for (const lead of leads) {
    summary.processed++;
    const email = String(lead.email).trim().toLowerCase();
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
    const opener = lead.personalized_line ? escapeHtml(lead.personalized_line) : `Hi ${escapeHtml(lead.contact_name || 'there')},`;
    const body = JSON.stringify({
      sender: { name: 'Kyle Ingalls · Scope Iron Pro', email: 'outreach@scopeiron.ca' },
      replyTo: { email: replyTo, name: 'Scope Iron Pro' },
      to: [{ email, name: lead.contact_name || lead.company_name || undefined }],
      headers: {
        'List-Unsubscribe': `<mailto:${replyTo}?subject=unsubscribe>, <${link}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      subject: `Estimating & job costing built for ${lead.company_name || 'your crew'}`,
      htmlContent: `<p>${opener}</p>
        <p>I'm a 4th-year apprentice electrician in Saskatchewan and built <strong>Scope Iron Pro</strong> for Canadian trade contractors to price estimates fast, track field timecards, and catch job cost overruns before they eat margin.</p>
        <p>You can try it free at <a href="${siteUrl}">${siteUrl.replace(/^https?:\/\//, '')}</a> — happy to hear any feedback from the field.</p>
        <p style="font-size:12px;color:#666;margin-top:24px;">${escapeHtml(env.businessName())} · ${escapeHtml(env.businessAddress())} · <a href="${link}">Unsubscribe</a></p>`,
    });

    // Claim the row only while it is still pending, so overlapping runs can't email the same person twice
    const { data: claimed, error: claimError } = await admin.from('outreach_leads').update({ status: 'processing' }).eq('id', lead.id).eq('status', 'pending').select('id');
    if (claimError) return stop('a lead could not be claimed');
    if (!claimed?.length) continue;

    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
      });
      if (res.status === 401 || res.status === 403) {
        // The key was refused, so nothing went out. Every other lead would fail the same way.
        await admin.from('outreach_leads').update({ status: 'pending', last_error: `HTTP ${res.status}` }).eq('id', lead.id);
        return stop(`Brevo refused the API key (HTTP ${res.status})`);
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

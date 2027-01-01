// Sends one trial email to one company: who must not get it, what they have made, the claim and the send.
// /api/cron/trial-emails calls it all day, and signup calls it once for the day 0 email.
import { after } from 'next/server';
import type { Db, EmailSettings } from './automation';
import { SUPPORT_EMAIL } from './auth-flow';
import { claimReleasable, sendEmail, type SendResult } from './email';
import { env } from './env';
import { SAMPLE_PREFIX } from './first-win';
import { createSupabaseAdminClient } from './supabase/server';
import { dueStep, renderTrialEmail, unsubscribeUrl, type Made } from './trial-emails';

type Member = { email?: string | null; full_name?: string | null; role?: string | null };
export type TrialCompany = {
  id: string;
  name: string;
  province?: string | null;
  created_at: string;
  trial_ends_at?: string | null;
  company_users?: Member[] | Member | null;
  trial_emails?: { step: string }[] | { step: string } | null;
};
export const TRIAL_COMPANY_COLUMNS = 'id, name, province, created_at, trial_ends_at, company_users(email, full_name, role), trial_emails(step)';

const asArray = <T,>(val: T[] | T | null | undefined): T[] => (Array.isArray(val) ? val : val ? [val] : []);
const ownerOf = (c: TrialCompany) => asArray(c.company_users).find((u) => u.role === 'owner');
export const ownerEmail = (c: TrialCompany) => ownerOf(c)?.email?.trim().toLowerCase() || undefined;

/** Throws if an email setting is missing. */
export function trialMailer(): EmailSettings {
  const from = env.emailFrom().trim();
  // Kyle's name on the verified sending address. Replies go to the inbox he reads, whatever EMAIL_REPLY_TO says.
  const config = { apiKey: env.brevoApiKey(), from: `Kyle at Scope Iron <${/<([^<>]+)>$/.exec(from)?.[1] ?? from}>`, replyTo: SUPPORT_EMAIL };
  return { config, sender: { business: env.businessName(), address: env.businessAddress() }, secret: env.unsubscribeSecret(), siteUrl: env.siteUrl() };
}

/**
 * Which of these addresses must not be emailed: unsubscribed, or on the do-not-email list for any reason, by
 * address or by domain. Null if either list can't be read, and then nothing may be sent (CASL).
 */
export async function optedOutOf(admin: Db, addresses: string[]): Promise<Set<string> | null> {
  if (!addresses.length) return new Set();
  const domainOf = (email: string) => email.split('@')[1] ?? '';
  const [unsubscribed, byEmail, byDomain] = await Promise.all([
    admin.from('email_unsubscribes').select('email, scope').in('email', addresses),
    admin.from('outreach_suppressions').select('email').in('email', addresses),
    admin.from('outreach_suppressions').select('domain').in('domain', [...new Set(addresses.map(domainOf))]),
  ]);
  const failed = [unsubscribed, byEmail, byDomain].find((r) => r.error || !r.data);
  if (failed) {
    console.error('Trial emails could not read who opted out', failed.error);
    return null;
  }
  // Someone who only turned off alert emails can still get these
  const stopped = [...(unsubscribed.data as { email: string; scope?: string }[]).filter((r) => r.scope !== 'alerts'), ...(byEmail.data as { email: string }[])];
  const emails = new Set(stopped.map((r) => String(r.email).toLowerCase()));
  const domains = new Set((byDomain.data as { domain: string }[]).map((r) => String(r.domain).toLowerCase()));
  return new Set(addresses.filter((email) => emails.has(email) || domains.has(domainOf(email))));
}

/** How many of these the company made itself, or null if that can't be read. Work made from the sample job keeps its title. */
async function ownCount(admin: Db, table: 'estimates' | 'proposals' | 'crm' | 'projects', companyId: string): Promise<number | null> {
  const rows = () => admin.from(table).select('id', { count: 'exact', head: true }).eq('company_id', companyId);
  const [all, samples] = await Promise.all([rows(), rows().ilike('title', `${SAMPLE_PREFIX}%`)]);
  if (all.error || samples.error) {
    console.error(`Trial emails could not count ${table}`, all.error ?? samples.error);
    return null;
  }
  return Math.max(0, (all.count ?? 0) - (samples.count ?? 0));
}

async function whatTheyMade(admin: Db, companyId: string): Promise<Made | null> {
  const [estimates, proposals, clients, projects] = await Promise.all([
    ownCount(admin, 'estimates', companyId),
    ownCount(admin, 'proposals', companyId),
    ownCount(admin, 'crm', companyId),
    ownCount(admin, 'projects', companyId),
  ]);
  if (estimates === null || proposals === null || clients === null || projects === null) return null;
  return { estimates, proposals, clients, projects };
}

/**
 * Sends the step that is due, if any. `optedOut` comes from optedOutOf. Safe to call again at any time: the step
 * is claimed in trial_emails before it is sent, and the claim is released only if it definitely did not go.
 */
export async function sendDueTrialEmail(admin: Db, mailer: EmailSettings, company: TrialCompany, optedOut: ReadonlySet<string>, now: Date): Promise<'none' | 'sent' | 'skipped' | 'alreadySent' | 'failed'> {
  if (!company.trial_ends_at) return 'none';
  const created = new Date(company.created_at);
  const ends = new Date(company.trial_ends_at);
  if (Number.isNaN(created.getTime()) || Number.isNaN(ends.getTime())) return 'skipped';
  const step = dueStep(created, ends, new Set(asArray(company.trial_emails).map((s) => s.step)), now);
  if (!step) return 'none';
  const to = ownerEmail(company);
  if (!to || optedOut.has(to)) return 'skipped';

  if (step.id === 'check-in') {
    const estimates = await ownCount(admin, 'estimates', company.id);
    if (estimates === null) return 'failed';
    if (estimates > 0) return 'none';
  }
  const made = step.id === 'ending' ? await whatTheyMade(admin, company.id) : null;
  const unsub = unsubscribeUrl(mailer.siteUrl, to, mailer.secret);
  const name = ownerOf(company)?.full_name?.trim().split(/\s+/)[0] ?? '';
  const email = renderTrialEmail({ step, name, company: company.name, province: company.province, trialEndsAt: ends, made, siteUrl: mailer.siteUrl, unsubscribeUrl: unsub, sender: mailer.sender });

  // They may have subscribed, closed the account or been given more time since the list was read
  const { data: latest, error: latestError } = await admin.from('companies').select('subscription_status, trial_ends_at').eq('id', company.id).maybeSingle();
  if (latestError) {
    console.error(`Trial email ${step.id} for company ${company.id} not sent: its status could not be read`, latestError);
    return 'failed';
  }
  if (latest?.subscription_status !== 'trialing' || latest.trial_ends_at !== company.trial_ends_at) return 'skipped';

  // Claim the step first so a second run at the same time can't send it again
  const { data: claim, error: claimError } = await admin
    .from('trial_emails')
    .upsert({ company_id: company.id, step: step.id, recipient: to }, { onConflict: 'company_id,step', ignoreDuplicates: true })
    .select('step');
  if (claimError) {
    // Not the same as losing the claim race: this company got nothing and the run must not report clean.
    console.error(`Trial email ${step.id} for company ${company.id} could not be claimed`, claimError);
    return 'failed';
  }
  if (!claim?.length) return 'alreadySent';

  let result: SendResult;
  try {
    result = await sendEmail(mailer.config, { to, ...email, unsubscribeUrl: unsub });
  } catch (err) {
    // A throw may have happened after the provider accepted it: uncertain, so the claim is kept (docs/trial-email-claim-semantics.md).
    result = { ok: false, error: err instanceof Error ? err.message : String(err), kind: 'uncertain', uncertain: true };
  }
  if (result.ok) return 'sent';
  // Provider status only: the error body can echo the recipient address.
  console.error(`Trial email ${step.id} to company ${company.id} failed: ${/^Brevo \d+/.exec(result.error)?.[0] ?? 'send failed'}`);
  // Release only when it definitely did not go and a retry could work. An uncertain
  // failure may already be in their inbox; a refused address will refuse again.
  if (claimReleasable(result)) {
    const { error: releaseError } = await admin.from('trial_emails').delete().eq('company_id', company.id).eq('step', step.id);
    if (releaseError) console.error(`Trial email ${step.id} for company ${company.id} could not be released; it will not be retried`, releaseError);
  }
  return 'failed';
}

async function sendWelcome(userId: string): Promise<void> {
  const mailer = trialMailer();
  const admin = createSupabaseAdminClient();
  const { data: member, error: memberError } = await admin.from('company_users').select('company_id').eq('user_id', userId).eq('role', 'owner').limit(1).maybeSingle();
  if (memberError) throw memberError;
  if (!member) return;
  const { data, error } = await admin.from('companies').select(TRIAL_COMPANY_COLUMNS).eq('id', member.company_id).eq('subscription_status', 'trialing').maybeSingle();
  if (error) throw error;
  if (!data) return;
  const company = data as unknown as TrialCompany;
  const to = ownerEmail(company);
  const optedOut = await optedOutOf(admin, to ? [to] : []);
  if (optedOut) await sendDueTrialEmail(admin, mailer, company, optedOut, new Date());
}

/**
 * Sends the day 0 email once the signup has been answered, so it can't slow signup down or break it. Never throws.
 * If it doesn't get as far as claiming the email, the scheduled job sends it within the first day.
 */
export function welcomeAfterSignup(userId: string): void {
  const leaveToJob = (err: unknown) => console.warn('Day 0 trial email left to the scheduled job', err instanceof Error ? err.message : (err as { code?: string } | null)?.code ?? 'unknown error');
  try {
    // after() itself throws outside a request
    after(() => sendWelcome(userId).catch(leaveToJob));
  } catch (err) {
    leaveToJob(err);
  }
}

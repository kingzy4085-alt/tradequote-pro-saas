import { NextResponse } from 'next/server';
import { companyToday } from '@/lib/alerts';
import { checkAutomationHealth, emailSettings, runDigestJob, sendImmediateAlerts, sendWith, type EmailSettings } from '@/lib/automation';
import { subscriptionAllowsWrite } from '@/lib/context';
import { cronSummaryFailed, isDryRun, requireCron } from '@/lib/cron';
import { env } from '@/lib/env';
import { ROLE_RANK, isRole } from '@/lib/roles';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Dry-run safety for the digest (Lane AP). The real job claims before it sends
// (digest_sends per member per company-local day, alerts.emailed_at for safety
// alerts, an operator-alert run row for the health email), so running it with a
// fake transport is NOT a preview: it would burn today's claims and the real
// run would then skip those people. A preview therefore never calls
// sendImmediateAlerts/runDigestJob and never passes a send function to the
// health check; it only reads and reports counts. Recipient addresses are
// never returned, so a preview in an n8n execution log holds no member email.
//
// Who may trigger what:
// - GET with no dryRun parameter is the existing live call from the daily job
//   (vercel.json runs /api/cron/daily at 15:00 UTC = 09:00 America/Regina;
//   Saskatchewan stays on CST year-round). It stays live for compatibility
//   and now says so with dryRun:false in the body.
// - GET ?dryRun=1 (any value except 0/false) is a read-only preview.
// - POST is the new-trigger surface and defaults to a preview: it sends only
//   when dryRun is exactly false in the body and the query does not disagree
//   (isDryRun). New callers such as n8n should POST, preview first.

const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const DAY_MS = 86_400_000;
const PREVIEW_COMPANY_CAP = 200;

/** The operator address the health email may go to: configured only, never hardcoded here. */
function operatorGate(): { configured: boolean; source: 'OPERATOR_EMAIL' | 'EMAIL_REPLY_TO' | 'none' } {
  const source = process.env.OPERATOR_EMAIL ? 'OPERATOR_EMAIL' : process.env.EMAIL_REPLY_TO ? 'EMAIL_REPLY_TO' : 'none';
  const address = env.operatorEmail()?.trim();
  // env.operatorEmail() is unvalidated (unlike supportEmail); a malformed value
  // must mean "do not send", not "try to mail garbage".
  return { configured: !!address && PLAIN_ADDRESS.test(address), source };
}

function reginaNow(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Regina',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(now);
}

const schedule = () => ({
  dailyCronUtc: '0 15 * * *',
  dailyCronRegina: '09:00 America/Regina (CST year-round, no DST)',
  reginaNow: reginaNow(),
});

type PreviewCompany = {
  id: string;
  province: string;
  subscription_status: string;
  trial_ends_at: string;
  company_users?: { user_id: string; email: string | null; role: string }[] | null;
};

/**
 * Read-only counts for a preview. This is an upper bound, not a promise: the
 * real job also filters each member's alerts by what changed since their last
 * digest, snoozes/dismissals and rank, so it may email fewer people. It can
 * never email more than eligibleMembers in companies with open alerts.
 */
async function previewDigest(admin: ReturnType<typeof createSupabaseAdminClient>, settings: EmailSettings | null) {
  const now = new Date();
  const lookback = new Date(now.getTime() - 14 * DAY_MS).toISOString();
  const { data: companyRows, error: companiesError } = await admin
    .from('companies')
    .select('id, province, subscription_status, trial_ends_at, company_users(user_id, email, role)')
    .order('id', { ascending: true })
    .limit(PREVIEW_COMPANY_CAP + 1);
  if (companiesError) throw new Error(`Could not load companies: ${companiesError.message}`);
  const all = (companyRows ?? []) as PreviewCompany[];
  const companies = all.slice(0, PREVIEW_COMPANY_CAP);
  const truncated = all.length > PREVIEW_COMPANY_CAP;

  const eligible = new Map<string, { province: string; members: { user_id: string; email: string }[] }>();
  for (const company of companies) {
    if (!subscriptionAllowsWrite(company, now)) continue;
    const members = (company.company_users ?? [])
      .filter((m) => m.email && isRole(m.role) && ROLE_RANK[m.role] >= 2)
      .map((m) => ({ user_id: m.user_id, email: m.email!.toLowerCase() }));
    if (members.length) eligible.set(company.id, { province: company.province, members });
  }
  const eligibleMembers = [...eligible.values()].reduce((n, c) => n + c.members.length, 0);
  const companyIds = [...eligible.keys()];

  let openAlerts = 0;
  let pendingImmediateAlerts = 0;
  const companiesWithOpenAlerts = new Set<string>();
  if (companyIds.length) {
    const { data: alertRows, error: alertsError } = await admin
      .from('alerts')
      .select('company_id, immediate, emailed_at, no_email_reason, created_at')
      .in('company_id', companyIds)
      .is('resolved_at', null)
      .gt('bucket_changed_at', lookback)
      .limit(5000);
    if (alertsError) throw new Error(`Could not load alerts: ${alertsError.message}`);
    const immediateSince = now.getTime() - 7 * DAY_MS;
    for (const alert of (alertRows ?? []) as { company_id: string; immediate?: boolean; emailed_at?: string | null; no_email_reason?: string | null; created_at?: string }[]) {
      openAlerts++;
      companiesWithOpenAlerts.add(alert.company_id);
      if (alert.immediate && !alert.emailed_at && !alert.no_email_reason && alert.created_at && new Date(alert.created_at).getTime() > immediateSince) {
        pendingImmediateAlerts++;
      }
    }
  }

  let alreadyClaimedToday = 0;
  if (companyIds.length) {
    const sinceDate = new Date(now.getTime() - 2 * DAY_MS).toISOString().slice(0, 10);
    const { data: sendRows, error: sendsError } = await admin
      .from('digest_sends')
      .select('company_id, user_id, digest_date')
      .in('company_id', companyIds)
      .gte('digest_date', sinceDate)
      .limit(5000);
    if (sendsError) throw new Error(`Could not load digest claims: ${sendsError.message}`);
    for (const row of (sendRows ?? []) as { company_id: string; user_id: string; digest_date: string }[]) {
      const company = eligible.get(row.company_id);
      // The claim date is the company's local date, not UTC and not Regina for everyone.
      if (company && row.digest_date === companyToday(company.province, now) && company.members.some((m) => m.user_id === row.user_id)) {
        alreadyClaimedToday++;
      }
    }
  }

  let optedOutMembers = 0;
  const addresses = [...new Set([...eligible.values()].flatMap((c) => c.members.map((m) => m.email)))];
  if (addresses.length) {
    const { data: optRows, error: optError } = await admin.from('email_unsubscribes').select('email, scope').in('email', addresses).limit(5000);
    if (optError) throw new Error(`Could not load unsubscribes: ${optError.message}`);
    const optedOut = new Set(((optRows ?? []) as { email: string; scope?: string }[]).filter((r) => r.scope === 'alerts').map((r) => r.email));
    optedOutMembers = [...eligible.values()].flatMap((c) => c.members).filter((m) => optedOut.has(m.email)).length;
  }

  // Health with no send function: reads run history, emails nobody, writes nothing.
  const health = await checkAutomationHealth(admin, settings, null);
  const operator = operatorGate();
  const membersInAlertCompanies = [...companiesWithOpenAlerts].reduce((n, id) => n + (eligible.get(id)?.members.length ?? 0), 0);

  return {
    dryRun: true,
    sent: 0,
    claimsWritten: 0,
    emailConfigured: !!settings,
    companiesChecked: companies.length,
    companiesTruncated: truncated,
    companiesEligible: eligible.size,
    eligibleMembers,
    companiesWithOpenAlerts: companiesWithOpenAlerts.size,
    openAlerts,
    pendingImmediateAlerts,
    alreadyClaimedToday,
    optedOutMembers,
    wouldEmailUpperBound: Math.max(0, membersInAlertCompanies - alreadyClaimedToday - optedOutMembers),
    healthy: health.healthy,
    problems: health.problems,
    operatorConfigured: operator.configured,
    operatorSource: operator.source,
    wouldEmailOperator: !health.healthy && !!settings && operator.configured,
    operatorEmailed: false,
    schedule: schedule(),
    note: 'Preview only: nothing sent, no digest/immediate/operator claim written. Counts are an upper bound; the real run filters per member.',
  };
}

async function run(request: Request, dryRun: boolean) {
  const denied = requireCron(request);
  if (denied) return denied;
  const admin = createSupabaseAdminClient();
  const settings = emailSettings();

  if (dryRun) {
    try {
      return NextResponse.json(await previewDigest(admin, settings));
    } catch (err) {
      console.error('Digest preview failed', err);
      return NextResponse.json({ dryRun: true, sent: 0, error: 'The digest preview could not be read. Nothing was sent.' }, { status: 500 });
    }
  }

  // Live run. Answers 500 when the digest, the safety sweep or the health check partially
  // failed; the counts are always in the body. With email not configured it answers 200
  // with notConfigured (the daily orchestrator treats that as a failure; a direct caller may not).
  if (!settings) {
    let healthy: boolean | null = null;
    try {
      healthy = (await checkAutomationHealth(admin, null, null)).healthy;
    } catch (err) {
      console.error('Automation health check failed', err);
    }
    return NextResponse.json({ dryRun: false, sent: 0, notConfigured: true, healthy, schedule: schedule() });
  }
  const send = sendWith(settings);

  let immediate = null;
  let immediateError = false;
  try {
    immediate = await sendImmediateAlerts(admin, settings, send);
  } catch (err) {
    immediateError = true;
    console.error('Safety alert sweep failed', err);
  }

  let summary = null;
  let digestError = false;
  try {
    summary = await runDigestJob(admin, settings, send);
  } catch (err) {
    digestError = true;
    console.error('Digest job failed', err);
  }

  const operator = operatorGate();
  // Only a configured, well-formed operator address may receive the health
  // email; otherwise the check still reports, it just sends nothing.
  // A health-check failure must not mask the digest counts above.
  let health: Awaited<ReturnType<typeof checkAutomationHealth>> | null = null;
  let healthError = false;
  try {
    health = await checkAutomationHealth(admin, settings, operator.configured ? send : null);
  } catch (err) {
    healthError = true;
    console.error('Automation health check failed', err);
  }

  const failed = immediateError || digestError || healthError || cronSummaryFailed(summary) || cronSummaryFailed(immediate);
  return NextResponse.json(
    {
      ...(summary ?? {}),
      dryRun: false,
      immediate,
      healthy: health?.healthy ?? null,
      operatorConfigured: operator.configured,
      operatorSource: operator.source,
      operatorEmailed: health?.operatorEmailed ?? false,
      schedule: schedule(),
      ok: !failed,
    },
    { status: failed ? 500 : 200 }
  );
}

/** Legacy live surface (daily job). Add ?dryRun=1 for a read-only preview. */
export async function GET(request: Request) {
  const preview = new URL(request.url).searchParams.get('dryRun');
  const dryRun = preview !== null && !['0', 'false'].includes(preview.trim().toLowerCase());
  return run(request, dryRun);
}

/** New-trigger surface: a preview unless dryRun is exactly false everywhere it appears. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { dryRun?: unknown } | null;
  return run(request, isDryRun(request, body?.dryRun));
}

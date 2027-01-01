// The daily outreach report: what went out on one America/Regina day, what Brevo says happened to it, and what
// needs a look. Counts only, never an address or a name. It reads and never sends outreach: the only write is the
// once-a-day operator email (sendOutreachReport) and its run record in automation_runs.
//
// Attempts and delivery are kept apart. An attempt is a row in outreach_send_log. Accepted means Brevo's API took
// the email (outcome 'sent' with a message id). Delivered, deferred, bounced, blocked, invalid, error, opened,
// spam and unsubscribed come from Brevo itself: its event log, read by message id, and the webhook's
// outreach_email_events. Each message is counted once per outcome, however many times either source repeats it.
// Previews never write the send log, so a dry run can never be counted as an email.
//
// Thresholds. The two that stop sending are the sender's own (lib/outreach.ts reputationProblem): one spam
// complaint in 7 days, or 2+ bounces over 3% of 7 days' sends. Everything else here only warns, and the numbers
// are written down below and in outreach/README.md ("Monitoring").
// One sender can also be paused on its own (lib/outreach-senders.ts, thresholds in lib/sending-domains.json).
import type { Db } from '@/lib/automation';
import { alertsUnsubscribeUrl, emailSettings, sendWith, type EmailSettings, type SendFn } from '@/lib/automation';
import { env } from '@/lib/env';
import { normalizeMessageId } from '@/lib/brevo-events';
import { CLAIM_TTL_MS, CONSENT_BASES, COUNTED_OUTCOMES, DOMAIN_DAILY_CAP, consentProven, outreachScoreboard, reputationProblem } from '@/lib/outreach';
import { COUNT_SENDS_FROM, capDay, warmup } from '@/lib/outreach-schedule';
import { loadSubjectState, subjectTestRows, type SubjectTest } from '@/lib/outreach-ab';
import { globalCap, loadSenders, senderView, type SenderView } from '@/lib/outreach-senders';
import { stepOfTemplate, type OutreachStep } from '@/lib/outreach-sequence';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const BREVO_TIMEOUT_MS = 15_000;

/** An accepted email with no delivery outcome after this long gets a warning. */
export const AWAITING_WARN_MS = 2 * HOUR_MS;
/** Brevo refusals plus uncertain sends on one day, at or above this, are "repeated API failures". */
export const REPEATED_FAILURES = 2;
/** Unsubscribes over 7 days warn at this count, when they are also over UNSUBSCRIBE_WARN_RATE of 7 days' sends. */
export const UNSUBSCRIBE_WARN_COUNT = 2;
export const UNSUBSCRIBE_WARN_RATE = 0.02;
/** Fewer eligible pending leads than this many days of the current cap warns that the queue is running out. */
export const QUEUE_WARN_DAYS = 3;
/** Webhook events are expected within this long of a delivery Brevo reports; none at all means the webhook is down. */
export const WEBHOOK_SILENT_MS = HOUR_MS;

export type AlertLevel = 'critical' | 'warning' | 'info';
export interface ReportAlert {
  level: AlertLevel;
  code: string;
  message: string;
}

type Outcome = 'delivered' | 'deferred' | 'softBounced' | 'hardBounced' | 'blocked' | 'invalid' | 'error' | 'complained' | 'unsubscribed' | 'opened' | 'proxyOpened' | 'clicked';
const OUTCOMES: Outcome[] = ['delivered', 'deferred', 'softBounced', 'hardBounced', 'blocked', 'invalid', 'error', 'complained', 'unsubscribed', 'opened', 'proxyOpened', 'clicked'];
/** A delivery outcome is final; deferred is not (Brevo keeps trying), so a deferred email is still awaiting. */
const FINAL: Outcome[] = ['delivered', 'softBounced', 'hardBounced', 'blocked', 'invalid', 'error'];

export interface OutreachDailyReport {
  /** The America/Regina calendar day reported on, YYYY-MM-DD. */
  date: string;
  timezone: 'America/Regina';
  generatedAt: string;
  sending: {
    enabled: boolean;
    week: number;
    /** The cap for the reported day: the warm-up cap then, or outreach_settings.daily_cap if lower. */
    dailyCap: number;
    /** Counted sends on the reported day (attempted, sent and uncertain; never seed or refused). */
    counted: number;
    remaining: number;
    /** Why the sender would refuse to send right now, from its own stop rules; null if it would not. */
    stopReason: string | null;
  };
  attempts: {
    /** Every send-log row for a lead on the day, whatever happened next. */
    attempted: number;
    /** Brevo's API took it and returned a message id. */
    accepted: number;
    /** Brevo's API answered 4xx: nothing went out. */
    refused: number;
    /** Held back before Brevo was called, because an overlapping run reached a cap first. Nothing went out. */
    heldBack: number;
    /** The call failed midway: it may have gone out. Never retried automatically. */
    uncertain: number;
    /** Still 'attempted': mid-send, or a run that died after logging. */
    inFlight: number;
    byStep: Record<OutreachStep, number>;
  };
  delivery: Record<Outcome, number> & {
    /** Where the outcomes came from: Brevo's event log and the webhook, or the webhook alone if Brevo could not be read. */
    source: 'brevo+webhook' | 'webhook';
    /** Accepted emails with no final outcome yet (deferred ones included). */
    awaiting: number;
    awaitingOverWarn: number;
  };
  /** Addresses added to the suppression list on the day, by reason. */
  suppressions: Record<string, number>;
  /** Leads whose reply was marked on the day, by classification. Replies are marked by a person (lib/outreach-reply.ts). */
  replies: Record<string, number>;
  queue: { pendingEligible: number; pendingNotEligible: number; followUpsDue: number; replied: number; uncertain: number; stuckProcessing: number };
  last7Days: { sends: number; hardBounces: number; complaints: number; unsubscribes: number };
  /** The subject A/B tests as they stand now, not on the reported day. Null if they could not be read. */
  subjectTests?: SubjectTest[] | null;
  /** Each listed sending domain right now: on, paused (and why), its warm-up stage and its recent numbers. */
  senders?: SenderView[];
  /** Why lib/sending-domains.json was refused. Nothing sends while it is. */
  senderConfigError?: string;
  alerts: ReportAlert[];
}

export interface ReportOptions {
  now?: Date;
  /** The Regina day to report on (YYYY-MM-DD). Defaults to today. */
  date?: string;
  /** Brevo's API key, to read its event log. Without one, delivery comes from the webhook alone. */
  apiKey?: string | null;
}

/** The UTC instant a Regina calendar day starts. Regina is UTC-6 all year (no daylight time). */
export function reginaDayStart(date: string): Date {
  return new Date(`${date}T06:00:00.000Z`);
}

const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Brevo's event names (its log API, and the webhook's) to the report's outcomes. */
const BREVO_LOG_EVENTS: Record<string, Outcome | null> = {
  requests: null,
  request: null,
  delivered: 'delivered',
  deferred: 'deferred',
  softbounces: 'softBounced',
  soft_bounce: 'softBounced',
  hardbounces: 'hardBounced',
  hard_bounce: 'hardBounced',
  blocked: 'blocked',
  invalid: 'invalid',
  invalid_email: 'invalid',
  error: 'error',
  spam: 'complained',
  unsubscribed: 'unsubscribed',
  opened: 'opened',
  unique_opened: 'opened',
  loadedbyproxy: 'proxyOpened',
  proxy_open: 'proxyOpened',
  clicks: 'clicked',
  click: 'clicked',
};

/** What Brevo's event log says about these messages, or null if it can't be read. One call per 1,000 events. */
async function brevoOutcomes(apiKey: string, ids: Set<string>, from: Date, to: Date): Promise<Map<string, Set<Outcome>> | null> {
  const out = new Map<string, Set<Outcome>>();
  const day = (d: Date) => d.toISOString().slice(0, 10);
  try {
    for (let offset = 0; offset < 10_000; offset += 1000) {
      const res = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?startDate=${day(from)}&endDate=${day(to)}&limit=1000&offset=${offset}&sort=asc`, {
        headers: { 'api-key': apiKey, accept: 'application/json' },
        signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const { events = [] } = (await res.json()) as { events?: { messageId?: string; event?: string }[] };
      for (const e of events) {
        const id = normalizeMessageId(e.messageId);
        const outcome = BREVO_LOG_EVENTS[String(e.event ?? '').toLowerCase()];
        if (!id || !ids.has(id) || !outcome) continue;
        const set = out.get(id) ?? new Set<Outcome>();
        set.add(outcome);
        out.set(id, set);
      }
      if (events.length < 1000) return out;
    }
    return out;
  } catch {
    return null;
  }
}

type LogRow = { lead_id: string; email: string | null; template: string; consent_basis: string; outcome: string; provider_message_id: string | null; detail: string | null; created_at: string };
type EventRow = { provider_message_id: string | null; event: string; bounce_type: string | null; proxy_open: boolean; is_test: boolean; received_at: string };

const fromWebhook = (row: EventRow): Outcome | null => {
  if (row.event === 'bounced') return row.bounce_type === 'hard' ? 'hardBounced' : row.bounce_type === 'soft' ? 'softBounced' : row.bounce_type === 'blocked' ? 'blocked' : row.bounce_type === 'invalid' ? 'invalid' : 'softBounced';
  if (row.event === 'opened') return row.proxy_open ? 'proxyOpened' : 'opened';
  if (row.event === 'complained') return 'complained';
  if (row.event === 'unsubscribed') return 'unsubscribed';
  if (row.event === 'delivered') return 'delivered';
  if (row.event === 'clicked') return 'clicked';
  return null;
};

/** The report for one Regina day. Throws if the outreach tables can't be read: a report built on a failed read would understate trouble. */
export async function outreachDailyReport(admin: Db, options: ReportOptions = {}): Promise<OutreachDailyReport> {
  const now = options.now ?? new Date();
  const date = isDate(options.date) ? options.date : capDay(now);
  const start = reginaDayStart(date);
  const end = new Date(start.getTime() + DAY_MS);
  const since7 = new Date(Math.min(end.getTime(), now.getTime()) - 7 * DAY_MS).toISOString();
  const read = <T>(label: string, r: { data: unknown; error: unknown }): T => {
    if (r.error || !r.data) throw new Error(`${label} could not be read`);
    return r.data as T;
  };

  const [settingsRes, dayLogRes, eventsRes, suppressionsRes, repliesRes, pendingRes, log7Res, timesRes] = await Promise.all([
    admin.from('outreach_settings').select('sending_enabled, daily_cap').limit(1).maybeSingle(),
    admin.from('outreach_send_log').select('lead_id, email, template, consent_basis, outcome, provider_message_id, detail, created_at').gte('created_at', start.toISOString()).lt('created_at', end.toISOString()).limit(5000),
    admin.from('outreach_email_events').select('provider_message_id, event, bounce_type, proxy_open, is_test, received_at').gte('occurred_at', start.toISOString()).limit(10000),
    admin.from('outreach_suppressions').select('reason, created_at').gte('created_at', since7).limit(5000),
    admin.from('outreach_leads').select('reply_classification, replied_at').gte('replied_at', start.toISOString()).lt('replied_at', end.toISOString()).limit(5000),
    admin.from('outreach_leads').select('consent_basis, consent_source, consent_found_on, relevance_note, refusal_checked, province').eq('status', 'pending').limit(10000),
    admin.from('outreach_send_log').select('consent_basis, outcome, created_at').gt('created_at', since7).in('outcome', COUNTED_OUTCOMES).limit(10000),
    admin.from('outreach_send_log').select('created_at, consent_basis').gt('created_at', COUNT_SENDS_FROM).lt('created_at', end.toISOString()).in('outcome', COUNTED_OUTCOMES).limit(10000),
  ]);
  const settings = read<{ sending_enabled: boolean; daily_cap: number }>('outreach_settings', settingsRes);
  const dayLog = read<LogRow[]>('the send log', dayLogRes).filter((r) => r.consent_basis !== 'seed_test');
  const events = read<EventRow[]>('the email events', eventsRes).filter((e) => !e.is_test);
  const suppressions = read<{ reason: string; created_at: string }[]>('the suppression list', suppressionsRes);
  const replies = read<{ reply_classification: string | null }[]>('replies', repliesRes);
  const pending = read<{ consent_basis: string | null; consent_source: string | null; consent_found_on: string | null; relevance_note: string | null; refusal_checked: boolean | null; province: string | null }[]>('the lead queue', pendingRes);
  const log7 = read<{ consent_basis: string }[]>('the send log', log7Res).filter((r) => r.consent_basis !== 'seed_test');
  const times = read<{ created_at: string; consent_basis: string }[]>('the send log', timesRes).filter((r) => r.consent_basis !== 'seed_test').map((r) => String(r.created_at));

  const board = await outreachScoreboard(admin);
  if ('reason' in board) throw new Error(board.reason);
  const problem = await reputationProblem(admin, now);
  if (problem === undefined) throw new Error('the stop rules could not be read');

  const loaded = await loadSenders(admin, now, { verify: !!options.apiKey });
  if ('problem' in loaded && loaded.problem === 'read') throw new Error(loaded.reason);

  // The cap the reported day started with. A bounce or complaint that came in later lowered it only from then on.
  const capAt = new Date(Math.min(end.getTime() - 1, now.getTime()));
  const ramp = warmup(times, capAt);
  const dailyCap = Math.min(globalCap(ramp.cap, Number(settings.daily_cap)), 'problem' in loaded ? 0 : loaded.totalCapAt(capAt, start));

  const attempts: OutreachDailyReport['attempts'] = { attempted: dayLog.length, accepted: 0, refused: 0, heldBack: 0, uncertain: 0, inFlight: 0, byStep: { 1: 0, 2: 0, 3: 0 } };
  const accepted = new Map<string, LogRow>();
  for (const row of dayLog) {
    if (row.outcome === 'sent') {
      attempts.accepted++;
      attempts.byStep[stepOfTemplate(row.template)]++;
      const id = normalizeMessageId(row.provider_message_id);
      if (id) accepted.set(id, row);
    } else if (row.outcome === 'refused') {
      if (String(row.detail ?? '').startsWith('held back')) attempts.heldBack++;
      else attempts.refused++;
    } else if (row.outcome === 'uncertain') attempts.uncertain++;
    else attempts.inFlight++;
  }
  const counted = dayLog.filter((r) => COUNTED_OUTCOMES.includes(r.outcome)).length;

  // Outcomes per accepted message, from both sources, each counted once
  const per = new Map<string, Set<Outcome>>();
  const add = (id: string, o: Outcome) => {
    const set = per.get(id) ?? new Set<Outcome>();
    set.add(o);
    per.set(id, set);
  };
  let webhookSeen = 0;
  let lastWebhookAt = 0;
  for (const e of events) {
    const id = normalizeMessageId(e.provider_message_id);
    const o = fromWebhook(e);
    if (!id || !accepted.has(id) || !o) continue;
    webhookSeen++;
    lastWebhookAt = Math.max(lastWebhookAt, Date.parse(e.received_at) || 0);
    add(id, o);
  }
  let source: OutreachDailyReport['delivery']['source'] = 'webhook';
  let brevoDelivered = 0;
  if (options.apiKey && accepted.size) {
    const fromBrevo = await brevoOutcomes(options.apiKey, new Set(accepted.keys()), start, new Date(Math.min(end.getTime() + DAY_MS, now.getTime())));
    if (fromBrevo) {
      source = 'brevo+webhook';
      for (const [id, set] of fromBrevo) {
        if (set.has('delivered')) brevoDelivered++;
        for (const o of set) add(id, o);
      }
    }
  }
  const delivery = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
  let awaiting = 0;
  let awaitingOverWarn = 0;
  for (const [id, row] of accepted) {
    const set = per.get(id) ?? new Set<Outcome>();
    for (const o of set) delivery[o]++;
    if (!FINAL.some((o) => set.has(o))) {
      awaiting++;
      if (now.getTime() - Date.parse(row.created_at) > AWAITING_WARN_MS) awaitingOverWarn++;
    }
  }

  const bump = (rec: Record<string, number>, key: string) => (rec[key] = (rec[key] ?? 0) + 1);
  const suppressionsToday: Record<string, number> = {};
  const last7Days = { sends: log7.length, hardBounces: 0, complaints: 0, unsubscribes: 0 };
  for (const s of suppressions) {
    const at = Date.parse(s.created_at);
    if (at >= start.getTime() && at < end.getTime()) bump(suppressionsToday, s.reason);
    if (s.reason === 'hard_bounce') last7Days.hardBounces++;
    if (s.reason === 'complaint') last7Days.complaints++;
    if (s.reason === 'unsubscribe') last7Days.unsubscribes++;
  }
  const repliesToday: Record<string, number> = {};
  for (const r of replies) bump(repliesToday, r.reply_classification ?? 'unclassified');
  const eligible = pending.filter((l) => l.refusal_checked === true && CONSENT_BASES.includes(String(l.consent_basis)) && l.province !== 'QC' && consentProven(l, now)).length;

  const report: OutreachDailyReport = {
    date,
    timezone: 'America/Regina',
    generatedAt: now.toISOString(),
    sending: { enabled: settings.sending_enabled === true, week: ramp.week, dailyCap, counted, remaining: Math.max(0, dailyCap - counted), stopReason: problem },
    attempts,
    delivery: { ...delivery, source, awaiting, awaitingOverWarn },
    suppressions: suppressionsToday,
    replies: repliesToday,
    queue: { pendingEligible: eligible, pendingNotEligible: pending.length - eligible, followUpsDue: board.followUpsDue, replied: board.queue.replied, uncertain: board.queue.uncertain, stuckProcessing: board.stuckProcessing },
    last7Days,
    subjectTests: (await loadSubjectState(admin, now)).tests,
    ...('problem' in loaded ? { senderConfigError: loaded.reason } : { senders: loaded.senders.map(senderView) }),
    alerts: [],
  };
  report.alerts = alertsFor(report, dayLog, { brevoDelivered, webhookSeen, lastWebhookAt, now, todayDailyCap: board.dailyCap });
  return report;
}

/** The alerts for a built report. Pure, so every threshold is tested on its own. */
export function alertsFor(
  r: OutreachDailyReport,
  dayLog: Pick<LogRow, 'email' | 'template' | 'outcome' | 'detail' | 'created_at'>[],
  ctx: { brevoDelivered: number; webhookSeen: number; lastWebhookAt: number; now: Date; todayDailyCap: number },
): ReportAlert[] {
  const alerts: ReportAlert[] = [];
  const push = (level: AlertLevel, code: string, message: string) => alerts.push({ level, code, message });

  if (r.sending.stopReason) push('critical', 'sending_stopped', `Sending is stopped for review: ${r.sending.stopReason}. It stays stopped until that is resolved.`);
  if (r.senderConfigError) push('critical', 'sender_config', `Nothing can send: ${r.senderConfigError}.`);
  for (const s of r.senders ?? []) {
    if (s.state === 'paused') push('critical', 'sender_paused', `The sender on ${s.domain} is paused: ${s.reason}. It sends nothing, and its follow-ups wait, until those are out of that window.`);
    if (s.state === 'unverified' || s.state === 'untested') push('critical', `sender_${s.state}`, `The sender on ${s.domain} is not sending: ${s.reason}.`);
  }
  if (!r.sending.enabled) push('info', 'paused', 'Sending is switched off in outreach_settings. Nothing turns it back on automatically.');

  const counted = dayLog.filter((row) => COUNTED_OUTCOMES.includes(row.outcome));
  // A refused config reads as a cap of 0, which is not a cap anything passed
  if (!r.senderConfigError && r.sending.counted > r.sending.dailyCap) push('critical', 'cap_exceeded', `${r.sending.counted} emails counted against a daily cap of ${r.sending.dailyCap}.`);
  const perAddress = new Map<string, number>();
  const perDomain = new Map<string, number>();
  for (const row of counted) {
    const address = String(row.email ?? '').trim().toLowerCase();
    if (!address) continue;
    const key = `${address}|${stepOfTemplate(row.template)}`;
    perAddress.set(key, (perAddress.get(key) ?? 0) + 1);
    const domain = address.split('@')[1] ?? '';
    perDomain.set(domain, (perDomain.get(domain) ?? 0) + 1);
  }
  const dupes = [...perAddress.values()].filter((n) => n > 1).length;
  if (dupes) push('critical', 'duplicate_recipient', `${dupes} address(es) got the same step more than once.`);
  const overDomain = [...perDomain.values()].filter((n) => n > DOMAIN_DAILY_CAP).length;
  if (overDomain) push('critical', 'domain_cap_exceeded', `${overDomain} domain(s) got more than ${DOMAIN_DAILY_CAP} emails.`);

  const auth = dayLog.filter((row) => row.outcome === 'refused' && /^HTTP (401|403)\b/.test(String(row.detail ?? ''))).length;
  if (auth) push('critical', 'brevo_auth', `Brevo refused ${auth} send(s) as unauthorised (401/403): check the API key.`);
  if (r.attempts.refused + r.attempts.uncertain >= REPEATED_FAILURES) push('warning', 'api_failures', `${r.attempts.refused} refused and ${r.attempts.uncertain} uncertain Brevo calls.`);
  if (r.attempts.uncertain) push('warning', 'uncertain', `${r.attempts.uncertain} send(s) may or may not have gone out. They are never retried automatically: check them in Brevo.`);
  const stuck = dayLog.filter((row) => row.outcome === 'attempted' && ctx.now.getTime() - Date.parse(row.created_at) > CLAIM_TTL_MS).length;
  if (stuck || r.queue.stuckProcessing) push('warning', 'stuck', `${Math.max(stuck, r.queue.stuckProcessing)} send(s) stuck mid-send. The next real run heals them from the send log.`);

  if (r.delivery.hardBounced || r.delivery.invalid) push('warning', 'bounced', `${r.delivery.hardBounced + r.delivery.invalid} hard bounce(s) or invalid address(es). Sending stops at 2 bounces over 3% of 7 days' sends.`);
  if (r.delivery.softBounced || r.delivery.blocked || r.delivery.error) push('warning', 'delivery_problems', `${r.delivery.softBounced} soft bounce(s), ${r.delivery.blocked} blocked, ${r.delivery.error} error(s).`);
  if (r.delivery.deferred) push('info', 'deferred', `${r.delivery.deferred} email(s) deferred by the receiving server; Brevo keeps retrying.`);
  if (r.delivery.complained) push('critical', 'complaint', `${r.delivery.complained} spam complaint(s). One in 7 days stops sending.`);
  if (r.delivery.awaitingOverWarn) push('warning', 'awaiting_delivery', `${r.delivery.awaitingOverWarn} accepted email(s) have no delivery outcome after ${AWAITING_WARN_MS / HOUR_MS} hours.`);
  if (r.last7Days.hardBounces >= 1 && !r.sending.stopReason) push('warning', 'bounces_7d', `${r.last7Days.hardBounces} hard bounce(s) in 7 days on ${r.last7Days.sends} sends.`);
  if (r.last7Days.unsubscribes >= UNSUBSCRIBE_WARN_COUNT && r.last7Days.sends > 0 && r.last7Days.unsubscribes / r.last7Days.sends > UNSUBSCRIBE_WARN_RATE) {
    push('warning', 'unsubscribe_spike', `${r.last7Days.unsubscribes} unsubscribes on ${r.last7Days.sends} sends in 7 days (over ${UNSUBSCRIBE_WARN_RATE * 100}%).`);
  }
  if (ctx.brevoDelivered > 0 && ctx.webhookSeen === 0) {
    push('warning', 'webhook_silent', `Brevo reports ${ctx.brevoDelivered} delivered, but the webhook recorded none of them. Check the webhook in Brevo.`);
  }
  if (r.sending.enabled && ctx.todayDailyCap > 0 && r.queue.pendingEligible < ctx.todayDailyCap * QUEUE_WARN_DAYS) {
    push('warning', 'queue_low', `${r.queue.pendingEligible} eligible leads left: under ${QUEUE_WARN_DAYS} days at ${ctx.todayDailyCap} a day.`);
  }
  if (r.queue.uncertain) push('info', 'uncertain_queue', `${r.queue.uncertain} lead(s) are set aside as uncertain and need a manual check.`);
  return alerts;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const list = (rec: Record<string, number>) => Object.entries(rec).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';

/** The report as an email: plain text and simple HTML tables. Counts only. */
export function renderOutreachReport(r: OutreachDailyReport): { subject: string; text: string; html: string } {
  const crit = r.alerts.filter((a) => a.level === 'critical').length;
  const warn = r.alerts.filter((a) => a.level === 'warning').length;
  const status = crit ? `${crit} critical` : warn ? `${warn} warning${warn > 1 ? 's' : ''}` : 'all clear';
  const subject = `ScopeIron outreach ${r.date}: ${r.attempts.accepted} sent, ${r.delivery.delivered} delivered, ${status}`;
  const d = r.delivery;
  const sections: [string, [string, string | number][]][] = [
    ['Sending', [['Sending switch', r.sending.enabled ? 'on' : 'off'], ['Warm-up week', r.sending.week], ['Daily cap', r.sending.dailyCap], ['Counted today', r.sending.counted], ['Remaining', r.sending.remaining], ['Stop rule', r.sending.stopReason ?? 'none']]],
    ['Attempts', [['Attempted', r.attempts.attempted], ['Accepted by Brevo', r.attempts.accepted], ['Refused by Brevo', r.attempts.refused], ['Held back (cap)', r.attempts.heldBack], ['Uncertain', r.attempts.uncertain], ['In flight', r.attempts.inFlight], ['Step 1 / 2 / 3', `${r.attempts.byStep[1]} / ${r.attempts.byStep[2]} / ${r.attempts.byStep[3]}`]]],
    [`Delivery (${d.source})`, [['Delivered', d.delivered], ['Awaiting confirmation', d.awaiting], ['Deferred', d.deferred], ['Soft bounced', d.softBounced], ['Hard bounced', d.hardBounced], ['Blocked', d.blocked], ['Invalid', d.invalid], ['Error', d.error], ['Spam complaints', d.complained], ['Unsubscribed', d.unsubscribed], ['Opened (people / proxies)', `${d.opened} / ${d.proxyOpened}`], ['Clicked', d.clicked]]],
    ['Lists and replies', [['Suppressed today', list(r.suppressions)], ['Replies marked today', list(r.replies)]]],
    ['Queue', [['Eligible pending', r.queue.pendingEligible], ['Pending, not eligible', r.queue.pendingNotEligible], ['Follow-ups due', r.queue.followUpsDue], ['Replied', r.queue.replied], ['Uncertain', r.queue.uncertain]]],
    ['Last 7 days', [['Sends', r.last7Days.sends], ['Hard bounces', r.last7Days.hardBounces], ['Complaints', r.last7Days.complaints], ['Unsubscribes', r.last7Days.unsubscribes]]],
    ['Subject tests (now; opens are approximate)', subjectTestRows(r.subjectTests ?? null)],
    ...(r.senders ? [['Senders', r.senders.map((s): [string, string] => [s.domain, `${s.state}${s.reason ? `: ${s.reason}` : ''}. ${s.cap === null ? 'No cap of its own' : `Stage ${s.stage}, ${s.cap} a day`}, ${s.sentToday} today. Recent: ${s.recent.sends} sent, ${s.recent.bounces} bounced, ${s.recent.complaints} complaints`])] as [string, [string, string][]]] : []),
  ];
  const alertLines = r.alerts.length ? r.alerts.map((a) => `[${a.level.toUpperCase()}] ${a.message}`) : ['No alerts.'];
  const text = [subject, '', ...alertLines, '', ...sections.flatMap(([title, rows]) => [title, ...rows.map(([k, v]) => `  ${k}: ${v}`), ''])].join('\n');
  const html = [
    `<h2 style="font-family:sans-serif">${esc(subject)}</h2>`,
    `<ul style="font-family:sans-serif">${alertLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`,
    ...sections.map(([title, rows]) => `<h3 style="font-family:sans-serif">${esc(title)}</h3><table style="font-family:sans-serif;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0">${esc(k)}</td><td style="padding:2px 0"><b>${esc(String(v))}</b></td></tr>`).join('')}</table>`),
    `<p style="font-family:sans-serif;color:#666">Counts only. Days are America/Regina. ${esc(r.generatedAt)}</p>`,
  ].join('\n');
  return { subject, text, html };
}

export interface ReportDelivery {
  date: string;
  emailed: boolean;
  /** Why nothing was emailed: already sent for this date, no operator address, email not configured, or a send failure. */
  skipped?: string;
  alerts: number;
  critical: number;
}

/**
 * Emails one Regina day's report to the operator, at most once per date (an automation_runs row, job
 * 'outreach-report', marks it sent). Never emails a lead. Throws only if the report itself can't be built.
 */
export async function sendOutreachReport(admin: Db, options: ReportOptions & { settings?: EmailSettings | null; send?: SendFn | null } = {}): Promise<ReportDelivery> {
  const report = await outreachDailyReport(admin, options);
  const result: ReportDelivery = { date: report.date, emailed: false, alerts: report.alerts.length, critical: report.alerts.filter((a) => a.level === 'critical').length };
  const settings = options.settings === undefined ? emailSettings() : options.settings;
  const to = env.operatorEmail()?.trim();
  if (!settings) return { ...result, skipped: 'email is not configured' };
  if (!to) return { ...result, skipped: 'no operator address (OPERATOR_EMAIL)' };
  const { data: told, error } = await admin.from('automation_runs').select('id').eq('job', 'outreach-report').eq('run_date', report.date).limit(1);
  if (error) return { ...result, skipped: 'past reports could not be read' };
  if ((told as unknown[] | null)?.length) return { ...result, skipped: 'already sent for this date' };
  const send = options.send === undefined ? sendWith(settings) : options.send;
  if (!send) return { ...result, skipped: 'email is not configured' };
  const { subject, text, html } = renderOutreachReport(report);
  try {
    const sent = await send({ to, subject, text, html, unsubscribeUrl: alertsUnsubscribeUrl(settings.siteUrl, to, settings.secret) });
    if (!sent.ok) return { ...result, skipped: 'the email could not be sent' };
  } catch {
    return { ...result, skipped: 'the email could not be sent' };
  }
  const { error: recordError } = await admin.from('automation_runs').insert({ run_date: report.date, job: 'outreach-report', companies_ok: 0, companies_failed: 0, duration_ms: 0, out_of_time: false, summary: { alerts: report.alerts.map((a) => a.code) } });
  if (recordError) console.error('The outreach report was emailed but not recorded; it may be sent again today');
  return { ...result, emailed: true };
}

/** The Regina date before this one. */
export function previousReginaDate(now = new Date()): string {
  return capDay(new Date(now.getTime() - DAY_MS));
}

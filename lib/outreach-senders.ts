// Which address each cold email goes out from, and how much each one may send today. Everything is set in
// lib/sending-domains.json; docs/sending-domains.md explains it in plain words.
//
// Nothing is stored: a sender's warm-up stage and its pause are worked out from the send log, Brevo's events and the
// suppression list on every run. A send from any address but OUTREACH_SENDER ends its log row's `detail` with
// "[from address]". A row without that belongs to OUTREACH_SENDER, so its rows are written as they always were.
import { createHash } from 'node:crypto';
import rawConfig from '@/lib/sending-domains.json';
import type { Db } from '@/lib/automation';
import { normalizeMessageId } from '@/lib/brevo-events';
import { OUTREACH_SENDER, verifiedSenders } from '@/lib/brevo-sender';
import { COUNT_SENDS_FROM, capDay, perRun } from '@/lib/outreach-schedule';
import { stepOfTemplate } from '@/lib/outreach-sequence';

const DAY_MS = 86_400_000;
const PAGE = 1000;

export interface Sender {
  address: string;
  domain: string;
  enabled: boolean;
  /** First day it may send (YYYY-MM-DD). The ramp counts from here, so a newer date starts the ramp over. */
  startDate: string | null;
  /** Skips the ramp. Only OUTREACH_SENDER may: it was warm before the ramp existed. */
  alreadyWarm: boolean;
  /** Asks the hourly job to send this address's first seed test, to our own inboxes. It never lets it send to a lead. */
  seedTest: boolean;
}

export interface SenderConfig {
  globalDailyCap: number;
  /** All senders together: the first cap until startDate, then one cap up after each minFullDays clean full days. */
  totalRamp: { startDate: string; caps: number[]; minFullDays: number };
  senders: Sender[];
  ramp: number[];
  advance: { minFullDays: number; minSends: number; maxBounceRate: number; maxComplaintRate: number };
  /** minBounces is for senders on the ramp, minBouncesAlreadyWarm for the one that skips it. */
  pause: { windowDays: number; minBounces: number; minBouncesAlreadyWarm: number; maxBounceRate: number };
}

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
/** A share, such as 0.02 for 2%. Over 10% is taken for a typo (2 instead of 0.02). */
const rate = (v: unknown): v is number => typeof v === 'number' && v > 0 && v <= 0.1;
/** Whole numbers, each bigger than the last. */
const steps = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((n, i, all) => whole(n) && (i === 0 || n > all[i - 1]));
const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** The config, or the first thing wrong with it. Any problem at all stops every sender. */
export function parseSenderConfig(raw: unknown): { config: SenderConfig } | { error: string } {
  const c = object(raw);
  if (!whole(c.globalDailyCap)) return { error: 'globalDailyCap must be a whole number above 0' };
  if (!steps(c.ramp)) return { error: 'ramp must be whole numbers, each bigger than the last' };
  const t = object(c.totalRamp);
  if (!isDate(t.startDate) || !steps(t.caps) || !whole(t.minFullDays)) return { error: 'totalRamp needs startDate, caps (each bigger than the last) and minFullDays' };
  const a = object(c.advance);
  if (!whole(a.minFullDays) || !whole(a.minSends) || !rate(a.maxBounceRate) || !rate(a.maxComplaintRate)) return { error: 'advance needs minFullDays, minSends, maxBounceRate and maxComplaintRate' };
  const p = object(c.pause);
  if (!whole(p.windowDays) || !whole(p.minBounces) || !whole(p.minBouncesAlreadyWarm) || !rate(p.maxBounceRate)) return { error: 'pause needs windowDays, minBounces, minBouncesAlreadyWarm and maxBounceRate' };
  if (!Array.isArray(c.senders) || !c.senders.length) return { error: 'senders is empty' };
  const senders: Sender[] = [];
  for (const [i, entry] of c.senders.entries()) {
    const s = object(entry);
    const bad = (why: string) => ({ error: `sender ${i + 1} ${why}` });
    if (typeof s.address !== 'string' || typeof s.domain !== 'string') return bad('needs an address and a domain');
    const { address, domain } = s;
    if (domain.toLowerCase().split('.').includes('mail')) return bad('uses a mail. subdomain, which must never send');
    if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)?scopeiron\.ca$/.test(domain)) return bad('must use scopeiron.ca or one subdomain of it, in lower case');
    if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(address.slice(0, address.lastIndexOf('@'))) || address.slice(address.lastIndexOf('@') + 1) !== domain) return bad('has an address that is not on its domain');
    if (typeof s.enabled !== 'boolean') return bad('needs enabled to be true or false');
    if (s.startDate !== null && !isDate(s.startDate)) return bad('needs startDate as YYYY-MM-DD, or null while it is off');
    if (s.enabled && !s.startDate) return bad('is enabled without a startDate');
    if (s.alreadyWarm !== undefined && typeof s.alreadyWarm !== 'boolean') return bad('needs alreadyWarm to be true or false');
    if (s.alreadyWarm && address !== OUTREACH_SENDER) return bad('cannot skip the warm-up');
    if (s.seedTest !== undefined && typeof s.seedTest !== 'boolean') return bad('needs seedTest to be true or false');
    // The ramp is for the domain's reputation, so two addresses on one domain would double it
    if (senders.some((x) => x.domain === domain)) return bad('repeats a domain');
    senders.push({ address, domain, enabled: s.enabled, startDate: s.startDate, alreadyWarm: s.alreadyWarm === true, seedTest: s.seedTest === true });
  }
  if (!senders.some((s) => s.address === OUTREACH_SENDER)) return { error: "scopeiron.ca's sender must stay listed with its address (it can be switched off): older emails belong to it" };
  return { config: { globalDailyCap: c.globalDailyCap, totalRamp: t as SenderConfig['totalRamp'], senders, ramp: c.ramp, advance: a as SenderConfig['advance'], pause: p as SenderConfig['pause'] } };
}

export const senderConfig = () => parseSenderConfig(rawConfig);

/** The cap on all senders together: the lowest of the warm-up week, outreach_settings.daily_cap and globalDailyCap. */
export function globalCap(weekCap: number, dailyCap: number): number {
  const parsed = senderConfig();
  return 'error' in parsed ? 0 : Math.min(weekCap, dailyCap, parsed.config.globalDailyCap);
}

const MARK = /\[from ([^\s\]]+)\]$/;

/** The send log's `detail` with the sender on the end. OUTREACH_SENDER is never written: no mark means that address. */
export function markSender(detail: string | undefined, address: string): string | undefined {
  return address === OUTREACH_SENDER ? detail : `${detail ? `${detail} ` : ''}[from ${address}]`;
}

/** Which address a logged send came from. Null when the cleanup in docs/historical-error-scrub.md wiped the text: never guess. */
export function senderOf(detail: string | null | undefined): string | null {
  if (detail === 'Scrubbed') return null;
  return MARK.exec(detail ?? '')?.[1] ?? OUTREACH_SENDER;
}

/** Which address sent a lead's first email, from its 'sent' log rows. */
export function firstSender(rows: { template: string; created_at: string; detail?: string | null }[]): string | null {
  const first = rows.filter((r) => stepOfTemplate(r.template) === 1).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0];
  return first ? senderOf(first.detail) : null;
}

export interface SentEmail {
  sender: string | null;
  at: number;
  bounced: boolean;
  /** When it was last reported as spam. People can report an email long after it was sent. */
  complainedAt: number | null;
}

type LogRow = { email?: string | null; created_at: string; provider_message_id?: string | null; detail?: string | null };
type Signal = { kind: 'bounce' | 'complaint'; email?: string | null; messageId?: string | null; at: string };

/**
 * Marks each send that hard-bounced or was reported as spam. A signal is matched by message id, else to the last
 * email that address got before it. An address outreach never emailed matches nothing.
 */
export function markOutcomes(rows: LogRow[], signals: Signal[]): SentEmail[] {
  const sends: SentEmail[] = rows.map((r) => ({ sender: senderOf(r.detail), at: Date.parse(r.created_at), bounced: false, complainedAt: null }));
  const byId = new Map<string, SentEmail>();
  const byEmail = new Map<string, SentEmail[]>();
  rows.forEach((r, i) => {
    const id = normalizeMessageId(r.provider_message_id);
    if (id) byId.set(id, sends[i]);
    const email = (r.email ?? '').trim().toLowerCase();
    if (email) byEmail.set(email, [...(byEmail.get(email) ?? []), sends[i]]);
  });
  for (const s of signals) {
    const id = normalizeMessageId(s.messageId);
    const earlier = (byEmail.get((s.email ?? '').trim().toLowerCase()) ?? []).filter((x) => x.at <= Date.parse(s.at));
    const hit = (id && byId.get(id)) || earlier.sort((a, b) => b.at - a.at)[0];
    if (!hit) continue;
    if (s.kind === 'bounce') hit.bounced = true;
    else hit.complainedAt = Math.max(hit.complainedAt ?? 0, Date.parse(s.at));
  }
  return sends;
}

const tally = (sends: SentEmail[]) => ({ sends: sends.length, bounces: sends.filter((s) => s.bounced).length, complaints: sends.filter((s) => s.complainedAt !== null).length });

/**
 * The ramp stage a sender is at (0 is the first). Whole days before today are replayed in order. It moves up one stage
 * once, since it reached this one, it has had minFullDays days of at least half the stage's cap and minSends sends,
 * with bounces and complaints under the advance rates. Today never counts: its bounces are still coming in.
 * With `pastLastCap`, a full day must also send more than the stage before allowed.
 */
export function rampStage(sends: SentEmail[], config: SenderConfig, startDate: string, now: Date, pastLastCap = false): number {
  const days = new Map<string, SentEmail[]>();
  for (const s of sends) {
    const day = capDay(new Date(s.at));
    if (day >= startDate && day < capDay(now)) days.set(day, [...(days.get(day) ?? []), s]);
  }
  const { minFullDays, minSends, maxBounceRate, maxComplaintRate } = config.advance;
  let stage = 0;
  let fullDays = 0;
  let total = { sends: 0, bounces: 0, complaints: 0 };
  for (const day of [...days.keys()].sort()) {
    if (stage === config.ramp.length - 1) break;
    const d = tally(days.get(day)!);
    total = { sends: total.sends + d.sends, bounces: total.bounces + d.bounces, complaints: total.complaints + d.complaints };
    if (d.sends * 2 >= config.ramp[stage] && (!pastLastCap || stage === 0 || d.sends > config.ramp[stage - 1])) fullDays++;
    if (fullDays >= minFullDays && total.sends >= minSends && total.bounces / total.sends < maxBounceRate && total.complaints / total.sends < maxComplaintRate) {
      stage++;
      fullDays = 0;
      total = { sends: 0, bounces: 0, complaints: 0 };
    }
  }
  return stage;
}

/**
 * The cap on all senders together from totalRamp. It climbs by the same rules as one sender's ramp, over every
 * sender's emails, so a bounce rate at or over the advance limit holds it, or takes it back down. While daily_cap
 * still holds the total at 30, days of 30 don't count towards 90: raising it later must not skip the 60 step.
 */
export function totalRampCap(sends: SentEmail[], config: SenderConfig, now: Date): number {
  const { startDate, caps, minFullDays } = config.totalRamp;
  return caps[rampStage(sends, { ...config, ramp: caps, advance: { ...config.advance, minFullDays } }, startDate, now, true)];
}

/** What the run summary and the daily report show. It names the domain, not the address: both promise no addresses. */
export interface SenderView {
  domain: string;
  /** 'waiting' is before its start date. Only 'active' sends. */
  state: 'active' | 'paused' | 'disabled' | 'waiting' | 'unverified' | 'untested';
  /** Why it is not sending. */
  reason: string | null;
  /** Ramp stage from 1, and that stage's daily cap. Null for a sender that is not on the ramp. */
  stage: number | null;
  cap: number | null;
  sentToday: number;
  /** Over the pause window (pause.windowDays): emails sent in it, those that bounced, and complaints made in it, whenever the email went out. */
  recent: { sends: number; bounces: number; complaints: number };
}
export interface SenderStatus extends SenderView {
  address: string;
}

/** Every listed sender's state right now. Pure. `verified` is Brevo's list, null if it couldn't be read, undefined if it wasn't asked. `tested` is who has sent a successful seed test. */
export function senderStatuses(config: SenderConfig, sends: SentEmail[], now: Date, verified?: Set<string> | null, tested?: Set<string | null>): SenderStatus[] {
  const { windowDays, minBounces, minBouncesAlreadyWarm, maxBounceRate } = config.pause;
  const today = capDay(now);
  return config.senders.map((s) => {
    const mine = sends.filter((x) => x.sender === s.address);
    const from = now.getTime() - windowDays * DAY_MS;
    const recent = { ...tally(mine.filter((x) => x.at > from)), complaints: mine.filter((x) => x.complainedAt !== null && x.complainedAt > from).length };
    const stage = s.alreadyWarm || !s.startDate ? null : rampStage(mine, config, s.startDate, now);
    const status = { address: s.address, domain: s.domain, stage: stage === null ? null : stage + 1, cap: stage === null ? null : config.ramp[stage], sentToday: mine.filter((x) => capDay(new Date(x.at)) === today).length, recent };
    const as = (state: SenderView['state'], reason: string | null = null) => ({ ...status, state, reason });
    if (!s.enabled) return as('disabled', 'switched off in lib/sending-domains.json');
    if (recent.complaints) return as('paused', `${recent.complaints} spam complaint(s) in the last ${windowDays} days`);
    if (recent.bounces >= (s.alreadyWarm ? minBouncesAlreadyWarm : minBounces) && recent.bounces / recent.sends > maxBounceRate) return as('paused', `${recent.bounces} of ${recent.sends} emails bounced in the last ${windowDays} days (over ${maxBounceRate * 100}%)`);
    if (today < s.startDate!) return as('waiting', `starts on ${s.startDate}`);
    if (verified === null) return as('unverified', "Brevo's list of verified senders could not be read");
    if (verified && !verified.has(s.address)) return as('unverified', 'not a verified sender in Brevo');
    if (tested && s.address !== OUTREACH_SENDER && !tested.has(s.address)) return as('untested', 'no successful seed test from this address yet');
    return as('active');
  });
}

export const senderView = ({ address: _address, ...view }: SenderStatus): SenderView => view;

/** Every page of a read, or null if any of it fails. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[] | null> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error || !data) return null;
    all.push(...(data as T[]));
    if ((data as T[]).length < PAGE) return all;
  }
}

/**
 * Every sender's state from the database, or why it can't be told (the caller then sends nothing). With `verify`,
 * once any sender but OUTREACH_SENDER is enabled and past its start date, Brevo must also say each enabled one is
 * verified. Until then this asks Brevo nothing: Brevo itself refuses an unverified address.
 * totalCapAt(at, known) is the total ramp's cap at a moment, from the bounces and complaints known by `known`.
 */
export async function loadSenders(admin: Db, now: Date, options: { verify?: boolean } = {}): Promise<{ senders: SenderStatus[]; totalCapAt: (at: Date, known?: Date) => number } | { problem: 'config' | 'read'; reason: string }> {
  const parsed = senderConfig();
  if ('error' in parsed) return { problem: 'config', reason: `lib/sending-domains.json is not valid: ${parsed.error}` };
  const { config } = parsed;
  const [log, events, suppressions] = await Promise.all([
    // The same rows as COUNTED_OUTCOMES in lib/outreach.ts
    readAll<LogRow & { consent_basis?: string; outcome?: string }>((from, to) => admin.from('outreach_send_log').select('email, created_at, consent_basis, outcome, provider_message_id, detail').gt('created_at', COUNT_SENDS_FROM).in('outcome', ['attempted', 'sent', 'uncertain']).order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, to)),
    readAll<{ email: string | null; provider_message_id: string | null; event: string; bounce_type: string | null; is_test: boolean; occurred_at: string }>((from, to) => admin.from('outreach_email_events').select('email, provider_message_id, event, bounce_type, is_test, occurred_at').gt('occurred_at', COUNT_SENDS_FROM).in('event', ['bounced', 'complained']).order('occurred_at', { ascending: true }).order('id', { ascending: true }).range(from, to)),
    // Also what Brevo's own lists said, for an event the webhook missed
    readAll<{ email: string | null; reason: string; created_at: string }>((from, to) => admin.from('outreach_suppressions').select('email, reason, created_at').gt('created_at', COUNT_SENDS_FROM).in('reason', ['hard_bounce', 'complaint']).order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, to)),
  ]);
  if (!log || !events || !suppressions) return { problem: 'read', reason: "the senders' record could not be read" };
  const rows = log.filter((r) => r.consent_basis !== 'seed_test');
  if (rows.some((r) => !Number.isFinite(Date.parse(String(r.created_at))))) return { problem: 'read', reason: "the senders' record could not be read" };
  const signals: Signal[] = [
    ...events.filter((e) => !e.is_test && (e.event === 'complained' || (e.event === 'bounced' && ['hard', 'invalid'].includes(e.bounce_type ?? '')))).map((e) => ({ kind: e.event === 'complained' ? ('complaint' as const) : ('bounce' as const), email: e.email, messageId: e.provider_message_id, at: e.occurred_at })),
    ...suppressions.map((s) => ({ kind: s.reason === 'complaint' ? ('complaint' as const) : ('bounce' as const), email: s.email, at: s.created_at })),
  ];
  const others = config.senders.some((s) => s.enabled && s.address !== OUTREACH_SENDER && s.startDate! <= capDay(now));
  const verified = options.verify && others ? await verifiedSenders(config.senders.filter((s) => s.enabled).map((s) => s.address)) : undefined;
  const tested = new Set(log.filter((r) => r.consent_basis === 'seed_test' && r.outcome === 'sent').map((r) => senderOf(r.detail)));
  return { senders: senderStatuses(config, markOutcomes(rows, signals), now, verified, tested), totalCapAt: (at, known = at) => totalRampCap(markOutcomes(rows, signals.filter((s) => Date.parse(s.at) <= known.getTime())), config, at) };
}

/** One run's choice of senders: what each may still send this run, and who sends to whom. */
export class SenderPlan {
  private readonly room: Map<string, number>;
  private readonly warming: Set<string>;
  constructor(statuses: SenderStatus[]) {
    this.warming = new Set(statuses.filter((s) => s.stage !== null).map((s) => s.address));
    this.room = new Map(statuses.filter((s) => s.state === 'active').map((s) => [s.address, s.cap === null ? Infinity : Math.min(perRun(s.cap), s.cap - s.sentToday)]));
  }
  /** False when no active sender can send another email this run. */
  get open(): boolean {
    return [...this.room.values()].some((n) => n > 0);
  }
  isActive(address: string | null): boolean {
    return address !== null && this.room.has(address);
  }
  /**
   * The sender for this email, or null to leave the lead for later. A follow-up only ever comes from the address that
   * sent the first email. A new lead goes to a sender still on its ramp while that has room, so outreach moves over as
   * fast as the ramp allows and no faster. OUTREACH_SENDER keeps its own follow-ups and takes what is left. Between
   * senders alike, it goes to the one its address hashes to.
   */
  pick(email: string, followUpFrom?: string | null): string | null {
    const ranked = followUpFrom !== undefined ? [followUpFrom] : [...this.room.keys()].map((a) => [`${this.warming.has(a) ? 0 : 1}${createHash('sha256').update(`sender|${a}|${email}`).digest('hex')}`, a]).sort().map(([, a]) => a);
    return ranked.find((a) => a !== null && (this.room.get(a) ?? 0) > 0) ?? null;
  }
  take(address: string) {
    this.room.set(address, (this.room.get(address) ?? 0) - 1);
  }
}

/** Whether Brevo has each listed sender verified, switched on or not: null when it can't be asked. Reads only. */
export async function senderChecks(): Promise<{ senderVerified: boolean | null; sendersVerified: Record<string, boolean | null> }> {
  const parsed = senderConfig();
  const listed = 'error' in parsed ? [] : parsed.config.senders;
  const verified = await verifiedSenders([OUTREACH_SENDER, ...listed.map((s) => s.address).filter((a) => a !== OUTREACH_SENDER)]);
  return { senderVerified: verified && verified.has(OUTREACH_SENDER), sendersVerified: Object.fromEntries(listed.map((s) => [s.address, verified && verified.has(s.address)])) };
}

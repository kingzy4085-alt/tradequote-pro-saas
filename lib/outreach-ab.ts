// Subject line A/B test for cold outreach: which subject each new email gets, and when a winner is promoted.
//
// One test per template. Step 1 has a template per trade, so that is the same as per campaign there. Steps 2 and 3
// share one template across the trades; testing those per trade would split the few emails a day five ways.
//
// Nothing is stored. Every run works the state out again from outreach_send_log (what was sent, with its subject)
// and outreach_email_events (delivered and opened), so a winner drops back to 50/50 when the numbers no longer support it.
// If either can't be read in full, there is no winner and sending carries on at 50/50.
//
// Open tracking is imprecise: blocked images hide real opens and mail scanners fake some. It hits both subjects
// alike, so it can rank them, but an open rate here is not the share of people who read the email.
import { createHash } from 'node:crypto';
import type { Db } from '@/lib/automation';
import { normalizeMessageId } from '@/lib/brevo-events';
import { loadTemplate, subjectMatcher } from '@/lib/outreach-email';
import { ALL_TEMPLATES, stepOfTemplate, variantFor, type OutreachStep } from '@/lib/outreach-sequence';

export type Variant = 'a' | 'b';

/** Delivered emails each subject needs before any decision. */
export const MIN_DELIVERED = 100;
/** Opens the two subjects need together, so a handful of opens can't decide it. */
export const MIN_OPENS = 10;
/** How far apart the open rates must be, in standard errors, week by week. 1.96 is the usual 95% line. */
export const MIN_Z = 1.96;
/** After a promotion, this share of new emails still gets the other subject, so a wrong winner can be corrected. */
export const LOSER_SHARE = 0.2;
/** An email counts once it has had this long to be opened. */
export const SETTLE_MS = 2 * 86_400_000;
/** How far back sends are read. */
export const WINDOW_MS = 180 * 86_400_000;

const WEEK_MS = 7 * 86_400_000;
const PAGE = 1000;
/** Far past 180 days at any planned volume. Reaching it means the read is not complete. */
const MAX_PAGES = 100;

export interface VariantStats {
  delivered: number;
  opened: number;
}
export interface SubjectTest {
  template: string;
  a: VariantStats;
  b: VariantStats;
  /** The promoted subject, or null while the test is still running. */
  winner: Variant | null;
}
export interface SubjectState {
  /** Null when the numbers could not be read in full. */
  tests: SubjectTest[] | null;
  /** The subject a lead was already given for a step, keyed `lead|step`. A retry reuses it. */
  used: Map<string, Variant>;
}

/**
 * The clear winner by open rate, or null: too few emails, too few opens, a tie, or a gap that could be chance.
 *
 * The two subjects are compared inside each send week and the differences added up (Cochran-Mantel-Haenszel).
 * After a promotion most emails carry one subject, so adding all weeks together first would credit or blame that
 * subject for every change in open rates over time.
 */
export function decideWinner(weeks: Record<Variant, VariantStats>[]): Variant | null {
  const total = { delivered: { a: 0, b: 0 }, opened: 0 };
  let difference = 0;
  let variance = 0;
  for (const { a, b } of weeks) {
    total.delivered.a += a.delivered;
    total.delivered.b += b.delivered;
    const opened = a.opened + b.opened;
    total.opened += opened;
    const n = a.delivered + b.delivered;
    if (n < 2) continue;
    difference += a.opened - (a.delivered * opened) / n;
    variance += (a.delivered * b.delivered * opened * (n - opened)) / (n * n * (n - 1));
  }
  if (total.delivered.a < MIN_DELIVERED || total.delivered.b < MIN_DELIVERED || total.opened < MIN_OPENS || !(variance > 0)) return null;
  const z = difference / Math.sqrt(variance);
  return Math.abs(z) < MIN_Z ? null : z > 0 ? 'a' : 'b';
}

/**
 * The subject for a lead's step. With no winner it is the fixed 50/50 split. With one, the winner's half keeps it
 * and only part of the other half stays put, which leaves LOSER_SHARE of all leads on the other subject.
 */
export function assignVariant(email: string, step: OutreachStep, winner: Variant | null): Variant {
  const base = variantFor(email, step);
  if (!winner || base === winner) return base;
  // Not the hash variantFor splits on, or everyone in this half would roll the same way
  const roll = createHash('sha256').update(`${email.trim().toLowerCase()}|${step}`).digest().readUInt32BE(0) / 2 ** 32;
  return roll < LOSER_SHARE * 2 ? base : winner;
}

/** The subject to send: the one this lead was already given for the step, or a new assignment. */
export function subjectVariant(state: SubjectState, to: { leadId: string; email: string; step: OutreachStep; template: string }): Variant {
  const winner = state.tests?.find((t) => t.template === to.template)?.winner ?? null;
  return state.used.get(`${to.leadId}|${to.step}`) ?? assignVariant(to.email, to.step, winner);
}

export interface SendRow {
  lead_id: string;
  template: string;
  subject: string;
  outcome: string;
  consent_basis: string;
  provider_message_id: string | null;
  created_at: string;
}
export interface OpenEventRow {
  provider_message_id: string | null;
  event: string;
  proxy_open: boolean;
  is_test: boolean;
}

/** The state of every test from the raw rows. Pure. `sends` is oldest first. */
export function subjectState(sends: SendRow[], events: OpenEventRow[], now: Date): SubjectState & { tests: SubjectTest[] } {
  const matchers = new Map<string, (subject: string) => Variant | null>(ALL_TEMPLATES.map((name) => [name, subjectMatcher(loadTemplate(name))]));
  const delivered = new Set<string>();
  const opened = new Set<string>();
  for (const e of events) {
    const id = normalizeMessageId(e.provider_message_id);
    if (!id || e.is_test || e.proxy_open) continue;
    if (e.event === 'delivered') delivered.add(id);
    if (e.event === 'opened') opened.add(id);
  }

  const used = new Map<string, Variant>();
  const sent = new Map<string, { id: string | null; variant: Variant; at: number }[]>();
  for (const row of sends) {
    if (row.consent_basis === 'seed_test') continue;
    // A subject that is no longer in the template belongs to an earlier test, so it is not counted
    const variant = matchers.get(row.template)?.(row.subject ?? '');
    if (!variant) continue;
    used.set(`${row.lead_id}|${stepOfTemplate(row.template)}`, variant);
    if (row.outcome !== 'sent') continue;
    const list = sent.get(row.template) ?? [];
    list.push({ id: normalizeMessageId(row.provider_message_id), variant, at: Date.parse(row.created_at) });
    sent.set(row.template, list);
  }

  const tests = ALL_TEMPLATES.map((template): SubjectTest => {
    const empty = (): Record<Variant, VariantStats> => ({ a: { delivered: 0, opened: 0 }, b: { delivered: 0, opened: 0 } });
    const stats = empty();
    const weeks = new Map<number, Record<Variant, VariantStats>>();
    const rows = sent.get(template) ?? [];
    // Only from when both current subjects were in use, so a new subject is never judged against older weeks
    const first = (v: Variant) => Math.min(...rows.filter((r) => r.variant === v).map((r) => r.at));
    const since = Math.max(first('a'), first('b'));
    const seen = new Set<string>();
    for (const r of rows) {
      if (!r.id || seen.has(r.id) || !delivered.has(r.id) || !(r.at >= since && r.at <= now.getTime() - SETTLE_MS)) continue;
      seen.add(r.id);
      const key = Math.floor(r.at / WEEK_MS);
      const week = weeks.get(key) ?? empty();
      weeks.set(key, week);
      for (const s of [stats, week]) {
        s[r.variant].delivered++;
        if (opened.has(r.id)) s[r.variant].opened++;
      }
    }
    return { template, ...stats, winner: decideWinner([...weeks.values()]) };
  });
  return { tests, used };
}

type Page = PromiseLike<{ data: unknown; error: unknown }>;
/** Every page, or an error. Never part of the rows. */
async function readAll<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (let n = 0; n < MAX_PAGES; n++) {
    const { data, error } = await page(n * PAGE, (n + 1) * PAGE - 1);
    if (error || !Array.isArray(data)) throw new Error('a page could not be read');
    rows.push(...(data as T[]));
    if (data.length < PAGE) return rows;
  }
  throw new Error('too many rows to read');
}

/** Reads the state of every test. Never throws: whatever can't be read leaves `tests` null, which means 50/50. */
export async function loadSubjectState(admin: Db, now: Date): Promise<SubjectState> {
  const since = new Date(now.getTime() - WINDOW_MS).toISOString();
  let used: SubjectState['used'] = new Map();
  try {
    const sends = await readAll<SendRow>((from, to) =>
      admin.from('outreach_send_log').select('lead_id, template, subject, outcome, consent_basis, provider_message_id, created_at').gte('created_at', since).order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, to),
    );
    // Known before the events are read, so a retry keeps its subject even if they can't be
    used = subjectState(sends, [], now).used;
    const events = await readAll<OpenEventRow>((from, to) =>
      admin.from('outreach_email_events').select('provider_message_id, event, proxy_open, is_test').in('event', ['delivered', 'opened']).eq('proxy_open', false).eq('is_test', false).gte('occurred_at', since).order('occurred_at', { ascending: true }).order('id', { ascending: true }).range(from, to),
    );
    return subjectState(sends, events, now);
  } catch (err) {
    console.error('Subject test numbers could not be read; subjects stay at 50/50', err);
    return { tests: null, used };
  }
}

/** One report line per template: counts, open rates, and where the test stands. */
export function subjectTestRows(tests: SubjectTest[] | null): [string, string][] {
  if (!tests) return [['Status', 'could not be read; subjects stay at 50/50']];
  const show = (v: Variant, s: VariantStats) => `${v.toUpperCase()} ${s.opened}/${s.delivered} opened${s.delivered ? ` (${((s.opened / s.delivered) * 100).toFixed(1)}%)` : ''}`;
  return tests.map((t) => {
    const short = t.a.delivered < MIN_DELIVERED || t.b.delivered < MIN_DELIVERED;
    const status = t.winner
      ? `${t.winner.toUpperCase()} promoted, gets ${Math.round((1 - LOSER_SHARE) * 100)}% of new emails`
      : short
        ? `still testing 50/50, needs ${MIN_DELIVERED} delivered each`
        : 'still testing 50/50, no clear difference yet';
    return [t.template, `${show('a', t.a)}, ${show('b', t.b)}: ${status}`];
  });
}

// Reminders for a proposal the client was emailed and has not answered: one on day 2, one on day 5.
// This file decides when one may go out and what the contractor is shown about it. The job that
// sends them is app/api/cron/proposal-follow-ups. See docs/proposal-follow-ups.md.
import { timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FORMAT_LOCALE, addDaysToDateOnly, calendarDayInProvince, todayInProvince } from './format';
import { purposeHmac } from './portal';
import { provinceTimeZone } from './provinces';

export const REMINDER_DAYS = [2, 5] as const;
export type ReminderDay = (typeof REMINDER_DAYS)[number];
/** Reminders go out from 9:00 to 16:59 on the company's own clock. */
const FROM_HOUR = 9;
const TO_HOUR = 17;

export type StoppedReason = 'opted_out' | 'do_not_email' | 'no_link';
type Outcome = 'sent' | 'refused' | 'uncertain';

/** A row of proposal_follow_ups, without link_seed: no signed-in user may read that. */
export interface FollowUp {
  recipient: string;
  started_at: string;
  paused_at: string | null;
  stopped_reason: StoppedReason | null;
  day2_claimed_at: string | null;
  day2_outcome: Outcome | null;
  day5_claimed_at: string | null;
  day5_outcome: Outcome | null;
}
export const FOLLOW_UP_COLUMNS = 'recipient, started_at, paused_at, stopped_reason, day2_claimed_at, day2_outcome, day5_claimed_at, day5_outcome';

/** What the database says when the code is live before the database update: no table, function or column yet. */
const NOT_READY = new Set(['42P01', 'PGRST205', '42883', 'PGRST202', '42703', 'PGRST204']);
export const followUpsNotReady = (error: { code?: string } | null | undefined): boolean => NOT_READY.has(error?.code ?? '');

const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** Where a client's reply goes: the company's email, else the sign-in email of whoever pressed Email. Only an address lib/email.ts can use. */
export const replyAddress = (companyEmail: string | null | undefined, senderEmail: string | null | undefined): string | null =>
  [companyEmail, senderEmail].map((a) => (a ?? '').trim()).find((a) => PLAIN_ADDRESS.test(a)) ?? null;

/** The company's setting, or null when this database does not have it yet. Read on its own, so nothing else fails without it. */
export async function remindersEnabled(supabase: SupabaseClient, companyId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('companies').select('proposal_reminders').eq('id', companyId).maybeSingle();
  const value = (data as { proposal_reminders?: unknown } | null)?.proposal_reminders;
  return error || typeof value !== 'boolean' ? null : value;
}

// The stop link ---------------------------------------------------------------------------
// It names the company and the address rather than the proposal, so it still works after the proposal is deleted.

const stopToken = (companyId: string, email: string, secret: string) => purposeHmac(secret, 'stop-proposal-reminders', `${companyId}:${email.toLowerCase()}`);

export const stopRemindersPath = (companyId: string, email: string, token: string) =>
  `/api/email/stop-reminders?c=${encodeURIComponent(companyId)}&e=${encodeURIComponent(email.toLowerCase())}&t=${encodeURIComponent(token)}`;

export const stopRemindersUrl = (siteUrl: string, companyId: string, email: string, secret: string) =>
  `${siteUrl.replace(/\/$/, '')}${stopRemindersPath(companyId, email, stopToken(companyId, email, secret))}`;

export function verifyStopToken(companyId: string, email: string, token: string, secret: string): boolean {
  const expected = Buffer.from(stopToken(companyId, email, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// When --------------------------------------------------------------------------------------

/**
 * The next reminder and the day it goes out, or null when none is left. Day 0 is the company's own
 * calendar day when the proposal was emailed. Each reminder has its day and the day after; later than
 * that it is dropped, so a stalled job never turns into a late pile of email.
 */
export function nextReminder(f: Pick<FollowUp, 'started_at' | 'day2_claimed_at' | 'day5_claimed_at'>, province: string | null | undefined, now: Date): { day: ReminderDay; date: string; due: boolean } | null {
  const started = calendarDayInProvince(f.started_at, province);
  if (!started) return null;
  const today = todayInProvince(province, now);
  const hour = Number(new Intl.DateTimeFormat('en-CA', { timeZone: provinceTimeZone(province), hourCycle: 'h23', hour: '2-digit' }).format(now));
  for (const day of REMINDER_DAYS) {
    if (f[`day${day}_claimed_at`]) continue;
    for (const date of [addDaysToDateOnly(started, day)!, addDaysToDateOnly(started, day + 1)!]) {
      if (date > today || (date === today && hour < TO_HOUR)) return { day, date, due: date === today && hour >= FROM_HOUR };
    }
  }
  return null;
}

export type ReminderHold = 'closed' | StoppedReason | 'off' | 'lapsed' | 'paused';

export interface ReminderState {
  share: { expires_at: string; revoked_at: string | null; decided_at: string | null };
  proposal: { status: string; valid_until: string | null };
  company: { province: string | null; proposal_reminders: boolean | null };
  /** The company's trial or subscription lets it work (lib/context.ts subscriptionAllowsWrite). */
  canWrite: boolean;
}

/** Why no reminder may go out right now, or null. The job asks this before every email; the client link panel shows the same answer. */
export function reminderHold(f: Pick<FollowUp, 'paused_at' | 'stopped_reason'>, { share, proposal, company, canWrite }: ReminderState, now: Date): ReminderHold | null {
  const pricesEnded = !!proposal.valid_until && proposal.valid_until < todayInProvince(company.province, now);
  // Anything but Sent covers signed, declined, withdrawn, turned into a job and back to draft
  if (proposal.status !== 'Sent' || share.revoked_at || share.decided_at || !(new Date(share.expires_at) > now) || pricesEnded) return 'closed';
  if (f.stopped_reason) return f.stopped_reason;
  if (company.proposal_reminders !== true) return 'off';
  if (!canWrite) return 'lapsed';
  return f.paused_at ? 'paused' : null;
}

// What the contractor is shown ------------------------------------------------------------------

export interface FollowUpStatus {
  /** "Emailed Jan 1 · Opened Jan 2 · Reminder sent Jan 3 · Next reminder Jan 6" */
  line: string;
  /** Why nothing more will go out, when the panel does not already say. */
  note: string | null;
  action: 'pause' | 'resume' | null;
}

const HOLD_NOTES: Record<ReminderHold, string | null> = {
  // The panel already says signed, declined, expired or turned off
  closed: null,
  opted_out: 'The client asked for no more reminders from you, so none will go out.',
  do_not_email: 'This address is on the do-not-email list, so no reminders will go out.',
  no_link: 'Reminders stopped because the link could not be checked. Email the proposal again to restart them.',
  off: 'Reminders are turned off for your company, under Settings > Company.',
  lapsed: 'Reminders are on hold because your trial or subscription has ended.',
  paused: 'Reminders are paused for this proposal.',
};

const shortDay = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(FORMAT_LOCALE, { timeZone: 'UTC', month: 'short', day: 'numeric' });

export function followUpStatus(f: FollowUp, state: ReminderState & { share: { first_viewed_at: string | null } }, now: Date = new Date()): FollowUpStatus {
  const on = (stamp: string) => shortDay(calendarDayInProvince(stamp, state.company.province) ?? '');
  const parts = [`Emailed ${on(f.started_at)}`];
  if (state.share.first_viewed_at) parts.push(`Opened ${on(state.share.first_viewed_at)}`);
  for (const day of REMINDER_DAYS) {
    const at = f[`day${day}_claimed_at`];
    if (!at) continue;
    const outcome = f[`day${day}_outcome`];
    if (outcome === 'sent') parts.push(`Reminder sent ${on(at)}`);
    else parts.push(outcome === 'refused' ? `Reminder of ${on(at)} could not be sent` : `Reminder of ${on(at)} may not have arrived`);
  }

  const hold = reminderHold(f, state, now);
  const coming = nextReminder(f, state.company.province, now);
  // A reminder that falls after the prices or the link itself end never goes. A link ends at midnight, the first moment of the next day.
  const lastDay = [state.proposal.valid_until, calendarDayInProvince(new Date(Date.parse(state.share.expires_at) - 1).toISOString(), state.company.province)].filter(Boolean).sort()[0];
  const next = coming && lastDay && lastDay < coming.date ? null : coming;
  if (!hold && next) parts.push(`Next reminder ${shortDay(next.date)}`);
  return {
    line: parts.join(' · '),
    note: hold ? HOLD_NOTES[hold] : null,
    action: !next ? null : hold === 'paused' ? 'resume' : hold ? null : 'pause',
  };
}

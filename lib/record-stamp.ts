// When a safety record is signed or reopened the database writes down when, by whom, and the status
// that follows (public.guard_safety_record). This finishes the job for a record that came back without
// those, so no sign-off is ever kept without its time. A record the database stamped is left alone.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RecordConfig, RecordRow, RecordSignature } from './records';

export interface Signer {
  id: string;
  name: string | null;
}

/** The status the sign-offs on a record give it. */
export function statusFor(config: RecordConfig, signatures: readonly Pick<RecordSignature, 'slot'>[]): string {
  const last = signatures[signatures.length - 1]?.slot;
  return config.slots.find((s) => s.key === last)?.status ?? config.start;
}

/**
 * What is missing from a record just signed, or null when the database wrote it all. Only the sign-off
 * just made gets this time: an earlier one with none keeps none, because nobody knows when it was.
 */
export function missingStamp(config: RecordConfig, row: RecordRow, signed: { slot: string; name: string }, by: Signer, now: string): Record<string, unknown> | null {
  const mine = row.signatures.map((s) => s.slot === signed.slot && s.name === signed.name && !s.signed_at).lastIndexOf(true);
  if (mine < 0) return null;
  const signatures = row.signatures.map((s, i) => (i === mine ? { ...s, signed_at: now, user_id: by.id } : s));
  return {
    signatures,
    status: statusFor(config, signatures),
    ...(config.slug === 'tailgate-logs' && { attendees_count: signatures.filter((s) => s.slot === 'attendee').length }),
  };
}

/** What is missing from a record just reopened: its status, and the line of history saying who, why and which sign-offs. */
export function missingReopen(config: RecordConfig, before: RecordRow, row: RecordRow, by: Signer, reason: string, now: string): Record<string, unknown> | null {
  if ((row.reopen_log ?? []).length > (before.reopen_log ?? []).length) return null;
  const removed = before.signatures.slice(row.signatures.length).map(({ slot, name, signed_at }) => ({ slot, name, signed_at }));
  if (removed.length === 0) return null;
  return {
    status: statusFor(config, row.signatures),
    reopen_log: [...(before.reopen_log ?? []), { at: now, by: by.id, by_name: by.name, reason: reason.trim().slice(0, 1000), removed }],
    ...(config.slug === 'tailgate-logs' && { attendees_count: row.signatures.filter((s) => s.slot === 'attendee').length }),
  };
}

type Outcome = { row: RecordRow } | { error: unknown };

/**
 * Saves what is missing. Two people can sign a meeting at the same moment, so it only writes over the
 * version it read, and reads again when someone else got there first.
 */
export async function finishRecord(supabase: SupabaseClient, table: string, row: RecordRow, missing: (row: RecordRow) => Record<string, unknown> | null): Promise<Outcome> {
  let current = row;
  for (let attempt = 0; attempt < 4; attempt++) {
    const change = missing(current);
    if (!change) return { row: current };
    const { data, error } = await supabase.from(table).update(change).eq('id', current.id).eq('updated_at', current.updated_at as string).select().maybeSingle();
    if (error) return { error };
    if (data) return { row: data as RecordRow };
    const again = await supabase.from(table).select('*').eq('id', current.id).maybeSingle();
    if (again.error || !again.data) return { error: again.error ?? new Error('The record is gone') };
    current = again.data as RecordRow;
  }
  return { error: new Error('The record kept changing while its sign-off was being saved') };
}

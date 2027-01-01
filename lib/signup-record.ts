// Keeps where a new company came from. Saving never fails, and never holds up, the setup it is part of.
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { z } from 'zod';
import { AttributionSchema, sourceOnly, type Attribution } from '@/lib/attribution';
import { TABLE_MISSING } from '@/lib/growth-events';
import { isOperator } from '@/lib/operator';
import { HEARD_FROM, type HeardFrom } from '@/lib/signup-source';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { UTM_KEYS } from '@/lib/utm';

const TABLE = 'company_signup_sources';
/** Shorter than the new-company email may take, which runs beside it. */
export const SOURCE_SAVE_WAIT_MS = 1_500;

/** What onboarding sends with a new company. Anything unusable is dropped, never refused: setup must not fail over it. */
export const SignupSourceInput = z
  .object({
    attribution: AttributionSchema.optional(),
    sip_self: z.boolean().optional().catch(undefined),
    heard_from: z.enum(HEARD_FROM.map((h) => h.value) as [HeardFrom, ...HeardFrom[]]).optional().catch(undefined),
  })
  .optional()
  .catch(undefined);

export interface SignupRecord {
  attribution: Attribution;
  heard_from: HeardFrom | null;
  is_test: boolean;
}

const saysWhere = (a: Attribution) => Boolean(a.referrer || UTM_KEYS.some((key) => a[key]));

/**
 * The one copy to keep. What came with the login wins, because they may have confirmed their email on another device;
 * this browser's own record fills in when the login has nothing, or says nothing and this browser was sent here before that
 * visit. A later visit never replaces the first one. A browser that asks not to be tracked leaves only their answer.
 */
export function signupRecord(user: User, headers: Headers, input: z.infer<typeof SignupSourceInput>): SignupRecord {
  const login = sourceOnly(AttributionSchema.parse(user.user_metadata?.attribution ?? {}));
  const browser = sourceOnly(input?.attribution ?? {});
  const sentHere = Date.parse(browser.first_tagged_at ?? browser.first_seen ?? '');
  const fillsIn = !login.first_seen || (saysWhere(browser) && sentHere < Date.parse(login.first_seen));
  const untracked = headers.get('dnt') === '1' || headers.get('sec-gpc') === '1';
  return {
    attribution: untracked ? {} : saysWhere(login) || !fillsIn ? login : browser,
    heard_from: input?.heard_from ?? null,
    is_test: user.user_metadata?.sip_self === true || input?.sip_self === true || isOperator(user),
  };
}

/** Saves the record for a company just created. Never throws, and returns within SOURCE_SAVE_WAIT_MS whatever the database does. */
export async function saveSignupSource(companyId: unknown, record: SignupRecord): Promise<void> {
  if (typeof companyId !== 'string') return;
  const save = (async () => {
    const { error } = await createSupabaseAdminClient().from(TABLE).insert({ company_id: companyId, ...record });
    if (error && !TABLE_MISSING.has(error.code ?? '')) console.warn('Where a new company came from was not saved', error.code, error.message);
  })().catch((err) => console.warn('Where a new company came from was not saved', err instanceof Error ? err.message : err));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([save, new Promise((resolve) => (timer = setTimeout(resolve, SOURCE_SAVE_WAIT_MS)))]);
  clearTimeout(timer);
}

/** Marks a company as our own test, or back. `missing`: no such company. */
export async function markTest(admin: SupabaseClient, companyId: string, isTest: boolean): Promise<'ok' | 'missing' | 'no-table'> {
  const failed = (error: { code?: string; message: string }) => {
    if (TABLE_MISSING.has(error.code ?? '')) return 'no-table' as const;
    if (error.code === '23503') return 'missing' as const;
    throw new Error(error.message);
  };
  const { data, error } = await admin.from(TABLE).update({ is_test: isTest }).eq('company_id', companyId).select('company_id');
  if (error) return failed(error);
  if (data?.length) return 'ok';
  // A company from before this was kept has no row. Its first event goes in with the mark, or the new row would hide it.
  const { data: event, error: eventError } = await admin.from('growth_events').select('data').eq('key', `trial_started:${companyId}`).maybeSingle();
  if (eventError && !TABLE_MISSING.has(eventError.code ?? '')) throw new Error(eventError.message);
  const { error: addError } = await admin.from(TABLE).insert({ company_id: companyId, is_test: isTest, attribution: sourceOnly(AttributionSchema.parse(event?.data ?? {})) });
  return addError ? failed(addError) : 'ok';
}

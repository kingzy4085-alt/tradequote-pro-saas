// Who runs Scope Iron. The pages under /operator are for them alone: everyone else gets the same answer as for an
// address that doesn't exist. Those pages read across companies, so the service-role client is handed out here,
// after the check, and nowhere else under /operator.
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { notFound, redirect } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { env } from '@/lib/env';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** True for a signed-in user whose confirmed sign-in address is one of env.operatorLogins(). Being a company owner or admin gives nothing here. */
export function isOperator(user: Pick<User, 'email' | 'email_confirmed_at'> | null | undefined): boolean {
  const email = user?.email?.trim().toLowerCase();
  return Boolean(email && user?.email_confirmed_at && env.operatorLogins().includes(email));
}

/** The whole database for the operator, null for anyone else. `user` must come from supabase.auth.getUser(), never from the request. */
export function operatorDatabase(user: Pick<User, 'email' | 'email_confirmed_at'>): SupabaseClient | null {
  return isOperator(user) ? createSupabaseAdminClient() : null;
}

/** Call first in every page under /operator. Works for an operator who has no company of their own. */
export async function requireOperatorPage(): Promise<SupabaseClient> {
  const result = await getPageContext();
  if (result.status === 'signed-out') redirect('/login');
  return operatorDatabase(result.status === 'ok' ? result.ctx.user : result.user) ?? notFound();
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/lib/api';
import { operatorDatabase } from '@/lib/operator';
import { markTest } from '@/lib/signup-record';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const Body = z.object({ company_id: z.string().uuid(), is_test: z.boolean() });

/** Marks a trial as our own test, or back. For the operator only: anyone else gets the answer a wrong address gets. */
export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError(401, 'Sign in required');
  const admin = operatorDatabase(user);
  if (!admin) return jsonError(404, 'Not found');

  let parsed;
  try {
    parsed = Body.safeParse(await readJson(request, 1_000));
  } catch {
    return jsonError(400, 'Invalid request');
  }
  if (!parsed.success) return jsonError(400, 'Invalid request');

  try {
    const done = await markTest(admin, parsed.data.company_id, parsed.data.is_test);
    if (done === 'missing') return jsonError(404, 'That company is gone. Reload the page.');
    if (done === 'no-table') return jsonError(409, 'The database update for this page is still to be applied.');
  } catch (err) {
    console.error('A trial could not be marked as a test', err);
    return jsonError(500, 'Could not save that. Try again.');
  }
  return NextResponse.json({ ok: true });
}

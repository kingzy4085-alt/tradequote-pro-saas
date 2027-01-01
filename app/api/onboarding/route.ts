import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/lib/api';
import { notifyOperatorOfLead } from '@/lib/lead-notify';
import { PROVINCES } from '@/lib/provinces';
import { consumeUserRateLimit } from '@/lib/rate-limit';
import { saveSignupSource, signupRecord, SignupSourceInput } from '@/lib/signup-record';
import { describeSource } from '@/lib/signup-source';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const fullName = z.string().trim().min(1, 'Enter your name').max(120);
const Body = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    fullName,
    companyName: z.string().trim().min(1, 'Enter your company name').max(200),
    province: z.enum(PROVINCES.map((p) => p.code) as [string, ...string[]]),
    source: SignupSourceInput,
  }),
  z.object({ action: z.literal('accept'), fullName, token: z.string().regex(/^[a-f0-9]{64}$/) }),
]);

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError(401, 'Sign in required');

  let parsed;
  try {
    parsed = Body.safeParse(await readJson(request, 5_000));
  } catch {
    return jsonError(400, 'Invalid request');
  }
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  const body = parsed.data;

  if (!(await consumeUserRateLimit(supabase, 'onboarding'))) return jsonError(429, 'Too many attempts. Try again in an hour.');

  const { data, error } =
    body.action === 'create'
      ? await supabase.rpc('create_company', { p_name: body.companyName, p_province: body.province, p_full_name: body.fullName })
      : await supabase.rpc('accept_invitation', { p_token: body.token, p_full_name: body.fullName });

  if (error) {
    if (error.code === '23505') return jsonError(409, 'You already belong to a company.');
    if (error.code === 'P0002') return jsonError(404, 'That invitation has expired. Ask for a new one.');
    console.error('Onboarding failed', error);
    return jsonError(500, 'Could not finish setup. Try again.');
  }
  // A brand-new company is the signup the founder wants to hear about. Joining by invite is not. Neither call throws or waits long.
  if (body.action === 'create') {
    const source = signupRecord(user, request.headers, body.source);
    await Promise.all([
      saveSignupSource(data, source),
      notifyOperatorOfLead(
        { name: body.fullName, company: body.companyName, email: user.email ?? '(no email on the account)' },
        `A new company account was just created (${body.province}). ${describeSource(source)}`
      ),
    ]);
  }
  return NextResponse.json({ ok: true });
}


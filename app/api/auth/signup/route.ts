import { NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, readJson } from '@/lib/api';
import { env } from '@/lib/env';
import { checkRateLimit, clientIp, hashForLimit } from '@/lib/rate-limit';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const SignupBody = z.object({
  companyName: z.string().trim().min(1, 'Enter your company or trade name').max(200).optional(),
  company_name: z.string().trim().min(1).max(200).optional(),
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});

export async function POST(request: Request) {
  let parsed;
  try {
    parsed = SignupBody.safeParse(await readJson(request, 5_000));
  } catch {
    return jsonError(400, 'Invalid request body');
  }
  if (!parsed.success) {
    return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid signup details');
  }

  const companyName = (parsed.data.companyName ?? parsed.data.company_name ?? '').trim();
  if (!companyName) {
    return jsonError(400, 'Enter your company or trade name');
  }

  const email = parsed.data.email.toLowerCase();
  const admin = createSupabaseAdminClient();
  const ipKey = 'signup:ip:' + hashForLimit(clientIp(request));
  const emailKey = 'signup:email:' + hashForLimit(email);

  if (!(await checkRateLimit(admin, ipKey, 10, 3600))) {
    return jsonError(429, 'Too many signup attempts. Try again later.');
  }
  if (!(await checkRateLimit(admin, emailKey, 5, 3600))) {
    return jsonError(429, 'Too many signup attempts. Try again later.');
  }

  const supabase = await createSupabaseServerClient();
  const emailRedirectTo = `${env.siteUrl()}/auth/callback?next=/onboarding`;

  const { data, error } = await supabase.auth.signUp({
    email,
    password: parsed.data.password,
    options: {
      emailRedirectTo,
      data: {
        company_name: companyName,
      },
    },
  });

  if (error) {
    console.error('Signup failed', error);
    if (/already|registered|exists/i.test(error.message)) {
      return jsonError(409, 'An account with this email may already exist.');
    }
    return jsonError(400, 'Could not create your account.');
  }

  if (data.session) {
    return NextResponse.json({
      ok: true,
      needsConfirmation: false,
      redirectTo: '/onboarding',
    });
  }

  return NextResponse.json({
    ok: true,
    needsConfirmation: true,
    redirectTo: '/login',
  });
}

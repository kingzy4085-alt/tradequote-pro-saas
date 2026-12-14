import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { safeNext } from '@/lib/safe-redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const OTP_TYPES = new Set<string>(['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email']);
const NEEDS_PASSWORD = new Set<string>(['invite', 'recovery']);
const INVALID_LINK = 'That link is invalid or has expired. Sign in, or request a new link.';
const OTHER_BROWSER = 'That link has expired, was already used, or was opened in a different browser from the one that asked for it. Request a new link and open it in the same browser, or sign in.';

function destination(type: string | null, next: string): string {
  if (!type || !NEEDS_PASSWORD.has(type) || next.startsWith('/update-password')) return next;
  const after = next === '/' && type === 'invite' ? '/onboarding' : next;
  return after === '/' ? '/update-password' : `/update-password?next=${encodeURIComponent(after)}`;
}

async function applyCookiesAndRedirect(target: URL, status = 302): Promise<NextResponse> {
  const response = NextResponse.redirect(target, { status });
  const store = await cookies();
  for (const cookie of store.getAll()) {
    if (cookie.name.startsWith('sb-')) {
      response.cookies.set(cookie.name, cookie.value);
    }
  }
  return response;
}

function toLogin(origin: string, message = INVALID_LINK): NextResponse {
  const login = new URL('/login', origin);
  login.searchParams.set('error', message);
  return NextResponse.redirect(login, { status: 303 });
}

async function verifyTokenHash(tokenHash: string, type: string): Promise<boolean> {
  const { error } = await (await createSupabaseServerClient()).auth.verifyOtp({
    token_hash: tokenHash,
    type: type as EmailOtpType,
  });
  return !error;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  const next = safeNext(url.searchParams.get('next'));

  if (tokenHash && type && OTP_TYPES.has(type)) {
    if (type === 'recovery') {
      const confirm = new URL('/auth/confirm', url.origin);
      confirm.searchParams.set('token_hash', tokenHash);
      confirm.searchParams.set('type', type);
      if (next !== '/') confirm.searchParams.set('next', next);
      return NextResponse.redirect(confirm, { status: 303 });
    }
    if (await verifyTokenHash(tokenHash, type)) {
      return applyCookiesAndRedirect(new URL(destination(type, next), url.origin));
    }
    return toLogin(url.origin);
  }

  if (code) {
    const { error } = await (await createSupabaseServerClient()).auth.exchangeCodeForSession(code);
    if (!error) {
      const effectiveType = type ?? (next.startsWith('/update-password') ? 'recovery' : null);
      return applyCookiesAndRedirect(new URL(destination(effectiveType, next), url.origin));
    }
    return toLogin(url.origin, OTHER_BROWSER);
  }

  return toLogin(url.origin);
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return toLogin(url.origin);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return toLogin(url.origin);
  }
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' && value ? value : null;
  };
  const tokenHash = field('token_hash');
  const type = field('type');
  const next = safeNext(field('next'));

  if (!tokenHash || !type || !OTP_TYPES.has(type)) return toLogin(url.origin);
  if (!(await verifyTokenHash(tokenHash, type))) return toLogin(url.origin);
  return applyCookiesAndRedirect(new URL(destination(type, next), url.origin), 303);
}

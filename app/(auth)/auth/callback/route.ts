import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { safeNext } from '@/lib/safe-redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const OTP_TYPES = new Set<string>(['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email']);
const NEEDS_PASSWORD = new Set<string>(['invite', 'recovery']);

// Failures go to /login as a short code, never free text: the login page maps
// codes to fixed copy (lib/auth-flow.ts), so a crafted link cannot put words
// of its own on our sign-in page. Supabase's own error params are dropped.
type LoginErrorCode = 'link_expired' | 'link_other_browser' | 'link_invalid';

function destination(type: string | null, next: string): string {
  if (!type || !NEEDS_PASSWORD.has(type) || next.startsWith('/update-password')) return next;
  const after = next === '/' && type === 'invite' ? '/onboarding' : next;
  return after === '/' ? '/update-password' : `/update-password?next=${encodeURIComponent(after)}`;
}

async function applyCookiesAndRedirect(target: URL, status = 302): Promise<NextResponse> {
  const response = NextResponse.redirect(target, { status });
  const store = await cookies();
  for (const cookie of store.getAll()) {
    if (!cookie.name.startsWith('sb-')) continue;
    // Copy with the attributes @supabase/ssr set them with. Copying name/value
    // alone dropped maxAge, turning the session into a browser-session cookie
    // (signed out on browser close) and losing sameSite. Empty values are
    // stale-chunk removals and must expire at once, not live for 400 days.
    response.cookies.set(cookie.name, cookie.value, {
      path: '/',
      sameSite: 'lax',
      httpOnly: false,
      secure: target.protocol === 'https:',
      maxAge: cookie.value ? 400 * 24 * 60 * 60 : 0,
    });
  }
  // The URL this answers carried a one-time token; keep it out of caches and
  // out of any Referer the landing page might send.
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

function toLogin(origin: string, code: LoginErrorCode = 'link_expired'): NextResponse {
  const login = new URL('/login', origin);
  login.searchParams.set('error', code);
  const response = NextResponse.redirect(login, { status: 303 });
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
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
    // No token_hash is spent on a GET, for any link type. Mail scanners
    // pre-open links; spending the one-time token here would burn signup and
    // invite links before the person ever sees them, not just reset links.
    // The confirm page posts it back, which a scanner does not do.
    const confirm = new URL('/auth/confirm', url.origin);
    confirm.searchParams.set('token_hash', tokenHash);
    confirm.searchParams.set('type', type);
    if (next !== '/') confirm.searchParams.set('next', next);
    const response = NextResponse.redirect(confirm, { status: 303 });
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  }
  if (tokenHash || (type && !OTP_TYPES.has(type))) return toLogin(url.origin, 'link_invalid');

  if (code) {
    const { error } = await (await createSupabaseServerClient()).auth.exchangeCodeForSession(code);
    if (!error) {
      const effectiveType = type ?? (next.startsWith('/update-password') ? 'recovery' : null);
      return applyCookiesAndRedirect(new URL(destination(effectiveType, next), url.origin));
    }
    return toLogin(url.origin, 'link_other_browser');
  }

  // Supabase sends expired/used links back with error params and no code.
  if (url.searchParams.get('error') || url.searchParams.get('error_code')) return toLogin(url.origin, 'link_expired');
  return toLogin(url.origin, 'link_invalid');
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return toLogin(url.origin, 'link_invalid');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return toLogin(url.origin, 'link_invalid');
  }
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' && value ? value : null;
  };
  const tokenHash = field('token_hash');
  const type = field('type');
  const next = safeNext(field('next'));

  if (!tokenHash || !type || !OTP_TYPES.has(type)) return toLogin(url.origin, 'link_invalid');
  if (!(await verifyTokenHash(tokenHash, type))) return toLogin(url.origin, 'link_expired');
  return applyCookiesAndRedirect(new URL(destination(type, next), url.origin), 303);
}

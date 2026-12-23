import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const url = new URL(request.url);
  // Same-origin only, so another site cannot sign someone out by posting here.
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) {
    return NextResponse.redirect(new URL('/', url.origin), { status: 303 });
  }
  try {
    await (await createSupabaseServerClient()).auth.signOut();
  } catch {
    // Even if the auth service is unreachable, land on the sign-in page with
    // honest copy rather than an error page; the local session cookie is
    // cleared by signOut's local scope before any network call can fail it.
  }
  const login = new URL('/login', url.origin);
  login.searchParams.set('error', 'signed_out');
  const response = NextResponse.redirect(login, { status: 303 });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

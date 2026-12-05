import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  await (await createSupabaseServerClient()).auth.signOut();
  return NextResponse.redirect(new URL('/login', url.origin), { status: 303 });
}

'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';

type OAuthProvider = 'google' | 'facebook';

// One button for a social sign-in provider. The provider must be enabled in
// Supabase first; if it is not, Supabase answers with an error and the page
// shows the fallback line instead of sending the visitor anywhere. On success
// the browser leaves for the provider and returns through /auth/callback,
// which already exchanges the code and lands on `next`.
export function OAuthSignInButton({
  provider,
  name,
  label,
  next,
  disabled = false,
  guard,
  onError,
  onStart,
}: {
  provider: OAuthProvider;
  name: string;
  label: string;
  next: string;
  disabled?: boolean;
  guard?: () => string | null;
  onError: (message: string) => void;
  onStart?: () => void;
}) {
  const [starting, setStarting] = useState(false);
  const busy = useRef(false);

  async function start() {
    if (busy.current) return;
    const problem = guard?.() ?? null;
    if (problem) {
      onError(problem);
      return;
    }
    busy.current = true;
    setStarting(true);
    onError('');
    onStart?.();
    try {
      const { error } = await getSupabaseBrowserClient().auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) onError(`${name} sign-in could not start. Email and password still work below.`);
    } catch {
      onError(`${name} sign-in could not start. Email and password still work below.`);
    } finally {
      busy.current = false;
      setStarting(false);
    }
  }

  return (
    <Button type="button" variant="secondary" size="lg" className="w-full" disabled={disabled || starting} onClick={start}>
      {starting ? 'Opening…' : label}
    </Button>
  );
}

export function OAuthDivider({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3" aria-hidden="true">
      <span className="h-px flex-1 bg-slate-700" />
      <span className="text-xs text-slate-500">{text}</span>
      <span className="h-px flex-1 bg-slate-700" />
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useResendCooldown } from '@/components/auth-cooldown';
import { OAuthDivider, OAuthSignInButton } from '@/components/oauth-sign-in';
import { Alert, AuthCard, Button, Input, Label } from '@/components/ui';
import { authFailure, loginErrorCopy } from '@/lib/auth-flow';
import { safeNext } from '@/lib/safe-redirect';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';

const linkClass = 'text-amber-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // Only whitelisted codes become copy; free text in ?error= is never shown.
  const [error, setError] = useState(() => loginErrorCopy(params.get('error')));
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const busy = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const cooldown = useResendCooldown();

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const { error } = await getSupabaseBrowserClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        // One message for wrong password, unknown email, and unconfirmed
        // email alike, so this form cannot probe which emails have accounts.
        const failure = authFailure(error, 'signin');
        setError(failure.message);
        if (failure.retryLater) cooldown.start(failure.waitSeconds ?? undefined);
        return;
      }
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(authFailure(err as { name?: string }, 'signin').message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  async function resendConfirmation() {
    if (busy.current || cooldown.cooling) return;
    if (!email.trim()) {
      setError('Enter your email above first, then request a new confirmation link.');
      document.getElementById('email')?.focus();
      return;
    }
    busy.current = true;
    setResending(true);
    setError('');
    setNotice('');
    try {
      const { error } = await getSupabaseBrowserClient().auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding` },
      });
      if (error) {
        const failure = authFailure(error, 'resend');
        if (failure.retryLater) {
          setError(failure.message);
          cooldown.start(failure.waitSeconds ?? undefined);
          return;
        }
        // Anything else (already confirmed, no such account, …) gets the same
        // conditional wording as success, so it confirms nothing.
      }
      setNotice('If that email still needs confirming, a new confirmation link is on its way from auth@scopeiron.ca. If it is not in your inbox in 2 minutes, check Junk/Spam and mark it Not Junk - Outlook often files our first email there.');
      cooldown.start();
    } catch (err) {
      setError(authFailure(err as { name?: string }, 'resend').message);
    } finally {
      busy.current = false;
      setResending(false);
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back to the Command Center."
      footer={
        <>
          New to Scope Iron Pro?{' '}
          <Link href="/signup" className={linkClass}>
            Start a free 7-day trial
          </Link>
          {' · '}
          <Link href="/pricing" className={linkClass}>
            See plans
          </Link>
        </>
      }
    >
      <div className="mb-4 space-y-4">
        <OAuthSignInButton
          provider="google"
          name="Google"
          label="Continue with Google"
          next={next}
          disabled={loading || resending}
          onError={(message) => {
            setError(message);
            if (message) setNotice('');
          }}
        />
        <OAuthDivider text="or sign in with email" />
      </div>
      <form onSubmit={onSubmit} className="space-y-4">
        {next !== '/' && !error && (
          <Alert tone="info">
            Sign in to continue where you left off. If your session expired while you were working, anything you had not saved may need re-entering — check it
            after you sign in.
          </Alert>
        )}
        {error && (
          <div ref={errorRef} tabIndex={-1} className="outline-none">
            <Alert>{error}</Alert>
          </div>
        )}
        {notice && <Alert tone="success">{notice}</Alert>}
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            className="text-base"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <div className="flex justify-between items-baseline gap-3">
            <Label htmlFor="password">Password</Label>
            <Link href={next !== '/' ? `/reset-password?next=${encodeURIComponent(next)}` : '/reset-password'} className={`text-xs py-1 ${linkClass}`}>
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              className="text-base pr-20"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute inset-y-0 right-0 px-3 text-sm text-slate-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading || resending}>
          {loading ? 'Signing in...' : 'Sign In'}
        </Button>
        <Button type="button" variant="ghost" className="w-full" disabled={loading || resending || cooldown.cooling} onClick={resendConfirmation}>
          {resending
            ? 'Sending...'
            : cooldown.cooling
              ? `New confirmation link in ${cooldown.remaining}s`
              : 'Email me a new confirmation link'}
        </Button>
        <p className="text-center text-xs text-slate-500">
          Stuck? Email{' '}
          <a href="mailto:support@scopeiron.ca" className={linkClass}>
            support@scopeiron.ca
          </a>{' '}
          — written support, no calls needed.
        </p>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="p-8 text-center text-slate-300">Loading sign in…</p>}>
      <LoginForm />
    </Suspense>
  );
}

'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useResendCooldown } from '@/components/auth-cooldown';
import { Alert, AuthCard, Button, Input, Label } from '@/components/ui';
import { authFailure } from '@/lib/auth-flow';
import { safeNext } from '@/lib/safe-redirect';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';

const linkClass = 'text-amber-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500';

function ResetPasswordForm() {
  const params = useSearchParams();
  const after = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const cooldown = useResendCooldown();

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function send() {
    if (busy.current || cooldown.cooling) return;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      // Carry the original destination through the reset, so someone bounced
      // to sign-in mid-job lands back on that job after choosing a password.
      const target = after !== '/' ? `/update-password?next=${encodeURIComponent(after)}` : '/update-password';
      const { error } = await getSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(target)}`,
      });
      if (error) {
        const failure = authFailure(error, 'reset');
        // Rate limits and outages are reported as what they are — claiming a
        // link is on its way when none was sent strands people. Every other
        // refusal gets the same conditional wording as success, so the form
        // cannot be used to probe which emails have accounts.
        if (failure.retryLater) {
          setError(failure.message);
          cooldown.start(failure.waitSeconds ?? undefined);
          return;
        }
      }
      setSent(true);
      cooldown.start();
    } catch (err) {
      setError(authFailure(err as { name?: string }, 'reset').message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We will email you a one-time link to choose a new one."
      footer={
        <Link href="/login" className={linkClass}>
          ← Back to sign in
        </Link>
      }
    >
      {error && (
        <div ref={errorRef} tabIndex={-1} className="mb-4 outline-none">
          <Alert>{error}</Alert>
        </div>
      )}
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success">If an account exists for {email.trim()}, a reset link is on its way.</Alert>
          <p className="text-sm text-slate-300 font-medium text-white">
            We sent a confirmation link from auth@scopeiron.ca. If it&apos;s not in your inbox in 2 minutes, check Junk/Spam and mark it Not Junk - Outlook often files our first email there.
          </p>
          <p className="text-sm text-slate-300">
            It can take a few minutes — check spam. Links expire and work once, so use the newest email. If a link says it was opened in a different browser,
            request a fresh one on the device and browser you will open it in.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button variant="secondary" disabled={loading || cooldown.cooling} onClick={send}>
              {loading ? 'Sending...' : cooldown.cooling ? `Send again in ${cooldown.remaining}s` : 'Send again'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setSent(false);
                setError('');
              }}
            >
              Use a different email
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="space-y-4"
        >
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
          <Button type="submit" size="lg" className="w-full" disabled={loading || cooldown.cooling}>
            {loading ? 'Sending...' : cooldown.cooling ? `Try again in ${cooldown.remaining}s` : 'Send Reset Link'}
          </Button>
          <p className="text-center text-xs text-slate-500">
            No email after a few minutes? Check spam, then email{' '}
            <a href="mailto:support@scopeiron.ca" className={linkClass}>
              support@scopeiron.ca
            </a>
            .
          </p>
        </form>
      )}
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<p className="p-8 text-center text-slate-300">Loading password reset…</p>}>
      <ResetPasswordForm />
    </Suspense>
  );
}

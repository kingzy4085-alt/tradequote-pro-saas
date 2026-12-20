'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Alert, AuthCard, Button, Input, Label } from '@/components/ui';
import { PASSWORD_MIN_LENGTH, PASSWORD_RULE, authFailure, passwordProblem } from '@/lib/auth-flow';
import { safeNext } from '@/lib/safe-redirect';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';

const linkClass = 'text-amber-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500';

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [needsNewLink, setNeedsNewLink] = useState(false);
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const next = typeof window === 'undefined' ? '/' : safeNext(new URLSearchParams(window.location.search).get('next'));
  const resetHref = next !== '/' ? `/reset-password?next=${encodeURIComponent(next)}` : '/reset-password';

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  // A recovery/invite link signs you in first; without that session there is
  // nothing to update. Say so up front instead of after a failed save.
  useEffect(() => {
    let cancelled = false;
    getSupabaseBrowserClient()
      .auth.getSession()
      .then(({ data, error }) => {
        if (!cancelled && !error && !data.session) {
          setNeedsNewLink(true);
          setError('This link has expired or was already used, so there is no session to set a password on. Request a fresh reset link.');
        }
      })
      .catch(() => {
        // Network trouble is not proof the session is gone; let the save try.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError('The passwords do not match.');
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      const { error } = await getSupabaseBrowserClient().auth.updateUser({ password });
      if (error) {
        const failure = authFailure(error, 'update-password');
        setError(failure.message);
        setNeedsNewLink(failure.needsNewLink);
        return;
      }
      // Invited people carry on to accepting their invitation
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(authFailure(err as { name?: string }, 'update-password').message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Choose a new password" subtitle={PASSWORD_RULE}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div ref={errorRef} tabIndex={-1} className="outline-none">
            <Alert>{error}</Alert>
          </div>
        )}
        {needsNewLink && (
          <p className="text-center text-sm">
            <Link href={resetHref} className={linkClass}>
              Request a new reset link
            </Link>
            {' · '}
            <Link href="/login" className={linkClass}>
              Sign in
            </Link>
          </p>
        )}
        <div>
          <Label htmlFor="password">New Password</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={PASSWORD_MIN_LENGTH}
              aria-describedby="password-rule"
              className="text-base pr-20"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute inset-y-0 right-0 px-3 text-sm text-slate-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <p id="password-rule" className="text-xs text-slate-500 mt-1">
            {PASSWORD_RULE} A longer phrase you will remember beats a short clever one.
          </p>
        </div>
        <div>
          <Label htmlFor="confirm">Confirm Password</Label>
          <Input
            id="confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            aria-invalid={confirm.length > 0 && confirm !== password}
            className="text-base"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          {confirm.length > 0 && confirm !== password && (
            <p className="text-xs text-red-400 mt-1" role="alert">
              The passwords do not match yet.
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? 'Saving...' : 'Save Password'}
        </Button>
      </form>
    </AuthCard>
  );
}

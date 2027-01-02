'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useResendCooldown } from '@/components/auth-cooldown';
import { OAuthDivider, OAuthSignInButton } from '@/components/oauth-sign-in';
import { Alert, AuthCard, Button, Input, Label } from '@/components/ui';
import { firstTouch, lastTouch, noteAttribution, readAttribution } from '@/lib/attribution';
import { PASSWORD_MIN_LENGTH, PASSWORD_RULE, authFailure, passwordProblem } from '@/lib/auth-flow';
import { planPriceMonthly } from '@/lib/plan';
import { quoteFromParams, quoteName } from '@/lib/quote-link';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { arrival, track } from '@/lib/track';

const linkClass = 'text-amber-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500';

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [quote, setQuote] = useState('');
  const busy = useRef(false);
  // The first edit of the form counts once as signup_started. Counted, never sent; see lib/growth-events.ts.
  const started = useRef(false);
  const noteStarted = () => {
    if (started.current) return;
    started.current = true;
    track('signup_started');
  };
  const errorRef = useRef<HTMLDivElement>(null);
  const cooldown = useResendCooldown();

  // A quote built on the public site comes with the visitor. Kept in this browser for onboarding.
  useEffect(() => {
    // A link straight here (SMS, email signature, a social post) carries its campaign tags in this URL.
    // Note them the same way the marketing pages do, so the signup is not recorded as untagged.
    const { search, pathname, host } = window.location;
    const now = new Date().toISOString();
    noteAttribution(firstTouch(readAttribution(), { search, pathname, host, referrer: document.referrer, now }));
    noteAttribution(lastTouch({ search, pathname, now }));
    const linked = quoteFromParams(new URLSearchParams(window.location.search));
    if (linked) noteAttribution({ quote: window.location.search.slice(1) });
    const saved = linked ?? quoteFromParams(new URLSearchParams(readAttribution().quote ?? ''));
    if (saved) setQuote(quoteName(saved));
  }, []);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function showSent() {
    setSent(true);
    // The first email counts: "send it again" waits out the same pause we
    // ask for between resends, instead of inviting an instant double-send.
    cooldown.start();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (!agreed) return setError('Please accept the Terms and Privacy Policy.');
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      const { data, error } = await getSupabaseBrowserClient().auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`, data: arrival() },
      });
      if (error) {
        // An already-registered email gets the same check-your-email screen
        // as a new one. Naming it here would let anyone probe for accounts.
        if (error.code === 'user_already_exists' || error.code === 'email_exists') return showSent();
        const failure = authFailure(error, 'signup');
        setError(failure.message);
        if (failure.retryLater) cooldown.start(failure.waitSeconds ?? undefined);
        return;
      }
      // The auth service accepted the signup. Not proof of a new account (an address that is already
      // registered can get the same answer), so the trial is still counted from the companies row.
      track('signup_submitted');
      if (data.session) {
        router.replace('/onboarding');
        router.refresh();
      } else {
        // Also the path for Supabase's stand-in user for an existing email:
        // the wording below is conditional, so it never claims an email was
        // sent to an address that may already be confirmed.
        showSent();
      }
    } catch (err) {
      setError(authFailure(err as { name?: string }, 'signup').message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  async function resend() {
    if (busy.current || cooldown.cooling) return;
    busy.current = true;
    setLoading(true);
    setError('');
    setResent(false);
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
        // Other refusals keep the conditional wording: they must not reveal
        // whether this email is registered or already confirmed.
      }
      setResent(true);
      cooldown.start();
    } catch (err) {
      setError(authFailure(err as { name?: string }, 'resend').message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthCard
        title="Check your email"
        subtitle={`If ${email.trim()} can be registered, a confirmation link is on its way there.`}
        footer={
          <Link href="/login" className={linkClass}>
            Back to sign in
          </Link>
        }
      >
        <p className="text-sm text-slate-300">
          We sent a confirmation link from <span className="text-white font-medium">auth@scopeiron.ca</span>. If it&apos;s not in your inbox in 2 minutes, check Junk/Spam and mark it Not Junk - Outlook often files our first email there.
        </p>
        <p className="text-sm text-slate-300">
          Open the link to finish setting up your company. It can take a few minutes — check spam if you do not see it. If you already have an account with
          this email, sign in instead, or reset your password from the sign-in page.
        </p>
        {error && (
          <div ref={errorRef} tabIndex={-1} className="mt-4 outline-none">
            <Alert>{error}</Alert>
          </div>
        )}
        {resent && (
          <div className="mt-4">
            <Alert tone="success">If that email still needs confirming, another link is on its way.</Alert>
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-3 mt-6">
          <Button variant="secondary" disabled={loading || cooldown.cooling} onClick={resend}>
            {loading ? 'Sending...' : cooldown.cooling ? `Send it again in ${cooldown.remaining}s` : 'Send it again'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setSent(false);
              setError('');
              setResent(false);
            }}
          >
            Use a different email
          </Button>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Still nothing after a few minutes? Email{' '}
          <a href="mailto:support@scopeiron.ca" className={linkClass}>
            support@scopeiron.ca
          </a>
          .
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Start your free trial"
      subtitle={`7 days, full access, no credit card. Then ${planPriceMonthly()} for the whole crew if you subscribe.`}
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className={linkClass}>
            Sign in
          </Link>
          {' · '}
          <Link href="/pricing" className={linkClass}>
            See pricing
          </Link>
        </>
      }
    >
      <div className="mb-4 space-y-4">
        <OAuthSignInButton
          provider="google"
          name="Google"
          label="Continue with Google"
          next="/onboarding"
          disabled={loading}
          guard={() => (agreed ? null : 'Please accept the Terms and Privacy Policy.')}
          onError={setError}
          onStart={noteStarted}
        />
        <OAuthDivider text="or sign up with email" />
      </div>
      <form onSubmit={onSubmit} className="space-y-4">
        {quote && <Alert tone="success">Your {quote} quote comes with you.</Alert>}
        {error && (
          <div ref={errorRef} tabIndex={-1} className="outline-none">
            <Alert>{error}</Alert>
          </div>
        )}
        <p className="text-sm text-slate-400">Built for Canadian electrical, plumbing, HVAC, and general carpenter contractors.</p>
        <div>
          <Label htmlFor="email">Work Email</Label>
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
            onChange={(e) => {
              noteStarted();
              setEmail(e.target.value);
            }}
          />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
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
              onChange={(e) => {
                noteStarted();
                setPassword(e.target.value);
              }}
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
          <p id="password-rule" className="text-xs text-slate-500 mt-1">
            {PASSWORD_RULE} A longer phrase you will remember beats a short clever one.
          </p>
        </div>
        <label className="flex gap-3 items-start py-1 text-sm text-slate-300">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-amber-500" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            I agree to the{' '}
            <Link href="/legal/terms" className={linkClass}>
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link href="/legal/privacy" className={linkClass}>
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        <Button type="submit" size="lg" className="w-full" disabled={loading || cooldown.cooling}>
          {loading ? 'Creating account...' : cooldown.cooling ? `Try again in ${cooldown.remaining}s` : 'Create Account'}
        </Button>
      </form>
    </AuthCard>
  );
}

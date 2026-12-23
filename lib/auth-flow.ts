// Shared wording and rules for the sign-in / sign-up / recovery pages.
//
// Two rules run through everything here:
// 1. Never show Supabase's raw error message. It leaks internals ("Auth session
//    missing", provider wording) and, on sign-in/sign-up, whether an account
//    exists for an email. Every failure maps to fixed copy instead.
// 2. Never claim an email was sent when it may not have been. Rate limits and
//    network failures say so; success copy is conditional ("If an account
//    exists…") wherever confirming it would let someone probe for accounts.

export const SUPPORT_EMAIL = 'support@scopeiron.ca';

/** The one password rule, shown on the form and enforced before sending.
 *  supabase/config.toml minimum_password_length must match; the production
 *  Supabase dashboard setting must be checked by hand (it is not in git). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_RULE = `At least ${PASSWORD_MIN_LENGTH} characters.`;

export function passwordProblem(password: string): string | null {
  return password.length < PASSWORD_MIN_LENGTH ? `Use at least ${PASSWORD_MIN_LENGTH} characters for your password.` : null;
}

/** Client-side pause between "send it again" requests. This is our own
 *  throttle, labelled as such; the server can still refuse sooner/later and
 *  that refusal is reported honestly (see rate-limit copy below). */
export const RESEND_COOLDOWN_SECONDS = 60;

export function cooldownRemaining(untilMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((untilMs - nowMs) / 1000));
}

export type AuthContext = 'signin' | 'signup' | 'resend' | 'reset' | 'update-password';

export interface AuthFailure {
  message: string;
  /** True when waiting and retrying is the fix (rate limit / outage). */
  retryLater: boolean;
  /** Seconds the server asked us to wait, when it said. */
  waitSeconds: number | null;
  /** True when the recovery session is gone and a fresh link is the fix. */
  needsNewLink: boolean;
}

type AuthErrorLike = { code?: string; message?: string; status?: number; name?: string } | null | undefined;

const WAIT_PATTERN = /after (\d{1,6}) seconds?/i;

export function serverWaitSeconds(error: AuthErrorLike): number | null {
  const match = error?.message?.match(WAIT_PATTERN);
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) : null;
}

function isRateLimit(error: AuthErrorLike): boolean {
  return (
    error?.status === 429 ||
    error?.code === 'over_request_rate_limit' ||
    error?.code === 'over_email_send_rate_limit' ||
    error?.code === 'over_sms_send_rate_limit'
  );
}

function isNetworkOrOutage(error: AuthErrorLike): boolean {
  return (
    error?.name === 'AuthRetryableFetchError' ||
    error?.name === 'TypeError' ||
    (typeof error?.status === 'number' && error.status >= 500) ||
    error?.code === 'unexpected_failure' ||
    error?.code === 'request_timeout'
  );
}

const failure = (message: string, extra: Partial<AuthFailure> = {}): AuthFailure => ({
  message,
  retryLater: false,
  waitSeconds: null,
  needsNewLink: false,
  ...extra,
});

/**
 * Maps a Supabase Auth error (or a thrown fetch error) to fixed copy.
 * `error` may be the `{ error }` result or a caught exception.
 */
export function authFailure(error: AuthErrorLike, context: AuthContext): AuthFailure {
  if (isRateLimit(error)) {
    const wait = serverWaitSeconds(error);
    return failure(
      wait
        ? `Too many requests. Wait about ${wait} second${wait === 1 ? '' : 's'}, then try again. Nothing was sent just now.`
        : 'Too many requests right now. Wait a minute, then try again. Nothing was sent just now.',
      { retryLater: true, waitSeconds: wait }
    );
  }
  if (isNetworkOrOutage(error)) {
    return failure('We could not reach the sign-in service. Check your connection and try again — nothing was changed.', {
      retryLater: true,
    });
  }

  const code = error?.code ?? '';
  const message = error?.message ?? '';

  switch (context) {
    case 'signin':
      // Wrong password, unknown email, and unconfirmed email all read the
      // same, so the form cannot be used to probe which emails have accounts.
      // The page always offers a fresh confirmation link and a reset link,
      // so nobody is left at a dead end by the vagueness.
      return failure('Email or password is incorrect. If you just signed up, use the confirmation link in your email first.');
    case 'signup':
      if (code === 'weak_password' || /password.*(weak|short|at least)/i.test(message)) {
        return failure(`That password is too weak. ${PASSWORD_RULE} A longer phrase works well.`);
      }
      if (code === 'email_address_invalid' || code === 'validation_failed') {
        return failure('That email address does not look valid. Check it and try again.');
      }
      if (code === 'signup_disabled' || code === 'email_provider_disabled') {
        return failure(`Sign-ups are paused right now. Email ${SUPPORT_EMAIL} and we will help in writing.`);
      }
      // user_already_exists / email_exists deliberately fall through to the
      // generic copy: confirming the account exists would enumerate emails.
      return failure(`We could not create the account. Try again, or email ${SUPPORT_EMAIL} if it keeps happening.`);
    case 'resend':
    case 'reset':
      // Callers treat most errors here as the conditional success state; this
      // copy is only for failures we report, and it confirms nothing about
      // whether the account exists.
      return failure('We could not send that email just now. Wait a minute and try again.');
    case 'update-password':
      if (code === 'weak_password' || /password.*(weak|short|at least)/i.test(message)) {
        return failure(`That password is too weak. ${PASSWORD_RULE} A longer phrase works well.`);
      }
      if (code === 'same_password') {
        return failure('That is the same as your current password. Choose a different one.');
      }
      if (
        code === 'session_not_found' ||
        code === 'session_expired' ||
        code === 'refresh_token_not_found' ||
        /auth session missing|session.*(missing|expired|not found)/i.test(message)
      ) {
        return failure('This link has expired or was already used, so the new password was not saved. Request a fresh reset link.', {
          needsNewLink: true,
        });
      }
      return failure(`We could not save the new password. Try again, or email ${SUPPORT_EMAIL} if it keeps happening.`);
  }
}

/** True when a sign-up result is Supabase's enumeration-safe stand-in for an
 *  already-registered email: a user with no identities and no session. The
 *  page must not claim a confirmation email was sent in that case. */
export function signupLooksLikeExistingAccount(data: {
  user?: { identities?: unknown[] | null } | null;
  session?: unknown;
} | null | undefined): boolean {
  return Boolean(data?.user && !data.session && Array.isArray(data.user.identities) && data.user.identities.length === 0);
}

// --- Login ?error= codes -----------------------------------------------------
// The callback redirects here with a short code, never free text, so a crafted
// /login?error=… link cannot put words (a fake phone number, say) on our page.

export const LOGIN_ERROR_COPY: Record<string, string> = {
  link_expired: 'That link is invalid, has expired, or was already used. Sign in, or request a new link below.',
  link_other_browser:
    'That link has expired, was already used, or was opened in a different browser from the one that asked for it. Request a new link and open it in the same browser, or sign in.',
  link_invalid: 'That link is incomplete. Sign in, or request a new link below.',
  signed_out: 'You are signed out.',
};

export function loginErrorCopy(code: string | null | undefined): string {
  return (code && LOGIN_ERROR_COPY[code]) || '';
}

// --- Email-link confirm interstitial ----------------------------------------
// Every token_hash email link stops on a confirm page first, so a mail
// scanner pre-opening the link cannot spend the one-time token.

export const CONFIRM_TYPES: Record<string, { title: string; subtitle: string; button: string }> = {
  recovery: { title: 'Reset your password', subtitle: 'Press continue to choose a new password.', button: 'Continue' },
  invite: { title: 'Accept your invitation', subtitle: 'Press continue to choose a password and join your company.', button: 'Continue' },
  email: { title: 'Confirm your email', subtitle: 'Press continue to confirm this email and finish setting up.', button: 'Confirm email' },
  signup: { title: 'Confirm your email', subtitle: 'Press continue to confirm this email and finish setting up.', button: 'Confirm email' },
  magiclink: { title: 'Sign in', subtitle: 'Press continue to sign in.', button: 'Sign in' },
  email_change: { title: 'Confirm your new email', subtitle: 'Press continue to confirm this email address.', button: 'Confirm email' },
};

export function confirmCopy(type: string | null | undefined) {
  return (type && CONFIRM_TYPES[type]) || null;
}

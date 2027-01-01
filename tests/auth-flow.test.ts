// Auth / account-recovery wording and guards. Supabase is faked throughout:
// no email is sent and no real account is touched.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  jar: [] as { name: string; value: string }[],
  verifyError: null as unknown,
  signOut: vi.fn(async () => ({ error: null })),
}));

vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => mocks.jar }) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      verifyOtp: async () => ({ error: mocks.verifyError }),
      exchangeCodeForSession: async () => ({ error: mocks.verifyError }),
      signOut: mocks.signOut,
    },
  }),
  createSupabaseAdminClient: () => ({}),
}));

import { GET as callbackGet, POST as callbackPost } from '@/app/(auth)/auth/callback/route';
import { POST as signout } from '@/app/(auth)/auth/signout/route';
import {
  PASSWORD_MIN_LENGTH,
  authFailure,
  confirmCopy,
  cooldownRemaining,
  loginErrorCopy,
  passwordProblem,
  serverWaitSeconds,
  signupLooksLikeExistingAccount,
} from '@/lib/auth-flow';
import { safeNext } from '@/lib/safe-redirect';
import { planPriceMonthly } from '@/lib/plan';

const read = (path: string) => readFileSync(path, 'utf8');
const AUTH_PAGES = [
  'app/(auth)/login/page.tsx',
  'app/(auth)/signup/page.tsx',
  'app/(auth)/reset-password/page.tsx',
  'app/(auth)/auth/confirm/page.tsx',
  'app/(setup)/update-password/page.tsx',
];

describe('error mapping never enumerates accounts or leaks internals', () => {
  it('sign-in reads the same for wrong password, unknown email, and unconfirmed email', () => {
    const messages = [
      { code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 },
      { code: 'email_not_confirmed', message: 'Email not confirmed', status: 400 },
      { code: 'user_not_found', message: 'User not found', status: 400 },
    ].map((e) => authFailure(e, 'signin').message);
    expect(new Set(messages).size).toBe(1);
    expect(messages[0]).not.toMatch(/not confirmed|not found/i);
  });

  it('sign-up does not confirm an email is already registered', () => {
    for (const code of ['user_already_exists', 'email_exists']) {
      const { message } = authFailure({ code, message: 'User already registered', status: 422 }, 'signup');
      expect(message).not.toMatch(/already|registered|exists/i);
    }
    expect(signupLooksLikeExistingAccount({ user: { identities: [] }, session: null })).toBe(true);
    expect(signupLooksLikeExistingAccount({ user: { identities: [{}] }, session: null })).toBe(false);
    expect(signupLooksLikeExistingAccount({ user: { identities: [] }, session: {} })).toBe(false);
  });

  it('rate limits are honest that nothing was sent, with the server wait when given', () => {
    const named = authFailure(
      { code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 42 seconds.', status: 429 },
      'reset'
    );
    expect(named.retryLater).toBe(true);
    expect(named.waitSeconds).toBe(42);
    expect(named.message).toMatch(/42 seconds/);
    expect(named.message).toMatch(/Nothing was sent/);
    expect(named.message).not.toMatch(/security purposes/i);

    const unnamed = authFailure({ code: 'over_request_rate_limit', message: 'Request rate limit reached', status: 429 }, 'signin');
    expect(unnamed.retryLater).toBe(true);
    expect(unnamed.message).toMatch(/Too many requests/);
    expect(serverWaitSeconds({ message: 'after 99999 seconds' })).toBe(3600);
    expect(serverWaitSeconds({ message: 'no wait here' })).toBeNull();
  });

  it('network and outage failures do not blame the password', () => {
    for (const e of [{ name: 'AuthRetryableFetchError' }, { name: 'TypeError', message: 'fetch failed' }, { status: 503, message: 'upstream' }]) {
      const { message, retryLater } = authFailure(e, 'signin');
      expect(retryLater).toBe(true);
      expect(message).not.toMatch(/password is incorrect|fetch failed|upstream/i);
    }
  });

  it('update-password distinguishes weak, same, and gone-session without internals', () => {
    expect(authFailure({ code: 'weak_password', message: 'Password is too weak' }, 'update-password').message).toMatch(/too weak/);
    expect(authFailure({ code: 'same_password', message: 'New password should be different' }, 'update-password').message).toMatch(/same as your current/);
    const gone = authFailure({ message: 'Auth session missing!' }, 'update-password');
    expect(gone.needsNewLink).toBe(true);
    expect(gone.message).toMatch(/not saved/);
    expect(gone.message).not.toMatch(/auth session/i);
  });

  it('login ?error= only ever renders whitelisted copy', () => {
    expect(loginErrorCopy('link_expired')).toMatch(/expired/);
    expect(loginErrorCopy('link_other_browser')).toMatch(/same browser/);
    // A crafted link cannot put its own words (or a fake phone number) on the page.
    expect(loginErrorCopy('Call 1-800-555-0100 now')).toBe('');
    expect(loginErrorCopy('<script>alert(1)</script>')).toBe('');
    expect(loginErrorCopy(null)).toBe('');
  });
});

describe('password rule shown is the rule enforced', () => {
  it('client minimum matches supabase/config.toml', () => {
    expect(passwordProblem('x'.repeat(PASSWORD_MIN_LENGTH - 1))).toMatch(new RegExp(`${PASSWORD_MIN_LENGTH} characters`));
    expect(passwordProblem('x'.repeat(PASSWORD_MIN_LENGTH))).toBeNull();
    const config = read('supabase/config.toml');
    expect(config).toContain(`minimum_password_length = ${PASSWORD_MIN_LENGTH}`);
  });

  it('cooldown math counts down and never goes negative', () => {
    expect(cooldownRemaining(61_000, 1_000)).toBe(60);
    expect(cooldownRemaining(1_500, 1_000)).toBe(1);
    expect(cooldownRemaining(0, 5_000)).toBe(0);
  });
});

describe('safeNext refuses auth loops and encoded protocol-relative paths', () => {
  it.each(['/login', '/login?next=/estimates', '/signup', '/reset-password', '/auth/callback?code=x', '/auth/confirm', '/auth/signout', '/%2fevil.com', '/%5cevil.com'])(
    'refuses %s',
    (value) => expect(safeNext(value)).toBe('/')
  );
  it('keeps real destinations, including the password page', () => {
    expect(safeNext('/estimates/123')).toBe('/estimates/123');
    expect(safeNext('/update-password?next=%2Festimates')).toBe('/update-password?next=%2Festimates');
    expect(safeNext('/onboarding')).toBe('/onboarding');
  });
});

describe('every email link is scanner-proof, not just recovery', () => {
  it.each(['recovery', 'invite', 'email', 'signup', 'magiclink', 'email_change'])('%s stops at the confirm page on GET', async (type) => {
    mocks.verifyError = null;
    const res = await callbackGet(new Request(`https://app.test/auth/callback?token_hash=abc&type=${type}&next=/onboarding`));
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://app.test/auth/confirm?token_hash=abc&type=${type}&next=%2Fonboarding`);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(confirmCopy(type)).not.toBeNull();
  });

  it('unknown types and missing tokens land on login with a code, not reflected text', async () => {
    for (const query of ['token_hash=abc&type=admin', 'type=recovery', 'error=access_denied&error_description=Call+me']) {
      const res = await callbackGet(new Request(`https://app.test/auth/callback?${query}`));
      const location = res.headers.get('location') ?? '';
      expect(location).toMatch(/^https:\/\/app\.test\/login\?error=link_(expired|invalid)$/);
      expect(location).not.toMatch(/Call|access_denied/);
    }
  });

  it('a spent token on POST reports link_expired, and session cookies keep their attributes', async () => {
    mocks.jar = [
      { name: 'sb-abcd-auth-token', value: 'session-value' },
      { name: 'sb-abcd-auth-token.1', value: '' },
      { name: 'other', value: 'keep-out' },
    ];
    mocks.verifyError = null;
    const ok = await callbackPost(
      new Request('https://app.test/auth/callback', {
        method: 'POST',
        headers: { origin: 'https://app.test', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token_hash: 'abc', type: 'email', next: '/onboarding' }).toString(),
      })
    );
    expect(ok.headers.get('location')).toBe('https://app.test/onboarding');
    const cookies = ok.headers.get('set-cookie') ?? '';
    // 400 days, lax, path=/ — copying name/value alone made this a
    // browser-session cookie and signed people out on browser close.
    expect(cookies).toContain('sb-abcd-auth-token=session-value');
    expect(cookies).toMatch(/Max-Age=34560000/i);
    expect(cookies).toMatch(/SameSite=lax/i);
    expect(cookies).toMatch(/sb-abcd-auth-token\.1=/);
    expect(cookies).toMatch(/Max-Age=0/i);
    expect(cookies).not.toContain('other=');

    mocks.verifyError = { code: 'otp_expired', message: 'Email link is invalid or has expired' };
    const spent = await callbackPost(
      new Request('https://app.test/auth/callback', {
        method: 'POST',
        headers: { origin: 'https://app.test', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token_hash: 'abc', type: 'recovery' }).toString(),
      })
    );
    expect(spent.headers.get('location')).toBe('https://app.test/login?error=link_expired');
    mocks.verifyError = null;
    mocks.jar = [];
  });
});

describe('sign-out is same-origin only', () => {
  it('refuses a cross-site post without signing out', async () => {
    mocks.signOut.mockClear();
    const res = await signout(new Request('https://app.test/auth/signout', { method: 'POST', headers: { origin: 'https://evil.example' } }));
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(res.headers.get('location')).toBe('https://app.test/');
  });

  it('signs out same-origin and lands on login with the signed_out code', async () => {
    mocks.signOut.mockClear();
    const res = await signout(new Request('https://app.test/auth/signout', { method: 'POST', headers: { origin: 'https://app.test' } }));
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(res.headers.get('location')).toBe('https://app.test/login?error=signed_out');
  });
});

describe('auth pages: copy truth and no raw provider errors', () => {
  it('no page renders error.message or reflects ?error= text', () => {
    for (const page of AUTH_PAGES) {
      const source = read(page);
      expect(source, page).not.toMatch(/setError\(error\.message\)/);
      expect(source, page).not.toMatch(/params\.get\('error'\) \?\?/);
    }
    expect(read('app/(auth)/login/page.tsx')).toContain('loginErrorCopy');
  });

  it('signup states the trial truth: 7 days, no card, $299 CAD after, four trades, never plus tax', () => {
    const signup = read('app/(auth)/signup/page.tsx');
    expect(signup).toContain('7 days, full access, no credit card');
    expect(signup).toContain('Then ${planPriceMonthly()} for the whole crew if you subscribe.');
    expect(planPriceMonthly()).toBe('$299 CAD a month');
    expect(signup).toMatch(/electrical, plumbing, HVAC, and general carpenter/);
    for (const page of AUTH_PAGES) expect(read(page), page).not.toMatch(/plus tax/i);
  });

  it('resend uses auth.resend (Brevo SMTP behind it) with a visible cooldown on every send path', () => {
    for (const page of ['app/(auth)/login/page.tsx', 'app/(auth)/signup/page.tsx', 'app/(auth)/reset-password/page.tsx']) {
      const source = read(page);
      expect(source, page).toContain('useResendCooldown');
      expect(source, page).toMatch(/in \$\{cooldown\.remaining\}s/);
    }
    expect(read('app/(auth)/login/page.tsx')).toContain('auth.resend');
    expect(read('app/(auth)/signup/page.tsx')).toContain('auth.resend');
  });

  it('support is the public written address only, and inputs are phone-friendly', () => {
    for (const page of AUTH_PAGES) {
      const source = read(page);
      expect(source, page).not.toMatch(/tel:|\b1-\d{3}-\d{3}-\d{4}\b/);
      if (source.includes('<Input')) expect(source, page).toContain('text-base');
    }
    expect(read('app/(auth)/login/page.tsx')).toContain('support@scopeiron.ca');
  });
});

import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { MemoryRateLimiter, checkPublicBurst } from '@/lib/api-guard';
import { isTransientAuthError } from '@/lib/supabase/auth-error';

// Best-effort flood shedding for the unauthenticated write endpoints, per
// server instance. The database limiter in each route stays authoritative;
// these ceilings sit far above it (see lib/api-guard.ts). No paid service.
const publicBurst = new MemoryRateLimiter();

// Reachable without signing in. Everything else requires a session.
const PUBLIC_PATHS = [
  '/login',
  '/signup',
  '/reset-password',
  '/auth/',
  '/legal/',
  '/api/stripe/webhook',
  '/pricing',
  '/about',
  '/electrical',
  '/plumbing',
  '/hvac',
  '/general-carpenter',
  '/support',
  '/founding',
  '/welcome',
  // The paid-ad landing page: one offer, one action (start the trial)
  '/start',
  '/demo',
  '/tools',
  '/tools/',
  '/free-calculators',
  '/free-calculators/',
  '/opengraph-image',
  '/api/leads',
  '/api/leads/breakdown',
  '/api/events',
  '/api/health',
  '/api/cron/',
  '/api/email/unsubscribe',
  // A client turning off one contractor's proposal reminders: the link is signed (see lib/proposal-follow-ups.ts)
  '/api/email/stop-reminders',
  // Brevo's delivery/engagement webhook: carries its own secret (see lib/brevo-events.ts)
  '/api/email/brevo-webhook',
  // Inbound reply relay (Brevo Inbound Parsing / n8n mailbox trigger): same secret, see lib/inbound-reply.ts
  '/api/email/inbound-reply',
  // One price per item and region for the public calculators: no supplier names, no company data
  '/api/tools/vendor-prices',
  // The client portal: the link's token is the credential (see lib/portal.ts)
  '/portal/',
  '/api/portal/',
  '/robots.txt',
  '/sitemap.xml',
];

// These carry their own authentication (or none) and never read a session, so
// they must keep working even when Supabase is unset or down. The price list is also cached
// for everyone, so it must never carry a visitor's session cookies.
const NO_SESSION_PATHS = ['/api/health', '/api/events', '/api/tools/vendor-prices','/api/stripe/webhook', '/api/email/brevo-webhook', '/api/email/inbound-reply', '/robots.txt', '/sitemap.xml'];

// The public marketing site. These pages never read a session, so they render even when
// Supabase is unset or down and the site can be deployed on its own.
const MARKETING_PATHS = ['/welcome', '/start', '/demo', '/tools', '/free-calculators', '/pricing', '/about', '/electrical', '/plumbing', '/hvac', '/general-carpenter', '/support', '/founding', '/opengraph-image'];

export function isMarketingPath(pathname: string): boolean {
  return MARKETING_PATHS.includes(pathname) || pathname.startsWith('/tools/') || pathname.startsWith('/free-calculators/') || pathname.startsWith('/demo/');
}

/** Shows the landing page at the root URL, keeping any session cookies just rotated on `from`. */
function landingRewrite(request: NextRequest, from?: NextResponse): NextResponse {
  const landing = request.nextUrl.clone();
  landing.pathname = '/welcome';
  const rewrite = NextResponse.rewrite(landing);
  if (from) for (const cookie of from.cookies.getAll()) rewrite.cookies.set(cookie);
  return rewrite;
}

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => (p.endsWith('/') ? pathname.startsWith(p) : pathname === p));
}

/** Sends a redirect that keeps any session cookies just rotated on `from`. */
function redirectWithCookies(to: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(to);
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export async function middleware(request: NextRequest) {
  // The app has no next/image. Next 14's optimizer has unpatched RCE advisories,
  // so it is closed here rather than left reachable.
  if (request.nextUrl.pathname.startsWith('/_next/image')) return new NextResponse('Not found', { status: 404 });
  const burst = checkPublicBurst(publicBurst, { pathname: request.nextUrl.pathname, method: request.method, headers: request.headers });
  if (burst && !burst.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Try again in a minute.' },
      { status: 429, headers: { 'Retry-After': String(burst.retryAfterSeconds), 'Cache-Control': 'no-store' } },
    );
  }
  if (NO_SESSION_PATHS.includes(request.nextUrl.pathname)) return NextResponse.next();
  if (isMarketingPath(request.nextUrl.pathname)) return NextResponse.next();

  // A visitor with no session cookie at all is signed out: show the landing page without waiting on Supabase
  const hasSessionCookie = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));
  if (request.nextUrl.pathname === '/' && !hasSessionCookie) return landingRewrite(request);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    if (request.nextUrl.pathname === '/') return landingRewrite(request);
    return new NextResponse('Scope Iron Pro is not configured: set the Supabase variables from .env.example.', { status: 500 });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookies: { name: string; value: string; options: CookieOptions }[]) {
        // A session spans several chunk cookies, and stale chunks arrive here as
        // removals. Apply the whole batch at once so none of them is lost.
        for (const { name, value } of cookies) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
      },
    },
  });

  // Refreshes an expiring session and validates it with Supabase Auth
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  // Auth being unreachable doesn't mean signed out. Pages and routes re-check the
  // session themselves and show a proper error instead of bouncing people to login.
  if (!user && isTransientAuthError(error)) return response;

  const { pathname, search } = request.nextUrl;
  if (!user && pathname === '/') {
    // A signed-out visitor to the root is most likely a prospect: the URL stays /
    return landingRewrite(request, response);
  }
  if (!user && !isPublicPath(pathname)) {
    if (pathname.startsWith('/api/')) {
      const denied = NextResponse.json({ error: 'Sign in required' }, { status: 401 });
      for (const cookie of response.cookies.getAll()) denied.cookies.set(cookie);
      return denied;
    }
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    login.search = `?next=${encodeURIComponent(pathname + search)}`;
    return redirectWithCookies(login, response);
  }
  if (user && (pathname === '/login' || pathname === '/signup')) {
    const home = request.nextUrl.clone();
    home.pathname = '/';
    home.search = '';
    return redirectWithCookies(home, response);
  }

  return response;
}

export const config = {
  // Skip static assets, the PWA files and Next internals. Videos only from the top folder, so nothing under /api is let past
  matcher: ['/((?!_next/static|favicon.ico|icons/|icon.png|apple-icon.png|manifest.webmanifest|sw.js|[^/]+\\.mp4$|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)'],
};

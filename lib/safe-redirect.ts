const PLACEHOLDER_ORIGIN = 'https://scopeiron.invalid';

// Auth pages are never a post-sign-in destination: next=/login (or a nested
// ?next= chain through one) only loops a signed-in person back at the form.
const AUTH_PATHS = new Set(['/login', '/signup', '/reset-password', '/auth/callback', '/auth/confirm', '/auth/signout']);

/**
 * Only allow same-site relative paths, so `?next=` can't send users to another site.
 * URL parsers strip tabs and newlines and treat backslashes as slashes, so `/\t/evil.com`
 * can become `//evil.com`. Anything with those characters is refused outright, and what
 * remains must still parse to this site. Encoded slashes/backslashes right after the
 * leading slash (`/%2fevil.com`) are refused too: some downstream hop may decode them
 * into a protocol-relative URL even though this parser does not.
 */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f\\]/.test(next)) return fallback;
  if (/^\/%(2f|5c)/i.test(next)) return fallback;
  const pathname = next.split(/[?#]/, 1)[0].replace(/\/$/, '') || '/';
  if (AUTH_PATHS.has(pathname)) return fallback;
  try {
    if (new URL(next, PLACEHOLDER_ORIGIN).origin !== PLACEHOLDER_ORIGIN) return fallback;
  } catch {
    return fallback;
  }
  return next;
}

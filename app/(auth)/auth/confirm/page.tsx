import type { Metadata } from 'next';
import Link from 'next/link';
import { Alert, AuthCard, Button } from '@/components/ui';
import { confirmCopy } from '@/lib/auth-flow';
import { safeNext } from '@/lib/safe-redirect';

// The URL carries a one-time token: keep it out of indexes and Referers. `strict-origin` sends only
// the site name. Not `no-referrer`: with it, browsers post the form as `Origin: null` and the callback refuses it.
export const metadata: Metadata = { title: 'Confirm', robots: { index: false, follow: false }, referrer: 'strict-origin' };

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Params> }) {
  const resolvedSearchParams = await searchParams;
  const tokenHash = one(resolvedSearchParams.token_hash);
  const type = one(resolvedSearchParams.type);
  const next = safeNext(one(resolvedSearchParams.next), '');
  const copy = confirmCopy(type);

  const footer = (
    <Link href="/login" className="inline-block py-2 text-amber-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">
      ← Back to sign in
    </Link>
  );

  if (!tokenHash || !copy) {
    return (
      <AuthCard title="That link is incomplete" footer={footer}>
        <Alert>That link is missing part of its address, so it cannot be used. Request a new one, or sign in if you already have a password.</Alert>
        <div className="mt-4 flex flex-col gap-1 text-center">
          <Link href="/reset-password" className="py-2 text-amber-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">
            Request a new reset link
          </Link>
          <Link href="/login" className="py-2 text-amber-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">
            Sign in
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={copy.title} subtitle={copy.subtitle} footer={footer}>
      {/* A real form post, not a link: mail scanners follow GETs and would
          spend the one-time token before the person arrives. */}
      <form method="post" action="/auth/callback" className="space-y-4">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={next} />
        <Button type="submit" size="lg" className="w-full">
          {copy.button}
        </Button>
      </form>
      <p className="mt-4 text-sm text-slate-400">
        This link works once. If it has expired or was already used, you will be sent to sign in, where you can request a new one.
      </p>
    </AuthCard>
  );
}

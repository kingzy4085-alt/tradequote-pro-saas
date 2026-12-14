import type { Metadata } from 'next';
import Link from 'next/link';
import { Alert, AuthCard, Button } from '@/components/ui';
import { safeNext } from '@/lib/safe-redirect';

export const metadata: Metadata = { title: 'Reset your password', robots: { index: false, follow: false }, referrer: 'no-referrer' };

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Params> }) {
  const resolvedSearchParams = await searchParams;
  const tokenHash = one(resolvedSearchParams.token_hash);
  const type = one(resolvedSearchParams.type);
  const next = safeNext(one(resolvedSearchParams.next), '');

  const footer = (
    <Link href="/login" className="text-amber-400 hover:underline">
      ← Back to sign in
    </Link>
  );

  if (!tokenHash || type !== 'recovery') {
    return (
      <AuthCard title="Reset your password" footer={footer}>
        <Alert>That link is incomplete. Request a new one.</Alert>
        <Link href="/reset-password" className="mt-4 block text-center text-amber-400 hover:underline">
          Request a new reset link
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Reset your password" subtitle="Press continue to choose a new password." footer={footer}>
      <form method="post" action="/auth/callback" className="space-y-4">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={next} />
        <Button type="submit" size="lg" className="w-full">
          Continue
        </Button>
      </form>
    </AuthCard>
  );
}

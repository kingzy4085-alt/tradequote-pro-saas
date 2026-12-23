'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { SupportLine, useSupportEmail } from '@/components/support-contact';
import { Button, ButtonLink } from '@/components/ui';
import { reportClientError } from '@/lib/error-report';

// One Sentry event per error object, however many times the boundary re-renders (StrictMode
// double-invokes effects in development, and the global boundary used to report a second time).
const captured = new WeakSet<object>();

export interface ErrorViewProps {
  error: Error & { digest?: string };
  reset: () => void;
  /** Where the second button goes. Null hides it (a portal visitor has no Command Center). */
  homeHref?: string | null;
  homeLabel?: string;
  /** Plain-English next step for this part of the app, when the default does not fit. */
  body?: string;
}

/**
 * The body of every error boundary: says what happened, offers a retry and a way out, and says who
 * to ask. Each error is reported once — to Sentry (scrubbed, and only when a DSN is set) and to
 * /api/client-errors — without waiting for an answer. The raw error message is never shown: it can
 * carry database detail or someone else's data, so the screen shows the reference instead.
 */
export default function ErrorView({ error, reset, homeHref = '/', homeLabel = 'Back to Command Center', body }: ErrorViewProps) {
  const supportEmail = useSupportEmail();

  useEffect(() => {
    console.error(error);
    reportClientError(error);
    if (!captured.has(error)) {
      captured.add(error);
      Sentry.captureException(error);
    }
  }, [error]);

  return (
    <div className="max-w-md text-center" role="alert">
      <p className="text-sm font-bold uppercase tracking-wider text-amber-400">Scope Iron Pro</p>
      <h1 className="mt-3 text-3xl font-bold text-white">Something went wrong</h1>
      <p className="mt-3 text-slate-400">{body ?? "We couldn't load this page. Your saved work is safe. Try again, and if it keeps happening, give it a few minutes."}</p>
      {error.digest && <p className="mt-3 text-xs text-slate-500">{`Reference: ${error.digest}`}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        {homeHref && (
          <ButtonLink href={homeHref} variant="secondary">
            {homeLabel}
          </ButtonLink>
        )}
      </div>
      <SupportLine email={supportEmail} lead="Still not working?" subject={error.digest ? `Scope Iron Pro error, reference ${error.digest}` : 'Scope Iron Pro error'} />
    </div>
  );
}

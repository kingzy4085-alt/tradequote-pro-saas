'use client';

import ErrorView from '@/components/error-view';

// A customer opening a shared portal link has no account and no Command Center, so there is no
// home button — just a retry and who to ask. The link itself is never reported (lib/error-report.ts
// takes the token out of the path, and Sentry events are scrubbed the same way).
export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex-1 flex items-center justify-center bg-slate-950 p-6">
      <ErrorView
        error={error}
        reset={reset}
        homeHref={null}
        body="We couldn't load this page. Nothing was changed. Try again, and if it keeps happening, ask the company that sent you this link to send it again."
      />
    </main>
  );
}

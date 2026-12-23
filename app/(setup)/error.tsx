'use client';

import ErrorView from '@/components/error-view';

// Company setup and password update, before the app shell exists. The way out is back to setup,
// not into an app the account cannot open yet.
export default function SetupError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex-1 flex items-center justify-center bg-slate-950 p-6">
      <ErrorView
        error={error}
        reset={reset}
        homeHref="/onboarding"
        homeLabel="Back to setup"
        body="We couldn't load this page. Your account is safe and nothing was changed. Try again, and if it keeps happening, give it a few minutes."
      />
    </main>
  );
}

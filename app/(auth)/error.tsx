'use client';

import ErrorView from '@/components/error-view';

// Sign-in, sign-up and password reset: a failure here must not send someone to a Command Center
// they cannot open yet, and must not lose the way back to the form.
export default function AuthError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex-1 flex items-center justify-center bg-slate-950 p-6">
      <ErrorView
        error={error}
        reset={reset}
        homeHref="/login"
        homeLabel="Back to sign in"
        body="We couldn't load this page. Nothing you entered was sent. Try again, and if it keeps happening, give it a few minutes."
      />
    </main>
  );
}

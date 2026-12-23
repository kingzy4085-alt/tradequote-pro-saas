'use client';

import ErrorView from '@/components/error-view';

// Print views (estimates, invoices, proposals) open outside the app shell. A failure here should
// say the document is safe and offer a retry, not a blank page in a print window.
export default function PrintError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex-1 flex items-center justify-center bg-slate-950 p-6">
      <ErrorView
        error={error}
        reset={reset}
        body="We couldn't prepare this document. The record itself is safe and unchanged. Try again, and if it keeps happening, give it a few minutes."
      />
    </main>
  );
}

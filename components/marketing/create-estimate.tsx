'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button } from '@/components/ui';
import type { QuoteChoice } from '@/lib/quote-link';

/** Turns the quote on screen into a draft estimate. The server works the prices out again from the choices. */
export default function CreateEstimate({ quote }: { quote: QuoteChoice }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/starter-estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quote }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Could not create the estimate. Try again.');
      router.push(`/estimates/${json.data.id}`);
    } catch (e) {
      setBusy(false);
      setError(e instanceof TypeError ? 'Network error. Check your connection and try again.' : (e as Error).message);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {error && <Alert>{error}</Alert>}
      <Button size="lg" className="w-full" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create an estimate from this'}</Button>
    </div>
  );
}

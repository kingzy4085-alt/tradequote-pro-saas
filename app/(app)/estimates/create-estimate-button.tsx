'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';

export default function CreateEstimateButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/estimates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'New Estimate' }),
        cache: 'no-store',
      });
      const json = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.push('/login');
        return;
      }
      if (!response.ok) throw new Error(json.error ?? 'Could not create the estimate.');
      router.push(`/estimates/${json.data.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create the estimate.');
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button onClick={create} disabled={busy}>{busy ? 'Creating…' : '+ New Estimate'}</Button>
      {error && <span role="alert" className="text-sm text-red-300">{error}</span>}
    </span>
  );
}

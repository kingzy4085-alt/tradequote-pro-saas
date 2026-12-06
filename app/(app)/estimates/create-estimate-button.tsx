'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Select } from '@/components/ui';

type ClientOption = { id: string; name?: string | null; title?: string | null; address?: string | null };

export default function CreateEstimateButton() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [customerId, setCustomerId] = useState('');

  useEffect(() => {
    setMounted(true);
    let active = true;
    fetch('/api/modules/customers', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const rows = Array.isArray(json.data) ? (json.data as ClientOption[]) : [];
        setClients(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const selectOptions = useMemo(
    () =>
      clients.map((c) => ({
        value: c.id,
        label: (c.name ?? c.title ?? '').trim() || c.id,
      })),
    [clients]
  );

  async function create() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/estimates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'New Estimate',
          customer_id: customerId || null,
        }),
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

  const hasClients = mounted && selectOptions.length > 0;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Select
        aria-label="Client for new estimate"
        value={mounted ? customerId : ''}
        onChange={(e) => setCustomerId(e.target.value)}
        disabled={busy || !hasClients}
        placeholder={hasClients ? 'Select client (optional)' : 'No clients yet'}
        options={mounted ? selectOptions : []}
      />
      <Button onClick={create} disabled={busy}>{busy ? 'Creating' + '…' : '+ New Estimate'}</Button>
      {error && <span role="alert" className="w-full text-right text-sm text-red-300">{error}</span>}
    </div>
  );
}

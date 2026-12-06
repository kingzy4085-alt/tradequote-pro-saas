'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Select } from '@/components/ui';

type ClientOption = { id: string; name?: string | null; title?: string | null };

export default function CreateEstimateButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [customerId, setCustomerId] = useState('');

  useEffect(() => {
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

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Select
        aria-label="Client for new estimate"
        value={customerId}
        onChange={(e) => setCustomerId(e.target.value)}
        disabled={busy || clients.length === 0}
      >
        <option value="">{clients.length > 0 ? "Select client (optional)" : "No clients yet"}</option>
        {clients.map((c) => {
          const label = (c.name ?? c.title ?? '').trim() || c.id;
          return (
            <option key={c.id} value={c.id}>
              {label}
            </option>
          );
        })}
      </Select>
      <Button onClick={create} disabled={busy}>{busy ? 'Creating...' : '+ New Estimate'}</Button>
      {error && <span role="alert" className="w-full text-right text-sm text-red-300">{error}</span>}
    </div>
  );
}
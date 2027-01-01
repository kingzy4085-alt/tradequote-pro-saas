'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, FieldError } from '@/components/ui';

/** Takes one of our own test companies out of the counts, or puts a real one back. */
export default function MarkTest({ companyId, company, isTest }: { companyId: string; company: string; isTest: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState('');

  async function save() {
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/operator/signups', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_id: companyId, is_test: !isTest }),
      });
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? 'Could not save that. Try again.');
      startRefresh(() => router.refresh());
    } catch {
      setError('Network error - check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  const label = isTest ? 'Count as a real trial' : 'Mark as our test';
  return (
    <div>
      <Button variant="secondary" size="sm" disabled={saving || refreshing} onClick={save} aria-label={`${label}: ${company}`}>
        {saving || refreshing ? 'Saving...' : label}
      </Button>
      <FieldError message={error} />
    </div>
  );
}

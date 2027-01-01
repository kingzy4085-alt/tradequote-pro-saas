'use client';

import { useState } from 'react';
import { Alert, Button } from '@/components/ui';
import { isStripeBillingUrl } from '@/lib/billing-url';

export default function BillingActions({ canSubscribe, hasCustomer, subscribeLabel = 'Subscribe' }: { canSubscribe: boolean; hasCustomer: boolean; subscribeLabel?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [alreadySubscribed, setAlreadySubscribed] = useState(false);

  async function go(path: string): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(path, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (res.ok && isStripeBillingUrl(json.url)) {
        window.location.href = json.url;
        return;
      }
      if (res.ok && json.url) {
        setBusy(false);
        setError('Billing returned an unexpected link. Try again, or write to support@scopeiron.ca.');
        return;
      }
      // Stripe already has a subscription for this company: say so, and offer the portal instead of a second one
      if (json.portal) setAlreadySubscribed(true);
      setBusy(false);
      setError(json.error ?? 'Something went wrong');
    } catch {
      setBusy(false);
      setError('Network error. Check your connection and try again.');
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        {canSubscribe && !alreadySubscribed && (
          <Button size="lg" disabled={busy} onClick={() => go('/api/billing/checkout')}>
            {busy ? 'Opening...' : subscribeLabel}
          </Button>
        )}
        {(hasCustomer || alreadySubscribed) && (
          <Button size="lg" variant="secondary" disabled={busy} onClick={() => go('/api/billing/portal')}>
            Manage Billing & Invoices
          </Button>
        )}
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Alert, Label, Panel, Select } from '@/components/ui';
import { CORE_TRADES, type CoreTrade } from '@/lib/core-trades';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';

/** Saved with the person's own sign-in, so everyone in a mixed shop can pick their own. */
export default function MainTrade({ initial }: { initial: CoreTrade | null }) {
  const [trade, setTrade] = useState<CoreTrade | ''>(initial ?? '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  async function save(next: CoreTrade) {
    const before = trade;
    setTrade(next);
    setBusy(true);
    setStatus(null);
    let failed = true;
    try {
      failed = !!(await getSupabaseBrowserClient().auth.updateUser({ data: { trade: next } })).error;
    } catch {
      // Network trouble: reported below
    }
    setBusy(false);
    if (failed) setTrade(before);
    setStatus(failed ? { tone: 'error', text: 'Could not save your trade. Check your connection and try again.' } : { tone: 'success', text: 'Trade saved.' });
  }

  return (
    <Panel title="Your main trade" description="Calculators and estimates open on this trade for you. You can still use the others." className="mb-6 max-w-4xl">
      <div className="max-w-sm">
        <Label htmlFor="main-trade">Trade</Label>
        <Select id="main-trade" value={trade} disabled={busy} onChange={(e) => save(e.target.value as CoreTrade)} options={[...(trade ? [] : [{ value: '', label: 'Choose a trade' }]), ...CORE_TRADES.map((t) => ({ value: t.id, label: t.name }))]} />
      </div>
      {status && <div className="mt-3"><Alert tone={status.tone}>{status.text}</Alert></div>}
    </Panel>
  );
}

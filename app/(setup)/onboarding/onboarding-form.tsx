'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Alert, AuthCard, Button, Input, Label, Select } from '@/components/ui';
import { noteAttribution, readAttribution, type Attribution } from '@/lib/attribution';
import { getRegion } from '@/lib/costbook';
import { PROVINCES } from '@/lib/provinces';
import { quoteFromParams, quoteName, type QuoteChoice } from '@/lib/quote-link';
import { ROLE_LABEL, isRole } from '@/lib/roles';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { TRADES, isTrade, type TradeId } from '@/lib/starter-estimate';

interface Invitation {
  token: string;
  name: string;
  role: string;
}

/** `signupAttribution` is what was saved with the account, for someone who confirmed their email on another device. */
export default function OnboardingForm({ email, invitations, signupAttribution = {} }: { email: string; invitations: Invitation[]; signupAttribution?: Attribution }) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [province, setProvince] = useState('SK');
  const [trade, setTrade] = useState<TradeId>('electrical');
  const [quote, setQuote] = useState<QuoteChoice | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Start on the trade, province and quote they were working on
  useEffect(() => {
    const seen = { ...signupAttribution, ...readAttribution() };
    if (isTrade(seen.trade)) setTrade(seen.trade);
    const built = quoteFromParams(new URLSearchParams(seen.quote ?? ''));
    setQuote(built);
    const where = built ? getRegion(built.region).province : seen.province;
    if (PROVINCES.some((p) => p.code === where)) setProvince(where!);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Opens on a priced estimate. If that can't be made, the company still exists, so go to the dashboard. */
  async function firstEstimate(): Promise<string> {
    try {
      const res = await fetch('/api/starter-estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(quote ? { quote } : { trade }),
      });
      const json = await res.json();
      if (!res.ok) return '/';
      noteAttribution({ quote: undefined });
      return `/estimates/${json.data.id}`;
    } catch {
      return '/';
    }
  }

  async function submit(body: Record<string, string>) {
    if (!fullName.trim()) return setError('Enter your name.');
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, fullName }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return setError(json.error ?? 'Something went wrong. Try again.');
    // Opens the calculators and estimates on their trade. Setup is done either way
    if (body.action === 'create') await getSupabaseBrowserClient().auth.updateUser({ data: { trade } }).catch(() => {});
    router.replace(body.action === 'create' ? await firstEstimate() : '/');
    router.refresh();
    } catch {
      setError('Network error - check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Set up your company"
      subtitle={`Signed in as ${email}`}
      footer={
        <form action="/auth/signout" method="post">
          Wrong email? An invitation only shows on the address it was sent to.{' '}
          <button type="submit" className="inline-flex items-center min-h-[48px] text-amber-400 hover:underline">
            Sign out
          </button>
        </form>
      }
    >
      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}
        <div>
          <Label htmlFor="fullName">Your Name</Label>
          <Input id="fullName" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Jordan Smith" />
        </div>

        {invitations.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">You've been invited</p>
            {invitations.map((inv) => (
              <div key={inv.token} className="flex items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl p-4">
                <div>
                  <p className="font-medium text-white">{inv.name}</p>
                  <p className="text-xs text-slate-400">as {isRole(inv.role) ? ROLE_LABEL[inv.role] : inv.role}</p>
                </div>
                <Button disabled={loading} onClick={() => submit({ action: 'accept', token: inv.token })}>
                  Join
                </Button>
              </div>
            ))}
            <p className="text-xs text-slate-500 text-center">— or start your own company —</p>
          </div>
        )}

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit({ action: 'create', companyName, province, trade });
          }}
        >
          <div>
            <Label htmlFor="companyName">Company Name</Label>
            <Input id="companyName" required value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Prairie Industrial Electric Ltd." />
          </div>
          <div>
            <Label htmlFor="trade">Main Trade</Label>
            <Select id="trade" value={trade} onChange={(e) => setTrade(e.target.value as TradeId)} options={TRADES.map((t) => ({ value: t.id, label: t.name }))} />
          </div>
          <div>
            <Label htmlFor="province">Province / Territory</Label>
            <Select id="province" value={province} onChange={(e) => setProvince(e.target.value)} options={PROVINCES.map((p) => ({ value: p.code, label: `${p.code} — ${p.name}` }))} />
            <p className="text-xs text-slate-500 mt-1">Sets your sales tax, a typical labour rate for your trade, and your local time. Change them any time in Company settings.</p>
          </div>
          <p className="text-sm text-slate-300">{quote ? `Your ${quoteName(quote)} quote opens next as an estimate.` : 'A sample job for your trade opens next, already priced. Change anything or delete it.'}</p>
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? 'Setting up...' : 'Create Company & Start Trial'}
          </Button>
        </form>
      </div>
    </AuthCard>
  );
}

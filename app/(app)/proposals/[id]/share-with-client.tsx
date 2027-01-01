'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Input, Label, Panel } from '@/components/ui';
import { formatLocalDate } from '@/lib/format';
import type { ShareRow, ShareStatus } from '@/lib/portal';
import type { FollowUpStatus } from '@/lib/proposal-follow-ups';

const day = (stamp: string | null | undefined) => (stamp ? formatLocalDate(stamp) : '');

function describe(status: ShareStatus, share: ShareRow | null): string {
  switch (status) {
    case 'live':
      return `A client link is live until ${day(share?.expires_at)}. The client has not opened it yet.`;
    case 'viewed':
      return `The client first opened the link on ${day(share?.first_viewed_at)}. It is live until ${day(share?.expires_at)}.`;
    case 'accepted':
      return `Accepted and signed by ${share?.signer_name ?? 'the client'} on ${day(share?.decided_at)}.`;
    case 'declined':
      return `Declined by the client on ${day(share?.decided_at)}${share?.decline_reason ? `: “${share.decline_reason}”` : '.'}`;
    case 'expired':
      return `The client link expired on ${day(share?.expires_at)}.`;
    case 'revoked':
      return 'The client link was turned off.';
    default:
      return 'Send the client a link to read this proposal and accept or decline it online, with no account.';
  }
}

const companySettings = (
  <Link href="/settings/company" className="font-medium text-amber-300 underline underline-offset-4">
    Settings &gt; Company
  </Link>
);

/** Makes, shows and turns off the client's link to this proposal, and reports what the client did with it. */
export default function ShareWithClient({
  proposalId,
  status,
  clientEmail,
  replyTo,
  reminders,
  canWrite,
  markSent,
}: {
  proposalId: string;
  status: string;
  clientEmail: string;
  /** Where the client's reply to our email lands. */
  replyTo: string | null;
  /** The company's reminder setting, or null when reminders are not available here. */
  reminders: boolean | null;
  canWrite: boolean;
  markSent: () => Promise<void>;
}) {
  const router = useRouter();
  const [state, setState] = useState<{ status: ShareStatus; share: ShareRow | null; follow_up?: FollowUpStatus | null } | null>(null);
  const [url, setUrl] = useState('');
  const [email, setEmail] = useState(clientEmail);
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/proposals/${proposalId}/share`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Could not load the client link');
      setState(json.data);
    } catch (err) {
      setError(err instanceof TypeError ? 'Network error. The client link could not be loaded.' : err instanceof Error ? err.message : 'Could not load the client link');
    }
  }, [proposalId]);

  // Reloads when the proposal's status changes: saving it as Draft closes the link, and the client's answer changes the status
  useEffect(() => {
    void load();
  }, [load, status]);

  async function call(method: 'POST' | 'DELETE', to?: string) {
    setBusy(to ? 'EMAIL' : method);
    setError('');
    setSentTo('');
    setCopied(false);
    try {
      // Only a sent proposal can have a link, so sharing a draft saves it as Sent first
      if (method === 'POST') await markSent();
      const res = to
        ? await fetch(`/api/proposals/${proposalId}/email`, { method, headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify({ email: to }) })
        : await fetch(`/api/proposals/${proposalId}/share`, { method, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Could not update the client link');
      setUrl(method === 'POST' ? json.data.url : '');
      if (to && json.data.sent) setSentTo(to);
      else if (to) setError('The email could not be sent. The link below works: copy it and send it to the client yourself.');
      await load();
      router.refresh();
    } catch (err) {
      setError(err instanceof TypeError ? 'Network error. Nothing was changed.' : err instanceof Error ? err.message : 'Could not update the client link');
    } finally {
      setBusy('');
    }
  }

  async function pause(paused: boolean) {
    setBusy('PAUSE');
    setError('');
    try {
      const res = await fetch(`/api/proposals/${proposalId}/follow-up`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify({ paused }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Could not change the reminders');
      await load();
    } catch (err) {
      setError(err instanceof TypeError ? 'Network error. Nothing was changed.' : err instanceof Error ? err.message : 'Could not change the reminders');
    } finally {
      setBusy('');
    }
  }

  function emailClient() {
    const to = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return setError('Enter a valid email address for the client.');
    void call('POST', to);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError('Could not copy. Select the link and copy it yourself.');
    }
  }

  const live = state?.status === 'live' || state?.status === 'viewed';
  // An answered proposal has no link to send. Set back to Draft and revised, it can go out again, even after a decline.
  const shareable = status === 'Sent' || status === 'Draft';
  const followUp = state?.follow_up;

  return (
    <Panel title="Client link">
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {sentTo && <Alert tone="success">{`Emailed to ${sentTo}.`}</Alert>}
        <p className="text-slate-300">{state ? describe(state.status, state.share) : 'Loading…'}</p>
        {followUp && (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">{followUp.line}</p>
            {followUp.note && <p className="text-sm text-amber-300">{followUp.note}</p>}
            {canWrite && followUp.action && (
              <Button variant="secondary" onClick={() => pause(followUp.action === 'pause')} disabled={!!busy}>
                {busy === 'PAUSE' ? 'Working…' : followUp.action === 'pause' ? 'Pause reminders' : 'Resume reminders'}
              </Button>
            )}
          </div>
        )}

        {url && (
          <div>
            <Label htmlFor="client-link">Link for the client</Label>
            <div className="flex flex-col sm:flex-row gap-3">
              <Input id="client-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              <Button onClick={copy} className="shrink-0">
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </div>
            <p className="mt-2 text-sm text-amber-300">{sentTo ? 'This is the link we emailed.' : 'Copy it now and send it to the client.'} For safety it is not stored, so it is not shown again; you can always make a new one.</p>
          </div>
        )}

        {canWrite && shareable && (
          <div className="space-y-4">
            <div>
              <Label htmlFor="client-email">Client&apos;s email</Label>
              <div className="flex flex-col sm:flex-row gap-3">
                <Input id="client-email" type="email" inputMode="email" autoComplete="off" maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} />
                <Button onClick={emailClient} disabled={!!busy || !email.trim()} className="shrink-0">
                  {busy === 'EMAIL' ? 'Sending…' : 'Email the client'}
                </Button>
              </div>
              <p className="mt-2 break-words text-sm text-slate-400">
                {replyTo ? (
                  <>
                    Replies go to <span className="text-slate-200">{replyTo}</span>. Change it in {companySettings}.
                  </>
                ) : (
                  <>Check your email in {companySettings} so replies reach you.</>
                )}
              </p>
              {reminders !== null && (
                <p className="mt-2 text-sm text-slate-400">
                  {reminders ? <>If they don&apos;t answer, we remind them on day 2 and day 5, unless you turn reminders off.</> : <>Reminders are off for your company. Turn them on in {companySettings}.</>}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => call('POST')} disabled={!!busy}>
                {busy === 'POST' ? 'Working…' : live ? 'Make a new link' : 'Just make a link'}
              </Button>
              {live && (
                <Button variant="danger" onClick={() => call('DELETE')} disabled={!!busy}>
                  {busy === 'DELETE' ? 'Working…' : 'Turn off link'}
                </Button>
              )}
              <span className="text-sm text-slate-400">
                {live ? 'Emailing it again or making a new link turns the old one off.' : status === 'Draft' ? 'Either one saves the proposal, marks it Sent and makes a private link.' : 'Either one makes a private link.'}
              </span>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

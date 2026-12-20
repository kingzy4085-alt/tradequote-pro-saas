'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert, Badge, Button, Label, Panel, Textarea } from '@/components/ui';
import type { ClientImportPreview } from '@/lib/client-import';

const SAMPLE = 'Client,Contact,Email,Phone,Site,Status\nPrairie Grain Terminal,Jordan Smith,jordan@example.ca,306-555-0100,Main plant,Active Client';

export default function ImportClients({ canWrite }: { canWrite: boolean }) {
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<ClientImportPreview | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<number | null>(null);

  async function call(confirm: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/clients/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv, confirm }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ tone: 'error', text: json.error ?? 'Something went wrong. Nothing was imported.' });
        return;
      }
      setPreview(json.preview);
      if (confirm) {
        setImported(json.imported);
        setMessage({
          tone: json.imported ? 'success' : 'info',
          text: json.imported
            ? `${json.imported} client${json.imported === 1 ? '' : 's'} imported. Duplicates and problem rows were skipped — see the list below.`
            : 'Nothing was imported. Every row was a duplicate or had a problem — see the list below.',
        });
      }
    } catch {
      setMessage({ tone: 'error', text: 'Network error — nothing was imported. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <Panel title="1. Paste or choose your client list" description="CSV from Excel, Google Sheets or your bookkeeping program. One column must be headed Client, Company or Name. Contact, Email, Phone, Site and Status columns are matched when present; anything else is ignored and named in the preview.">
        <div className="space-y-4">
          <div>
            <Label htmlFor="import-file">CSV file</Label>
            <input
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              className="block w-full text-sm text-slate-300"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setCsv(await file.text());
                setPreview(null);
                setImported(null);
              }}
            />
          </div>
          <div>
            <Label htmlFor="import-csv">Or paste the rows</Label>
            <Textarea id="import-csv" rows={8} value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); setImported(null); }} placeholder={SAMPLE} />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy || !csv.trim()} onClick={() => call(false)}>Preview — save nothing yet</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setCsv(SAMPLE)}>Show me the format</Button>
          </div>
        </div>
      </Panel>

      {preview && (
        <Panel title="2. Check every row" description={preview.fileError ?? `${preview.ready} ready to import · ${preview.duplicates} duplicate${preview.duplicates === 1 ? '' : 's'} skipped · ${preview.errors} with problems. Matched columns: ${preview.matchedHeaders.join(', ') || 'none'}${preview.ignoredHeaders.length ? `. Ignored: ${preview.ignoredHeaders.join(', ')}` : ''}.`}>
          {preview.fileError ? (
            <Alert>{preview.fileError}</Alert>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                      <th className="p-3">Line</th><th className="p-3">Client</th><th className="p-3">Outcome</th><th className="p-3">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {preview.rows.map((r) => (
                      <tr key={r.line}>
                        <td className="p-3 text-slate-400">{r.line}</td>
                        <td className="p-3 text-white">{r.client?.title || '—'}{r.client?.email ? <span className="block text-xs text-slate-400">{r.client.email}</span> : null}</td>
                        <td className="p-3"><Badge>{r.outcome === 'ready' ? 'Ready' : r.outcome === 'duplicate' ? 'Duplicate — skipped' : 'Problem — skipped'}</Badge></td>
                        <td className="p-3 text-slate-300">{[...r.reasons, ...r.warnings].join(' ') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button disabled={busy || !canWrite || preview.ready === 0 || imported !== null} onClick={() => call(true)}>
                  Import {preview.ready} client{preview.ready === 1 ? '' : 's'}
                </Button>
                {!canWrite && <p className="text-sm text-slate-400">Your role or plan can preview but not import.</p>}
                {imported !== null && (
                  <Link href="/crm" className="inline-flex min-h-[48px] items-center font-semibold text-amber-400 hover:underline">Open your clients</Link>
                )}
              </div>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}

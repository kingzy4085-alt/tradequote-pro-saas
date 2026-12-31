'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, FieldError, Input, Label, Select, Textarea } from '@/components/ui';
import { getModule, pickableStatuses, sentenceLabel } from '@/lib/modules';
import { statusChoices } from '@/lib/status-guards';

/**
 * Edit and delete on a record's own page (clients, projects), using the same module
 * registry fields and the same API as the list form — so the detail page is never a
 * dead end. Delete asks first, and a record other records still point at says so
 * plainly instead of showing a database error.
 */
export default function RecordEditDelete({
  slug,
  record,
  canEdit,
  canDelete,
  listHref,
}: {
  slug: 'crm' | 'projects';
  record: Record<string, unknown> & { id: string; title: string; status: string };
  canEdit: boolean;
  canDelete: boolean;
  listHref: string;
}) {
  const router = useRouter();
  const mod = getModule(slug)!;
  const fields = mod.fields.filter((f) => !f.computed && !f.hidden && !f.legacy);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // Seed with the already-linked client so the picker never flashes "No linked client" while options load.
  const [clients, setClients] = useState<{ id: string; title: string }[]>(() =>
    record.client_id ? [{ id: String(record.client_id), title: String(record.client_name || 'Linked client') }] : []
  );
  const [clientsLoading, setClientsLoading] = useState(false);
  const [form, setForm] = useState<Record<string, string>>(() => {
    const f: Record<string, string> = { title: record.title ?? '', status: record.status ?? '', notes: String(record.notes ?? '') };
    for (const d of fields) f[d.key] = record[d.key] === null || record[d.key] === undefined ? '' : String(record[d.key]);
    return f;
  });

  const hasClientPicker = fields.some((f) => f.type === 'client');
  useEffect(() => {
    if (!open || !hasClientPicker) return;
    setClientsLoading(true);
    fetch('/api/link-options?type=client', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((j) => {
        const loaded: { id: string; title: string }[] = j.data ?? [];
        // Keep the linked client selectable even if it falls outside the loaded page.
        setClients((prev) => [...loaded, ...prev.filter((c) => !loaded.some((l) => l.id === c.id))]);
      })
      .catch(() => undefined)
      .finally(() => setClientsLoading(false));
  }, [open, hasClientPicker]);

  if (!canEdit && !canDelete) return null;
  const noun = sentenceLabel(mod.recordLabel ?? mod.titleLabel);

  async function call(method: 'PUT' | 'DELETE', body?: Record<string, string>) {
    const res = await fetch(`/api/modules/${slug}/${record.id}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFieldErrors(json.details ?? {});
      throw new Error(json.error ?? 'That did not save. Try again.');
    }
    return json;
  }

  async function save() {
    setBusy(true);
    setError('');
    setFieldErrors({});
    try {
      const body = { ...form };
      // Keep the typed client name in step with the picked client
      const picked = clients.find((c) => c.id === body.client_id);
      if (picked) body.client_name = picked.title;
      await call('PUT', body);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await call('DELETE');
      router.push(listHref);
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(
        /foreign key|violates|still referenced|linked/i.test(message)
          ? `This ${noun} cannot be deleted while other records are linked to it. Unlink or delete those first, or set its status to inactive instead.`
          : message || `Could not delete this ${noun}.`
      );
      setConfirming(false);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {canEdit && (
          <Button variant="secondary" disabled={busy} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? 'Close edit' : `Edit ${noun}`}
          </Button>
        )}
        {canDelete && !confirming && (
          <Button variant="danger" disabled={busy} onClick={() => setConfirming(true)}>
            Delete {noun}
          </Button>
        )}
        {canDelete && confirming && (
          <>
            <Button variant="danger" disabled={busy} onClick={remove}>
              {busy ? 'Deleting…' : `Yes, delete this ${noun}`}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </>
        )}
      </div>
      {confirming && <p className="text-sm text-red-300">Deleting cannot be undone.</p>}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      {open && canEdit && (
        <form
          className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-slate-800 bg-slate-950/60 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div>
            <Label htmlFor="record-title">{mod.titleLabel}</Label>
            <Input id="record-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            <FieldError message={fieldErrors.title} />
          </div>
          <div>
            <Label htmlFor="record-status">Status</Label>
            <Select
              id="record-status"
              value={form.status}
              options={statusChoices(slug, record.status) ?? [...new Set([form.status, ...pickableStatuses(mod)])].filter(Boolean)}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            />
            <FieldError message={fieldErrors.status} />
          </div>
          {fields.map((f) => (
            <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : undefined}>
              <Label htmlFor={`record-${f.key}`}>{f.label}</Label>
              {f.type === 'client' ? (
                <Select
                  id={`record-${f.key}`}
                  value={form[f.key] ?? ''}
                  placeholder={clientsLoading && !form[f.key] ? 'Loading clients…' : 'No linked client'}
                  options={clients.map((c) => ({ value: c.id, label: c.title }))}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              ) : f.type === 'textarea' ? (
                <Textarea id={`record-${f.key}`} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              ) : (
                <Input
                  id={`record-${f.key}`}
                  type={f.type === 'money' || f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text'}
                  step={f.type === 'money' ? '0.01' : undefined}
                  value={form[f.key] ?? ''}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              )}
              <FieldError message={fieldErrors[f.key]} />
            </div>
          ))}
          <div className="sm:col-span-2">
            <Label htmlFor="record-notes">Notes</Label>
            <Textarea id="record-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="sm:col-span-2 flex flex-wrap gap-3">
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : `Save ${noun}`}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

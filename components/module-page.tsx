'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, FieldError, Input, Label, PageHeader, Panel, Select, Textarea } from '@/components/ui';
import { deviceToday, overdueWord } from '@/lib/alerts';
import { filesHref, isAttachmentModule } from '@/lib/attachments';
import { formatValue } from '@/lib/format';
import { detailHref } from '@/lib/detail-pages';
import { listViewLabel } from '@/lib/list-views';
import { ActionForm, ModuleCalculator, ModuleSummary, RowFacts, useModuleSummary, useWorkerNames } from '@/components/module-tools';
import { actionsFor, getModuleTools, type Answers, type ModuleAction } from '@/lib/module-tools';
import { VoiceSearchButton } from '@/components/voice-search-button';
import ToolCribStocker from '@/components/tool-crib-stocker';
import CalculatorHub from '@/components/estimates/calculator-hub';
import TemplatePicker from '@/components/estimates/template-picker';
import { applyTemplate, templatesFor, type ModuleTemplate } from '@/lib/module-templates';
import { blanksLeft } from '@/lib/record-wording';
import { getModule, pickableStatuses, sentenceLabel, type FieldDef, type ModuleDef } from '@/lib/modules';
import { recordIdSchema } from '@/lib/validation';
import { CREATE_START_STATUS, statusChoices } from '@/lib/status-guards';
import { relatedLinksFor } from '@/lib/related-links';
import { PAGE_SIZE, mergePages } from '@/lib/pagination';

type LinkType = 'project' | 'client' | 'purchase_order';
type LinkList = { status: 'loading' | 'ready' | 'error'; options: { id: string; title: string }[] };
type LinkLists = Partial<Record<LinkType, LinkList>>;
const LINK_WORDS: Record<LinkType, { one: string; many: string; href: string; nameKey: string }> = {
  project: { one: 'project', many: 'projects', href: '/projects', nameKey: 'project_name' },
  client: { one: 'client', many: 'clients', href: '/crm', nameKey: 'client_name' },
  purchase_order: { one: 'purchase order', many: 'purchase orders', href: '/purchase-orders', nameKey: 'purchase_order_name' },
};
/** Name fields that suggest crew names (role-scoped, names only) while staying free text for subtrades. */
const WORKER_NAME_FIELDS: Record<string, string[]> = {
  tasks: ['assigned_to'],
  'tool-crib': ['assigned_to'],
  'daily-logs': ['crew_lead'],
  'field-logs': ['author'],
  'loto-permits': ['authorized_person'],
  'crew-schedule': ['title'],
};

/** The picker a field uses, if any. A bill's link to its PO is what takes the PO off the job's committed cost. */
const linkTypeOf = (def: FieldDef): LinkType | null => (def.key === 'purchase_order_id' ? 'purchase_order' : def.type === 'project' || def.type === 'client' ? def.type : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Columns in the list. A client link isn't one: crew can see projects but not the client list, and the client's name is its own column. */
function pickListColumns(mod: ModuleDef): FieldDef[] {
  return mod.fields.filter((f) => f.type !== 'textarea' && f.type !== 'client' && !f.hidden && !f.legacy).slice(0, 3);
}

type Row = Record<string, unknown> & { id: string; title: string; status: string; created_at: string };
type FormState = Record<string, string | boolean>;

function emptyForm(fields: FieldDef[], status: string): FormState {
  const f: FormState = { title: '', status, notes: '' };
  for (const d of fields) f[d.key] = d.type === 'boolean' ? false : '';
  return f;
}

function rowToForm(row: Row, fields: FieldDef[]): FormState {
  const f: FormState = { title: row.title ?? '', status: row.status ?? '', notes: (row.notes as string) ?? '' };
  for (const d of fields) {
    const v = row[d.key];
    f[d.key] = d.type === 'boolean' ? Boolean(v) : v === null || v === undefined ? '' : String(v);
  }
  return f;
}

/** A session that ended mid-visit goes to sign-in and comes back here afterwards. Returns true if it redirected. */
function redirectIfSignedOut(res: Response): boolean {
  if (res.status !== 401) return false;
  window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  return true;
}

// The status picker's value when a link from the Command Center asked for several at once
const SEVERAL_STATUSES = '__several';

export default function ModulePage({ slug, canWrite, canDelete, initialProject, initialStatuses, initialView, initialQuery, startNew, newFill, province }: { slug: string; /** The company's province: where the Estimates page calculators start. */ province?: string | null; canWrite: boolean; canDelete: boolean; initialProject?: string; initialStatuses?: string[]; initialView?: string; /** Text already in the search box, when a search result opened this list. */ initialQuery?: string; startNew?: boolean; /** Values the form opened by startNew begins with, like the day picked on the calendar. */ newFill?: Record<string, string> }) {
  const mod = getModule(slug)!;
  const listColumns = useMemo(() => pickListColumns(mod), [mod]);
  const recordLabel = mod.recordLabel ?? mod.titleLabel;
  const startStatus = pickableStatuses(mod)[0];
  const projectField = useMemo(() => mod.fields.find((f) => f.type === 'project'), [mod]);
  // Drawings, documents and vault items take files, which everyone who can read the list can open
  const takesFiles = isAttachmentModule(slug);

  const [rows, setRows] = useState<Row[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState(initialQuery ?? '');
  const [statusFilter, setStatusFilter] = useState<string[]>(() => (initialStatuses ?? []).filter((s) => mod.statuses.includes(s)));
  const [viewFilter, setViewFilter] = useState(() => (listViewLabel(slug, initialView) ? initialView! : ''));
  const [projectFilter, setProjectFilter] = useState(() => (projectField && initialProject && recordIdSchema.safeParse(initialProject).success ? initialProject : ''));
  const [linkLists, setLinkLists] = useState<LinkLists>({});

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // The status the record had when Edit was tapped. Choices are worked out
  // from this, not the picker's current value, so picking Answered does not
  // then offer Closed in the same edit (the server would refuse that jump).
  const [editingStatus, setEditingStatus] = useState('');
  const [form, setForm] = useState<FormState>(() => emptyForm(mod.fields, startStatus));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);
  /** The template last picked on this form, so picking another replaces its text and not the user's. */
  const lastTemplate = useRef<ModuleTemplate | undefined>(undefined);
  const inFlight = useRef<AbortController | null>(null);
  // Set when the first page of the current search has loaded; an error before that means we know nothing
  const [loaded, setLoaded] = useState(false);

  // Totals, workflow steps and a calculator, on the modules that have them
  const tools = getModuleTools(slug);
  const workerNames = useWorkerNames(!!WORKER_NAME_FIELDS[slug]);
  const summary = useModuleSummary(slug, !!tools, projectFilter, 0);
  const [step, setStep] = useState<{ action: ModuleAction; row: Row } | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [stepBusy, setStepBusy] = useState(false);
  // In-page delete confirm: window.confirm can be silently suppressed (embedded/automated browsers), making Delete look dead.
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [stepError, setStepError] = useState('');
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});

  /** Loads a page from `offset`. A newer request cancels the older one, so stale results can't overwrite it. */
  const fetchPage = useCallback(
    async (offset: number) => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      setLoadError('');
      if (offset === 0) {
        setLoading(true);
        setLoaded(false);
      } else {
        setLoadingMore(true);
      }

      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
      if (query.trim()) params.set('q', query.trim());
      for (const status of statusFilter) params.append('status', status);
      if (viewFilter) params.set('view', viewFilter);
      if (projectFilter) params.set('project', projectFilter);
      try {
        const res = await fetch(`/api/modules/${slug}?${params}`, { cache: 'no-store', signal: controller.signal });
        if (redirectIfSignedOut(res)) return;
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? 'Could not load records');
        const page: Row[] = json.data ?? [];
        setRows((current) => (offset === 0 ? page : mergePages(current, page)));
        setCount(json.count ?? page.length);
        if (offset === 0) setLoaded(true);
      } catch (err) {
        if (controller.signal.aborted) return;
        setLoadError(err instanceof TypeError ? 'Network error. Check your connection and try again.' : err instanceof Error ? err.message : 'Could not load records');
      }
      if (inFlight.current === controller) {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [slug, query, statusFilter, viewFilter, projectFilter]
  );

  const load = useCallback(() => fetchPage(0), [fetchPage]);

  useEffect(() => {
    const t = setTimeout(load, query ? 250 : 0);
    return () => {
      clearTimeout(t);
      inFlight.current?.abort();
    };
  }, [load, query]);

  /** Loads the choices for the project and client pickers this module has. */
  const loadLinks = useCallback(async () => {
    const types = [...new Set(mod.fields.map(linkTypeOf).filter((t): t is LinkType => t !== null))];
    await Promise.all(
      types.map(async (type) => {
        setLinkLists((l) => ({ ...l, [type]: { status: 'loading', options: l[type]?.options ?? [] } }));
        try {
          const res = await fetch(`/api/link-options?type=${type}`, { cache: 'no-store' });
          if (!res.ok) throw new Error('Could not load');
          const json = await res.json();
          setLinkLists((l) => ({ ...l, [type]: { status: 'ready', options: json.data ?? [] } }));
        } catch {
          setLinkLists((l) => ({ ...l, [type]: { status: 'error', options: l[type]?.options ?? [] } }));
        }
      })
    );
  }, [mod]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  /** Shows one project's records and keeps that in the address, so the view can be linked and reloaded. */
  function filterByProject(id: string) {
    setProjectFilter(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('project', id);
    else url.searchParams.delete('project');
    window.history.replaceState(null, '', url);
  }

  function filterByStatus(value: string) {
    if (value !== SEVERAL_STATUSES) filterByStatuses(value ? [value] : []);
  }

  function filterByStatuses(next: string[]) {
    setStatusFilter(next);
    const url = new URL(window.location.href);
    url.searchParams.delete('status');
    for (const status of next) url.searchParams.append('status', status);
    window.history.replaceState(null, '', url);
  }

  function clearView() {
    setViewFilter('');
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    window.history.replaceState(null, '', url);
  }

  const filtersActive = !!(query.trim() || statusFilter.length || viewFilter || projectFilter);
  function clearFilters() {
    setQuery('');
    setStatusFilter([]);
    setViewFilter('');
    setProjectFilter('');
    const url = new URL(window.location.href);
    for (const key of ['status', 'view', 'project', 'q']) url.searchParams.delete(key);
    window.history.replaceState(null, '', url);
  }

  /** Picking a project or client also fills the module's own name column, which print pages and old records use. */
  function pickLink(def: FieldDef, id: string) {
    const type = linkTypeOf(def);
    if (!type) return;
    const { nameKey } = LINK_WORDS[type];
    const title = linkLists[type]?.options.find((o) => o.id === id)?.title;
    const before = projectField && type === 'project' && !editingId && slug !== 'purchase-orders' ? nextNumberFor(String(form[projectField.key] ?? '')) : {};
    // A suggested number nobody changed moves to the new job's own count
    const renumber = Object.keys(before).every((k) => !form[k] || form[k] === before[k]) && Object.keys(before).length ? suggest(id) : {};
    setForm((f) => ({ ...f, [def.key]: id, ...renumber, ...(title && mod.fields.some((x) => x.key === nameKey) ? { [nameKey]: title } : {}) }));
  }

  /** The next RFI, submittal or PO number for a job, if this module numbers its records. */
  function nextNumberFor(project: string): Record<string, string> {
    const next = summary.data?.next;
    if (!next) return {};
    // A job with none yet starts from the first number, which is what "otherwise" is when nothing has been numbered
    const number = next.field === 'title' ? next.otherwise : project ? (next.byProject[project] ?? tools?.numbering?.first ?? '') : next.otherwise;
    return { [next.field]: number };
  }

  const suggested = useRef('');
  function suggest(project: string): Record<string, string> {
    const next = nextNumberFor(project);
    suggested.current = Object.values(next)[0] ?? '';
    return next;
  }

  function openCreate(fill: Record<string, string> = {}) {
    setEditingId(null);
    setEditingStatus('');
    setStep(null);
    const fresh = emptyForm(mod.fields, startStatus);
    if (projectField && projectFilter) fresh[projectField.key] = projectFilter;
    setForm({ ...fresh, ...suggest(projectFilter), ...fill });
    lastTemplate.current = undefined;
    setFieldErrors({});
    setSaveError('');
    setNotice('');
    setFormOpen(true);
    setTimeout(() => titleRef.current?.focus(), 0);
  }

  // "New record" from a project's page: the form opens with that project already picked
  const startedNew = useRef(false);
  useEffect(() => {
    if (!startNew || !canWrite || startedNew.current) return;
    startedNew.current = true;
    openCreate(newFill);
    const url = new URL(window.location.href);
    url.searchParams.delete('new');
    url.searchParams.delete('date');
    window.history.replaceState(null, '', url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startNew, canWrite]);

  // The totals can land after a form opened from a link, and its number is still worth filling in
  useEffect(() => {
    const next = summary.data?.next;
    if (!next || !formOpen || editingId) return;
    // The last suggestion may be a number that was just used, so it moves on unless someone typed their own
    const before = suggested.current;
    const fresh = suggest(String((projectField && form[projectField.key]) ?? ''));
    setForm((f) => (f[next.field] && f[next.field] !== before ? f : { ...f, ...fresh }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.data]);

  /** Puts a calculator's answer into the form that is open, or starts a new record with it. */
  function putFigures(fill: Record<string, string>) {
    if (!formOpen) return openCreate(fill);
    setForm((f) => ({ ...f, ...fill, ...(fill.notes && f.notes ? { notes: `${f.notes}\n${fill.notes}` } : {}) }));
    titleRef.current?.focus();
  }

  // The button a step was opened from, so the keyboard goes back there afterwards
  const stepFrom = useRef<{ button: HTMLElement; row: HTMLElement | null } | null>(null);
  const backToRow = () =>
    setTimeout(() => {
      const from = stepFrom.current;
      // A step that has been taken is gone from the row, so the row's next button gets it
      (from?.button.isConnected ? from.button : from?.row?.querySelector<HTMLElement>('button, a'))?.focus();
    }, 60); // once the row has been drawn again and its buttons are back on

  function openStep(action: ModuleAction, row: Row, button: HTMLElement) {
    stepFrom.current = { button, row: button.closest('tr') };
    setNotice('');
    setLoadError('');
    setRowError(null);
    setStepError('');
    setStepErrors({});
    if (!action.ask) return takeStep(action, row, {});
    setFormOpen(false);
    setStep({ action, row });
  }

  async function takeStep(action: ModuleAction, row: Row, answers: Answers) {
    setStepBusy(true);
    setStepError('');
    setStepErrors({});
    const fail = (message: string) => (action.ask ? setStepError(message) : setRowError({ id: row.id, message }));
    try {
      const res = await fetch(`/api/modules/${slug}/${row.id}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: action.id, answers, updated_at: row.updated_at ?? null }) });
      if (redirectIfSignedOut(res)) return;
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.details && typeof json.details === 'object') setStepErrors(json.details);
        if (res.status === 409 && json.data) {
          const now = { ...row, ...json.data };
          setRows((list) => list.map((x) => (x.id === row.id ? now : x)));
          if (action.ask) setStep((s) => s && { ...s, row: now });
        }
        fail(json.error ?? 'Could not save');
        return;
      }
      setStep(null);
      // It no longer belongs in a list filtered to another status, and keeping it would throw off "Load more"
      if (statusFilter.length && !statusFilter.includes(String(json.data?.status))) {
        setRows((list) => list.filter((x) => x.id !== row.id));
        setCount((c) => Math.max(0, c - 1));
      } else setRows((list) => list.map((x) => (x.id === row.id ? { ...x, ...json.data } : x)));
      await summary.reload();
      setNotice(`${row.title}: ${json.done ?? 'Saved.'}`);
      backToRow();
    } catch {
      fail('Network error. Check your connection and try again.');
    } finally {
      setStepBusy(false);
    }
  }

  function openEdit(row: Row) {
    setStep(null);
    setEditingId(row.id);
    setEditingStatus(row.status ?? '');
    setForm(rowToForm(row, mod.fields));
    setFieldErrors({});
    setSaveError('');
    setNotice('');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => titleRef.current?.focus(), 0);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    // A form started from a template can't be saved with its blanks still in it
    const blanks = !editingId && lastTemplate.current ? blanksLeft(form, { title: mod.titleLabel, notes: 'Notes' }) : [];
    if (blanks.length) {
      setSaveError(`Fill in or remove the blanks (__) in: ${blanks.join(', ')}.`);
      return;
    }
    setSaving(true);
    setSaveError('');
    setFieldErrors({});
    // System-owned values aren't the form's to send
    const leaveOut = new Set(mod.fields.filter((f) => f.computed || f.hidden).map((f) => f.key));
    if (statusIsSystem) leaveOut.add('status');
    const payload = Object.fromEntries(Object.entries(form).filter(([key]) => !leaveOut.has(key)));
    try {
      const res = await fetch(editingId ? `/api/modules/${slug}/${editingId}` : `/api/modules/${slug}`, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (redirectIfSignedOut(res)) return;
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.details && typeof json.details === 'object') setFieldErrors(json.details);
        setSaveError(json.error ?? 'Could not save');
        return;
      }
      const opensOnDetail = mod.editOnDetail && !editingId && json.data?.id ? detailHref(slug, json.data.id) : null;
      if (opensOnDetail) {
        window.location.assign(opensOnDetail);
        return;
      }
      setFormOpen(false);
      setEditingId(null);
      await Promise.all([load(), summary.reload()]);
      setNotice(editingId ? 'Changes saved.' : `${recordLabel} added.`);
    } catch {
      setSaveError('Network error — check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: Row) {
    setNotice('');
    setLoadError('');
    setRowError(null);
    setDeletingId(row.id);
    try {
      const res = await fetch(`/api/modules/${slug}/${row.id}`, { method: 'DELETE' });
      if (redirectIfSignedOut(res)) return;
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRowError({ id: row.id, message: json.error ?? 'Could not delete' });
        return;
      }
      setConfirmingDeleteId(null);
      setRows((r) => r.filter((x) => x.id !== row.id));
      setCount((c) => Math.max(0, c - 1));
      await summary.reload();
      setNotice(`Deleted "${row.title}".`);
    } catch {
      setRowError({ id: row.id, message: 'Network error. Nothing was deleted; check your connection and try again.' });
    } finally {
      setDeletingId(null);
    }
  }

  const set = (key: string, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));
  const templates = templatesFor(slug);
  function pickTemplate(index: string) {
    const t = templates[Number(index)];
    if (!t) return;
    setForm((f) => applyTemplate(f, t, lastTemplate.current));
    lastTemplate.current = t;
    titleRef.current?.focus();
  }

  const statusIsSystem = !!mod.systemStatuses?.includes(form.status as string);
  // Guarded workflows: a new record starts at the beginning, an existing one
  // only offers the moves its workflow buttons allow. The server checks too.
  const createStart = CREATE_START_STATUS[slug];
  const editChoices = editingId ? statusChoices(slug, editingStatus || String(form.status)) : null;
  const statusOptions = statusIsSystem && editChoices
    ? [...new Set([editingStatus, ...editChoices].filter(Boolean))]
    : statusIsSystem
      ? [form.status as string, ...pickableStatuses(mod)]
      : !editingId && createStart
      ? [createStart]
      : slug === 'sub-compliance'
        ? [form.status as string]
        : editChoices
          ? [...new Set([editingStatus, ...editChoices])]
          : pickableStatuses(mod);
  const statusHint = !editingId && createStart
    ? `Starts as ${createStart}. Move it with the workflow buttons on the record.`
    : slug === 'sub-compliance'
      ? 'Worked out from the insurance and WCB dates.'
      : editChoices
        ? 'Further moves happen with the workflow buttons on the record.'
        : '';
  const editingRow = editingId ? rows.find((r) => r.id === editingId) : undefined;
  const visibleInForm = (def: FieldDef) => {
    if (def.hidden) return false;
    if (def.computed) return !!editingId;
    if (!def.legacy) return true;
    // Old text only matters on an existing record that hasn't been linked yet
    const stored = editingRow?.[def.key];
    return !!stored && !(projectField && form[projectField.key]);
  };
  const projectChoices = linkLists.project?.options ?? [];

  const firstLoadFailed = !loading && !loaded && !!loadError;
  const hasMore = loaded && rows.length < count;
  const today = deviceToday();
  const showActions = canWrite || canDelete || takesFiles;
  const warnings = formOpen ? (tools?.check?.(form, today) ?? []) : [];

  return (
    <>
      <PageHeader
        title={mod.label}
        subtitle={mod.description}
        back={{ href: '/', label: 'Back to Command Center' }}
        actions={canWrite && !formOpen ? <Button onClick={() => openCreate()}>+ New {recordLabel}</Button> : undefined}
      />

      {notice && (
        <div className="mb-6">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}

      {slug === 'estimates' && canWrite && !(formOpen && editingId) && <TemplatePicker />}
      {slug === 'estimates' && !formOpen && <CalculatorHub province={province ?? null} canWrite={canWrite} />}

      {formOpen && canWrite && (
        <Panel title={editingId ? `Edit ${recordLabel}` : `New ${recordLabel}`} className="mb-8">
          <form onSubmit={save} noValidate>
            {saveError && (
              <div className="mb-4">
                <Alert>{saveError}</Alert>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {workerNames.length > 0 && (
                <datalist id="worker-names">
                  {workerNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              )}
              {!editingId && templates.length > 0 && (
                <div className="md:col-span-2">
                  <Label htmlFor="f-template">Start from a common one</Label>
                  <select
                    id="f-template"
                    data-testid="module-template"
                    className="w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-amber-200"
                    value=""
                    onChange={(e) => pickTemplate(e.target.value)}
                  >
                    <option value="">Pick one to fill in the form, then edit it to fit…</option>
                    {templates.map((t, i) => (
                      <option key={t.title} value={i}>{t.label ?? t.title}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-400">Fill in the blanks (__) before you save.</p>
                </div>
              )}
              <div className="md:col-span-2">
                <Label htmlFor="f-title">{mod.titleLabel} *</Label>
                <Input
                  id="f-title"
                  ref={titleRef}
                  value={form.title as string}
                  onChange={(e) => set('title', e.target.value)}
                  placeholder={mod.titlePlaceholder}
                  aria-invalid={!!fieldErrors.title}
                  maxLength={300}
                  list={WORKER_NAME_FIELDS[slug]?.includes('title') && workerNames.length ? 'worker-names' : undefined}
                  required
                />
                <FieldError message={fieldErrors.title} />
              </div>
              {mod.fields.filter(visibleInForm).map((def) => {
                const type = linkTypeOf(def);
                return type ? (
                  <LinkInput key={def.key} def={def} type={type} list={linkLists[type]} value={(form[def.key] as string) ?? ''} error={fieldErrors[def.key]} onChange={(v) => pickLink(def, v)} onRetry={loadLinks} />
                ) : (
                  <FieldInput key={def.key} def={def} value={form[def.key]} error={fieldErrors[def.key]} suggestions={WORKER_NAME_FIELDS[slug]?.includes(def.key) ? workerNames : undefined} onChange={(v) => set(def.key, v)} />
                );
              })}
              {!mod.editOnDetail && (
                <div>
                  <Label htmlFor="f-status">Status</Label>
                  {/* A record the system put on a status (say Overdue) still shows it, and can be moved off it (say to Paid) */}
                  <Select id="f-status" value={form.status as string} onChange={(e) => set('status', e.target.value)} options={statusOptions} />
                  {statusHint && <p className="mt-1 text-xs text-slate-400">{statusHint}</p>}
                </div>
              )}
              <div className="md:col-span-2">
                <Label htmlFor="f-notes">Notes</Label>
                <Textarea id="f-notes" value={form.notes as string} onChange={(e) => set('notes', e.target.value)} rows={3} />
              </div>
            </div>
            {warnings.length > 0 && (
              <ul aria-live="polite" className="mt-4 space-y-1 text-sm text-amber-200">
                {warnings.map((w) => (
                  <li key={w} className="border-l-2 border-amber-500/60 pl-3">
                    {w}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end gap-3 mt-6">
              <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save Changes' : `Save ${recordLabel}`}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {step && canWrite && <ActionForm key={`${step.action.id}-${step.row.id}`} action={step.action} row={step.row} today={today} busy={stepBusy} error={stepError} errors={stepErrors} onCancel={() => { setStep(null); backToRow(); }} onSubmit={(answers) => takeStep(step.action, step.row, answers)} />}

      {tools && <ModuleSummary data={summary.data} failed={summary.failed} refreshing={summary.refreshing} active={statusFilter} onFilter={filterByStatuses} />}
      {slug === 'tool-crib' && canWrite && (
        <ToolCribStocker
          onDone={(added) => {
            void Promise.all([load(), summary.reload()]).then(() => setNotice(`${added} ${added === 1 ? 'tool' : 'tools'} added to the crib.`));
          }}
        />
      )}
      {tools?.calculator && <ModuleCalculator calculator={tools.calculator} today={today} onUse={canWrite ? putFigures : undefined} useLabel={formOpen ? 'Put this in the form' : 'Start a record with this'} />}

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="flex items-center gap-2 sm:max-w-sm w-full">
          <Input
            type="search"
            aria-label={`Search ${mod.label}`}
            placeholder={`Search ${sentenceLabel(mod.label)}...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full"
          />
          <VoiceSearchButton value={query} onChange={setQuery} label={`Search ${mod.label}`} />
        </div>
        <Select
          aria-label="Filter by status"
          value={statusFilter.length > 1 ? SEVERAL_STATUSES : statusFilter[0] ?? ''}
          onChange={(e) => filterByStatus(e.target.value)}
          options={[...mod.statuses.map((s) => ({ value: s, label: s })), ...(statusFilter.length > 1 ? [{ value: SEVERAL_STATUSES, label: statusFilter.join(' or ') }] : [])]}
          placeholder="All statuses"
          className="sm:max-w-[14rem]"
        />
        {projectField && (
          <Select
            aria-label="Filter by project"
            value={projectFilter}
            onChange={(e) => filterByProject(e.target.value)}
            options={[...projectChoices.map((o) => ({ value: o.id, label: o.title })), ...(projectFilter && !projectChoices.some((o) => o.id === projectFilter) ? [{ value: projectFilter, label: 'This project' }] : [])]}
            placeholder="All projects"
            className="sm:max-w-[16rem]"
          />
        )}
        {viewFilter && (
          <Button variant="secondary" onClick={clearView} aria-label={`Stop showing ${listViewLabel(slug, viewFilter)}`} className="whitespace-nowrap">
            {listViewLabel(slug, viewFilter)} ✕
          </Button>
        )}
        {filtersActive && (
          <Button variant="ghost" onClick={clearFilters} className="whitespace-nowrap min-h-[48px] lg:min-h-0">
            Clear search &amp; filters
          </Button>
        )}
      </div>

      {loadError && (
        <div className="mb-6">
          <Alert>{loadError}</Alert>
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-6 border-b border-slate-800">
          <h2 className="text-xl font-bold text-white">
            Records{loaded ? ` (${rows.length < count ? `${rows.length} of ${count}` : count})` : ''}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" aria-busy={loading}>
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 text-xs uppercase tracking-wider">
                <th className="p-4">{mod.titleLabel}</th>
                {listColumns.map((c) => (
                  <th key={c.key} className="p-4">
                    {c.label}
                  </th>
                ))}
                <th className="p-4">Status</th>
                <th className="p-4">Created</th>
                {showActions && <th className="p-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={listColumns.length + 4} className="p-6 text-center text-slate-400">
                    Loading records...
                  </td>
                </tr>
              ) : firstLoadFailed ? (
                <tr>
                  <td colSpan={listColumns.length + 4} className="p-6 text-center text-slate-400">
                    <p className="mb-3">Your records couldn't be loaded. They haven't gone anywhere.</p>
                    <Button variant="secondary" size="sm" onClick={load}>
                      Try again
                    </Button>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={listColumns.length + 4} className="p-6 text-center text-slate-400">
                    {filtersActive ? (
                      <>
                        <p className="mb-3">No records match your search.</p>
                        <Button variant="secondary" size="sm" onClick={clearFilters} className="min-h-[48px] lg:min-h-0">
                          Clear search &amp; filters
                        </Button>
                      </>
                    ) : canWrite ? (
                      `No records yet. Add your first ${sentenceLabel(recordLabel)} above.`
                    ) : (
                      'No records yet.'
                    )}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const href = detailHref(slug, row.id);
                  // From the row's own date, so it's right even if last night's automation run was missed
                  const late = overdueWord(slug, row, today);
                  // A receivable from an invoice follows it, and the database refuses any edit or delete here
                  const followsInvoice = slug === 'receivables' && !!row.invoice_id;
                  // Money history is not deleted from the list: reopen it first (paid bill, collected
                  // receivable, closed order), or free the draw by voiding its invoice.
                  const deleteLocked = (slug === 'change-orders' && row.status === 'Approved') || (slug === 'invoices' && row.status !== 'Draft') || (slug === 'payables' && row.status === 'Paid') || (slug === 'receivables' && row.status === 'Collected') || (slug === 'purchase-orders' && row.status === 'Closed') || (slug === 'progress-billing' && row.status !== 'Draft');
                  const signedLocked = (slug === 'daily-logs' && !!row.signed_at) || (slug === 'tailgate-logs' && (row.status === 'Completed' || Number(row.attendees_count) > 0)) || (slug === 'safety-inspections' && row.status === 'Signed Off') || (slug === 'loto-permits' && row.status !== 'Draft');
                  const files = filesHref(slug, row.id);
                  return (
                  <tr key={row.id} className={`transition-colors ${late ? 'bg-red-500/5 hover:bg-red-500/10' : 'hover:bg-slate-800/50'}`}>
                    <td className="p-4 font-medium text-white">
                      {href ? (
                        <Link href={href} className="hover:text-amber-400 hover:underline">
                          {row.title}
                        </Link>
                      ) : (
                        row.title
                      )}
                      {typeof row.notes === 'string' && row.notes.trim() && (
                        <details className="mt-1 font-normal">
                          <summary className="cursor-pointer text-xs font-semibold text-amber-400">Notes &amp; history</summary>
                          <p className="mt-1 whitespace-pre-wrap text-xs text-slate-300">{row.notes}</p>
                        </details>
                      )}
                      {relatedLinksFor(slug, row).length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-normal">
                          {relatedLinksFor(slug, row).map((l) => (
                            <Link key={l.href} href={l.href} className="inline-flex items-center min-h-[48px] lg:min-h-0 text-xs font-semibold text-slate-400 hover:text-amber-400 hover:underline">
                              {l.label} →
                            </Link>
                          ))}
                        </span>
                      )}
                    </td>
                    {listColumns.map((c) => (
                      <td key={c.key} className="p-4 text-slate-300">
                        {c.type === 'project' ? <ProjectCell id={row[c.key] as string | null} oldText={row.project_name as string | null} list={linkLists.project} /> : formatValue(c.type, row[c.key])}
                      </td>
                    ))}
                    <td className="p-4">
                      <Badge>{row.status}</Badge>{signedLocked && <span className="ml-2 text-xs font-semibold text-emerald-400">Signed</span>}
                      {late && late !== row.status && <span className="block sm:inline-block mt-1 sm:mt-0 sm:ml-2 text-xs font-semibold text-red-400 whitespace-nowrap">{late}</span>}
                      {tools?.facts && <RowFacts facts={tools.facts({ ...row, created_at: localDay(row.created_at) }, today).filter((f) => !late || !/late|ago|past/i.test(f.text))} />}
                    </td>
                    <td className="p-4 text-slate-400">{new Date(row.created_at).toLocaleDateString('en-CA')}</td>
                    {showActions && (
                      <td className={`p-4 text-right ${tools ? 'min-w-[16rem] space-x-2 space-y-2' : 'whitespace-nowrap space-x-2'}`}>
                        {files && (
                          <Link href={files} aria-label={`Files on ${row.title}`} className="inline-flex items-center min-h-[48px] lg:min-h-0 px-2 text-xs font-semibold text-amber-400 hover:underline">
                            Files
                          </Link>
                        )}
                        {slug === 'proposals' && (
                          <Link href={`/print/proposal/${row.id}`} className="text-xs font-semibold text-amber-400 hover:underline mr-2">
                            Print
                          </Link>
                        )}
                        {followsInvoice && (
                          <Link href={detailHref('invoices', String(row.invoice_id))!} className="text-xs font-semibold text-amber-400 hover:underline">
                            Open invoice
                          </Link>
                        )}
                        {canWrite && !signedLocked &&
                          actionsFor(tools, row).map((a) => (
                            <Button key={a.id} variant="ghost" size="sm" disabled={stepBusy || formOpen} title={formOpen ? 'Save or cancel the form first' : undefined} aria-label={`${a.label}: ${row.title}`} onClick={(e) => openStep(a, row, e.currentTarget)}>
                              {a.label}
                            </Button>
                          ))}
                        {canWrite && !mod.editOnDetail && !followsInvoice && !signedLocked && (
                          <Button variant="secondary" size="sm" onClick={() => openEdit(row)}>
                            Edit
                          </Button>
                        )}
                        {canDelete && !followsInvoice && !signedLocked && !deleteLocked && confirmingDeleteId !== row.id && (
                          <Button variant="danger" size="sm" disabled={deletingId === row.id} aria-label={`Delete: ${row.title}`} onClick={() => { setRowError(null); setConfirmingDeleteId(row.id); }}>
                            Delete
                          </Button>
                        )}
                        {canDelete && !followsInvoice && !signedLocked && !deleteLocked && confirmingDeleteId === row.id && (
                          <>
                            <span className="block text-xs text-red-300">Delete &ldquo;{row.title}&rdquo;{takesFiles ? ' and its files' : ''}? This can&rsquo;t be undone.</span>
                            <Button variant="danger" size="sm" disabled={deletingId === row.id} aria-label={`Yes, delete: ${row.title}`} onClick={() => remove(row)}>
                              {deletingId === row.id ? 'Deleting…' : 'Yes, delete'}
                            </Button>
                            <Button variant="ghost" size="sm" disabled={deletingId === row.id} onClick={() => setConfirmingDeleteId(null)}>
                              Keep it
                            </Button>
                          </>
                        )}
                        {rowError?.id === row.id && (
                          <p role="alert" className="text-left text-sm text-red-400">
                            {rowError.message}
                          </p>
                        )}
                      </td>
                    )}
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {hasMore && (
          <div className="p-4 border-t border-slate-800 text-center">
            <Button variant="secondary" disabled={loadingMore} onClick={() => fetchPage(rows.length)}>
              {loadingMore ? 'Loading...' : `Load ${Math.min(PAGE_SIZE, count - rows.length)} more`}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

/** The day a record was saved, where this person is. It is stored in UTC, where an evening's entry is already tomorrow. */
const localDay = (at: string) => new Date(at).toLocaleDateString('en-CA');

/** A project's name in a list row, linked when projects have a detail page. Unlinked old rows show their old text. */
function ProjectCell({ id, oldText, list }: { id: string | null; oldText?: string | null; list?: LinkList }) {
  if (!id) return <>{oldText || '—'}</>;
  const title = list?.options.find((o) => o.id === id)?.title ?? (list?.status === 'loading' ? '…' : 'Linked project');
  const href = detailHref('projects', id);
  return href ? (
    <Link href={href} className="hover:text-amber-400 hover:underline">
      {title}
    </Link>
  ) : (
    <>{title}</>
  );
}

function LinkInput({ def, type, list, value, error, onChange, onRetry }: { def: FieldDef; type: LinkType; list?: LinkList; value: string; error?: string; onChange: (v: string) => void; onRetry: () => void }) {
  const id = `f-${def.key}`;
  const words = LINK_WORDS[type];
  const options = list?.options ?? [];
  // A linked record past the list's limit, or one still loading, keeps its link
  const choices = [...options.map((o) => ({ value: o.id, label: o.title })), ...(value && !options.some((o) => o.id === value) ? [{ value, label: `Linked ${words.one}` }] : [])];
  return (
    <div>
      <Label htmlFor={id}>
        {def.label}
        {def.required ? ' *' : ''}
      </Label>
      <Select id={id} value={value} aria-invalid={!!error} required={def.required} onChange={(e) => onChange(e.target.value)} options={choices} placeholder={list?.status === 'ready' || list?.status === 'error' ? `No ${words.one}` : 'Loading...'} />
      {list?.status === 'error' && (
        <p className="text-sm text-slate-400 mt-1">
          The list of {words.many} could not be loaded.{' '}
          <button type="button" onClick={onRetry} className="inline-flex items-center min-h-[48px] lg:min-h-0 text-amber-400 hover:underline">
            Try again
          </button>
        </p>
      )}
      {list?.status === 'ready' && options.length === 0 && (
        <p className="text-sm text-slate-400 mt-1">
          No {words.many} yet.{' '}
          <Link href={words.href} className="text-amber-400 hover:underline">
            Add one
          </Link>
        </p>
      )}
      <FieldError message={error} />
    </div>
  );
}

function FieldInput({ def, value, error, suggestions, onChange }: { def: FieldDef; value: string | boolean | undefined; error?: string; suggestions?: string[]; onChange: (v: string | boolean) => void }) {
  const id = `f-${def.key}`;
  const label = `${def.label}${def.required ? ' *' : ''}`;
  if (def.type === 'boolean' && !def.computed) {
    return (
      <div className="md:mt-6">
        <label className="flex items-center gap-3 text-sm text-slate-300">
          <input id={id} type="checkbox" className="h-5 w-5 accent-amber-500" checked={Boolean(value)} aria-invalid={!!error} onChange={(e) => onChange(e.target.checked)} />
          {def.label}
        </label>
        <FieldError message={error} />
      </div>
    );
  }
  if (def.computed) {
    return (
      <div>
        <Label htmlFor={id}>{def.label}</Label>
        <Input id={id} value={formatValue(def.type, value)} disabled />
      </div>
    );
  }
  const common = { id, value: (value as string) ?? '', 'aria-invalid': !!error, required: def.required };
  return (
    <div className={def.type === 'textarea' ? 'md:col-span-2' : undefined}>
      <Label htmlFor={id}>{label}</Label>
      {def.type === 'textarea' ? (
        <Textarea {...common} onChange={(e) => onChange(e.target.value)} placeholder={def.placeholder} />
      ) : def.type === 'select' ? (
        <Select {...common} onChange={(e) => onChange(e.target.value)} options={def.options ?? []} placeholder="Select..." />
      ) : (
        <Input
          {...common}
          onChange={(e) => onChange(e.target.value)}
          placeholder={def.placeholder}
          type={def.type === 'money' || def.type === 'number' ? 'number' : def.type === 'date' ? 'date' : def.type === 'email' ? 'email' : def.type === 'tel' ? 'tel' : 'text'}
          step={def.type === 'money' ? '0.01' : def.type === 'number' ? 'any' : undefined}
          inputMode={def.type === 'money' || def.type === 'number' ? 'decimal' : undefined}
          list={suggestions?.length ? 'worker-names' : undefined}
        />
      )}
      <FieldError message={error} />
    </div>
  );
}

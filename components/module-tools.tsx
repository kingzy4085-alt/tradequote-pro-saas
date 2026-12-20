'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, FieldError, Input, Label, Panel, Select, Textarea } from '@/components/ui';
import type { Answers, AskField, CalcInput, Calculator, Finding, ModuleAction, ModuleSummaryData, Tone, ToolRow } from '@/lib/module-tools';

const TONE: Record<Tone, string> = { good: 'text-emerald-400', warn: 'text-amber-400', bad: 'text-red-400', plain: 'text-white' };
const MARK: Record<Finding['tone'], string> = { good: 'border-emerald-500/60', warn: 'border-amber-500/60', bad: 'border-red-500/70' };

/** Loads a module's totals. `version` goes up after each change, to load them again. `reload` can be awaited after a save/step/delete so the success notice never shows next to stale totals. */
export function useModuleSummary(slug: string, enabled: boolean, project: string, version: number) {
  const [loaded, setLoaded] = useState<{ project: string; data: ModuleSummaryData } | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (!enabled) return;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setFailed(false);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/modules/${slug}/summary${project ? `?project=${encodeURIComponent(project)}` : ''}`, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error('Could not load');
      const json = await res.json();
      if (!controller.signal.aborted) setLoaded({ project, data: json.data });
    } catch {
      if (controller.signal.aborted) return;
      // Old totals next to a fresh list would be wrong, so none are shown
      setLoaded(null);
      setFailed(true);
    } finally {
      if (inFlight.current === controller) setRefreshing(false);
    }
  }, [slug, project, enabled]);
  useEffect(() => {
    if (!enabled) return;
    void reload();
    return () => inFlight.current?.abort();
  }, [enabled, reload, version]);
  // Another project's totals are never shown as this one's
  return { data: loaded?.project === project ? loaded.data : null, failed, refreshing, reload };
}

/** The figures above the list. One with statuses behind it filters the list when tapped. */
export function ModuleSummary({ data, failed, refreshing, active, onFilter }: { data: ModuleSummaryData | null; failed: boolean; refreshing?: boolean; active: string[]; onFilter: (statuses: string[]) => void }) {
  if (failed) return <p className="mb-6 text-sm text-slate-400">The totals for this page couldn’t be loaded. Your records below are not affected.</p>;
  const tiles = data?.tiles ?? Array.from({ length: 4 }, () => null);
  return (
    <section aria-label="Totals" aria-busy={!data || !!refreshing} className="mb-6">
      {refreshing && data && <p className="mb-2 text-xs text-slate-400" aria-live="polite">Updating totals…</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px rounded-2xl overflow-hidden border border-slate-800 bg-slate-800">
        {tiles.map((t, i) => {
          if (!t) return <div key={i} className="bg-slate-900 p-4 sm:p-5 h-[6.5rem]" />;
          const on = !!t.statuses && t.statuses.length === active.length && t.statuses.every((s) => active.includes(s));
          const body = (
            <>
              <span className="block text-xs text-slate-400">{t.label}</span>
              <span className={`block mt-1 text-lg sm:text-2xl font-bold tabular-nums ${TONE[t.tone ?? 'plain']}`}>{t.value.length > 11 ? t.value.replace(/\.\d\d$/, '') : t.value}</span>
              {t.caption && <span className="block mt-1 text-xs text-slate-400">{t.caption}</span>}
            </>
          );
          return t.statuses ? (
            <button key={t.label} type="button" aria-pressed={on} onClick={() => onFilter(on ? [] : t.statuses!)} className={`flex flex-col items-start text-left p-4 sm:p-5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500 ${on ? 'bg-slate-800' : 'bg-slate-900 hover:bg-slate-800/70'}`}>
              {body}
            </button>
          ) : (
            <div key={t.label} className="bg-slate-900 p-4 sm:p-5">
              {body}
            </div>
          );
        })}
      </div>
      {!!data?.findings.length && (
        <ul className="mt-3 space-y-2">
          {data.findings.map((f, i) => (
            <li key={i} className={`border-l-2 pl-3 py-1 text-sm text-slate-300 ${MARK[f.tone]}`}>
              {f.text}
            </li>
          ))}
        </ul>
      )}
      {data?.countedFirst && <p className="mt-2 text-xs text-slate-400">Counted from your newest {data.countedFirst.toLocaleString('en-CA')} records.</p>}
    </section>
  );
}

/** The short facts under a record's status. */
export function RowFacts({ facts }: { facts: Finding[] }) {
  return (
    <>
      {facts.map((f) => (
        <span key={f.text} className={`block mt-1 text-xs font-semibold ${TONE[f.tone]}`}>
          {f.text}
        </span>
      ))}
    </>
  );
}

const inputType = (t: AskField['type'] | CalcInput['type']) => (t === 'date' ? 'date' : t === 'text' ? 'text' : 'number');

/**
 * Crew names for assignee pickers, role-scoped server-side (foreman and up
 * see the crew, crew see only themselves; names only, never rates). Empty
 * when the list cannot load — the field stays free text either way, so a
 * subtrade or a name not on the crew list can still be typed.
 */
export function useWorkerNames(enabled: boolean): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch('/api/link-options?type=worker', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((j) => {
        if (live) setNames(((j.data ?? []) as { title?: unknown }[]).map((o) => String(o.title ?? '')).filter(Boolean));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled]);
  return names;
}

/** Asks what a step needs, then takes it. A step that needs nothing is taken straight away by the caller. */
export function ActionForm({ action, row, today, busy, error, errors, onCancel, onSubmit }: { action: ModuleAction; row: ToolRow; today: string; busy: boolean; error: string; errors: Record<string, string>; onCancel: () => void; onSubmit: (answers: Answers) => void }) {
  const ask = action.ask ?? [];
  const workerNames = useWorkerNames(ask.some((f) => f.key === 'who'));
  const [answers, setAnswers] = useState<Answers>(() => Object.fromEntries(ask.map((f) => [f.key, f.initial?.(row, today) ?? ''])));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    box.current?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
  }, []);
  const set = (key: string, value: string) => setAnswers((a) => ({ ...a, [key]: value }));
  return (
    <div ref={box} className="mb-6">
      <Panel title={`${action.label}: ${row.title}`}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(answers);
          }}
        >
          {error && (
            <div className="mb-4">
              <Alert>{error}</Alert>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ask.map((f) => {
              const id = `a-${f.key}`;
              const common = { id, value: answers[f.key], 'aria-invalid': !!errors[f.key], required: f.required };
              return (
                <div key={f.key} className={f.type === 'textarea' ? 'md:col-span-2' : undefined}>
                  <Label htmlFor={id}>{`${f.label}${f.required ? ' *' : ''}`}</Label>
                  {f.type === 'textarea' ? (
                    <Textarea {...common} rows={2} maxLength={2000} onChange={(e) => set(f.key, e.target.value)} />
                  ) : f.type === 'select' ? (
                    <Select {...common} options={f.options ?? []} placeholder="Select..." onChange={(e) => set(f.key, e.target.value)} />
                  ) : (
                    <Input {...common} type={inputType(f.type)} inputMode={f.type === 'number' || f.type === 'money' ? 'decimal' : undefined} step={f.type === 'money' ? '0.01' : f.type === 'number' ? 'any' : undefined} min={f.min} placeholder={f.placeholder} maxLength={300} list={f.key === 'who' && workerNames.length ? 'worker-names' : undefined} onChange={(e) => set(f.key, e.target.value)} />
                  )}
                  {f.key === 'who' && workerNames.length > 0 && (
                    <datalist id="worker-names">
                      {workerNames.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  )}
                  <FieldError message={errors[f.key]} />
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-3 mt-6">
            <Button variant="ghost" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving...' : action.label}
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}

/** A module's calculator, closed until it's wanted. `onUse` starts a new record from the result. */
export function ModuleCalculator({ calculator, today, onUse, useLabel = 'Start a record with this' }: { calculator: Calculator; today: string; useLabel?: string; onUse?: (fill: Record<string, string>) => void }) {
  const [values, setValues] = useState<Answers>(() => Object.fromEntries(calculator.inputs.map((i) => [i.key, i.initial ?? ''])));
  const [touched, setTouched] = useState(false);
  const result = calculator.run(values, today);
  const set = (key: string, value: string) => {
    setTouched(true);
    setValues((v) => ({ ...v, [key]: value }));
  };
  return (
    <details className="mb-6 bg-slate-900 border border-slate-800 rounded-2xl group">
      <summary className="cursor-pointer list-none min-h-[48px] flex items-center justify-between gap-4 px-5 py-3 text-sm font-semibold text-slate-200 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">
        <span>
          <span className="text-amber-400">Calculator</span> {calculator.title}
        </span>
        <span aria-hidden="true" className="text-slate-400 transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="px-5 pb-5">
        <p className="text-sm text-slate-400 mb-4 max-w-prose">{calculator.help}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {calculator.inputs.map((i) => (
            <div key={i.key}>
              <Label htmlFor={`c-${i.key}`}>{i.label}</Label>
              {i.type === 'select' ? (
                <Select id={`c-${i.key}`} value={values[i.key]} options={i.options ?? []} onChange={(e) => set(i.key, e.target.value)} />
              ) : (
                <Input id={`c-${i.key}`} type={inputType(i.type ?? 'number')} inputMode={i.type === 'date' ? undefined : 'decimal'} step="any" value={values[i.key]} placeholder={i.placeholder} onChange={(e) => set(i.key, e.target.value)} />
              )}
            </div>
          ))}
        </div>
        <div aria-live="polite" className="mt-5">
          {typeof result === 'string' ? (
            <p className="text-sm text-slate-400">{touched ? result : 'Fill in the figures to see the answer.'}</p>
          ) : (
            <>
              <dl className="flex flex-wrap gap-x-10 gap-y-4">
                {result.lines.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-slate-400">{label}</dt>
                    <dd className="text-lg font-bold text-white tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {result.note && <p className="mt-3 text-sm text-amber-200 max-w-prose">{result.note}</p>}
              {onUse && result.fill && (
                <Button variant="secondary" className="mt-4" onClick={() => onUse(result.fill!)}>
                  {useLabel}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </details>
  );
}

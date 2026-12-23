'use client';

// Picker for document/terms template starters (lib/document-templates.ts).
// Separate from the estimate/proposal editors: it edits one plain-text terms
// value through onChange, and the host form owns saving. Starters are
// labelled as not legal advice, placeholders are filled here or left visible
// with a warning, and appending never overwrites the company's own wording.

import { useMemo, useState } from 'react';
import { Alert, Badge, Button, Input, Label, Select } from '@/components/ui';
import {
  DOCUMENT_KIND_LABEL,
  DOCUMENT_TRADE_LABEL,
  KNOWN_PLACEHOLDERS,
  MAX_TERMS_CHARS,
  NOT_LEGAL_ADVICE,
  applyTemplateToText,
  renderDocumentTemplate,
  scanPlaceholders,
  searchDocumentTemplates,
  validateTermsText,
  type DocumentTemplateKind,
  type DocumentTrade,
  type PlaceholderKey,
} from '@/lib/document-templates';

const TRADES = Object.keys(DOCUMENT_TRADE_LABEL) as DocumentTrade[];
const KINDS = Object.keys(DOCUMENT_KIND_LABEL) as DocumentTemplateKind[];

export default function DocumentTemplatePicker({
  value,
  onChange,
  disabled = false,
  companyName = '',
  province = '',
  holdbackPercent = '',
}: {
  /** Current terms text the starter would be appended to / replace. */
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  companyName?: string;
  province?: string;
  holdbackPercent?: string;
}) {
  const [open, setOpen] = useState(false);
  const [trade, setTrade] = useState<DocumentTrade>('electrical');
  const [kind, setKind] = useState<string>('');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [fills, setFills] = useState<Partial<Record<PlaceholderKey, string>>>({});
  const [note, setNote] = useState('');

  const results = useMemo(() => searchDocumentTemplates(query, trade, (kind || undefined) as DocumentTemplateKind | undefined), [query, trade, kind]);
  const selected = results.find((t) => t.id === selectedId) ?? results[0];
  const placeholders = selected ? scanPlaceholders(selected.body).known : [];

  const fillValue = (key: PlaceholderKey): string =>
    fills[key] ?? (key === 'company_name' ? companyName : key === 'province' ? province : key === 'holdback_percent' ? holdbackPercent : '');

  const rendered = selected
    ? renderDocumentTemplate(selected.body, Object.fromEntries(placeholders.map((k) => [k, fillValue(k)])))
    : null;

  const currentIssues = useMemo(() => (value.trim() ? validateTermsText(value) : []), [value]);

  function apply(mode: 'append' | 'replace') {
    if (!selected || !rendered) return;
    if (mode === 'replace' && value.trim() && !window.confirm('Replace your current terms with this starter? Your current wording will be removed from the box (nothing is saved until you save the form).')) return;
    const result = applyTemplateToText(value, rendered.text, mode);
    if (!result.added) {
      setNote(result.problem ?? 'Nothing was added.');
      return;
    }
    onChange(result.text);
    setNote(
      rendered.complete
        ? `Added "${selected.title}". Edit it to fit your company, delete the review note, then save.`
        : `Added "${selected.title}", but ${[...rendered.missing, ...rendered.unknown].map((k) => `{{${k}}}`).join(', ')} still needs filling in — it is left visible in the text so it cannot print as a blank.`,
    );
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={disabled} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide wording starters' : 'Start from a wording template'}
        </Button>
        <span className="text-xs text-slate-400">
          {value.length.toLocaleString('en-CA')} / {MAX_TERMS_CHARS.toLocaleString('en-CA')} characters
        </span>
      </div>

      {currentIssues.length > 0 && (
        <Alert tone="info">
          <span className="block font-semibold">Check your current terms before saving:</span>
          <ul className="list-disc pl-5 mt-1 space-y-1">
            {currentIssues.map((i) => (
              <li key={`${i.code}-${i.message}`}>{i.message}</li>
            ))}
          </ul>
        </Alert>
      )}

      {open && (
        <div className="border border-slate-800 rounded-xl p-4 space-y-4">
          <Alert tone="info">{NOT_LEGAL_ADVICE}</Alert>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="doc-template-trade">Trade</Label>
              <Select
                id="doc-template-trade"
                options={TRADES.map((t) => ({ value: t, label: DOCUMENT_TRADE_LABEL[t] }))}
                value={trade}
                disabled={disabled}
                onChange={(e) => {
                  setTrade(e.target.value as DocumentTrade);
                  setSelectedId('');
                }}
              />
            </div>
            <div>
              <Label htmlFor="doc-template-kind">Kind</Label>
              <Select
                id="doc-template-kind"
                options={[{ value: '', label: 'All kinds' }, ...KINDS.map((k) => ({ value: k, label: DOCUMENT_KIND_LABEL[k] }))]}
                value={kind}
                disabled={disabled}
                onChange={(e) => {
                  setKind(e.target.value);
                  setSelectedId('');
                }}
              />
            </div>
            <div>
              <Label htmlFor="doc-template-search">Search starters</Label>
              <Input id="doc-template-search" type="search" value={query} disabled={disabled} placeholder="e.g. holdback" onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>

          {results.length === 0 ? (
            <p className="text-sm text-slate-400">No starters match that search. Clear the search or pick another kind.</p>
          ) : (
            <ul className="divide-y divide-slate-800 border border-slate-800 rounded-xl max-h-72 overflow-y-auto">
              {results.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected?.id === t.id}
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3 min-h-[48px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 ${selected?.id === t.id ? 'bg-slate-800' : 'hover:bg-slate-800/60'}`}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-white font-semibold">{t.title}</span>
                      <Badge>{DOCUMENT_KIND_LABEL[t.kind]}</Badge>
                      <span className="text-xs text-slate-500">v{t.version}</span>
                    </span>
                    <span className="block text-sm text-slate-400 mt-1">{t.summary}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selected && rendered && (
            <>
              {placeholders.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-3">
                  {placeholders.map((key) => (
                    <div key={key}>
                      <Label htmlFor={`doc-template-fill-${key}`}>{KNOWN_PLACEHOLDERS[key].label}</Label>
                      <Input
                        id={`doc-template-fill-${key}`}
                        value={fillValue(key)}
                        disabled={disabled}
                        placeholder={`e.g. ${KNOWN_PLACEHOLDERS[key].example}`}
                        onChange={(e) => setFills((f) => ({ ...f, [key]: e.target.value }))}
                      />
                    </div>
                  ))}
                </div>
              )}
              {!rendered.complete && (
                <Alert tone="info">
                  Still unfilled: {[...rendered.missing, ...rendered.unknown].map((k) => `{{${k}}}`).join(', ')}. Unfilled placeholders stay visible in the text — fill them above or edit them out after adding, so they never print as blanks.
                </Alert>
              )}
              <div>
                <Label htmlFor="doc-template-preview">Preview (plain text, exactly as it will be added)</Label>
                <pre id="doc-template-preview" className="whitespace-pre-line break-words text-sm text-slate-300 bg-slate-950 border border-slate-800 rounded-xl p-4 max-h-80 overflow-y-auto">
                  {rendered.text}
                </pre>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button disabled={disabled} onClick={() => apply('append')}>
                  Add to my terms
                </Button>
                <Button variant="secondary" disabled={disabled} onClick={() => apply('replace')}>
                  Replace my terms
                </Button>
              </div>
            </>
          )}
          {note && <Alert tone="success">{note}</Alert>}
        </div>
      )}
    </div>
  );
}

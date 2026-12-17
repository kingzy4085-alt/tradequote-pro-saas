'use client';

// The free quote check. The list someone pastes or opens stays on their own device: it is never sent.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CircleAlert, TriangleAlert, Upload } from 'lucide-react';
import { useInApp } from '@/components/calc/in-app';
import { noteAttribution } from '@/lib/attribution';
import { labourCost } from '@/lib/costbook';
import type { LabourClass } from '@/lib/costbook/types';
import { PROVINCES } from '@/lib/provinces';
import { checkQuote, usualParts, type Finding } from '@/lib/quote-check';
import { sampleChoice } from '@/lib/starter-estimate';
import EmailBreakdown from './email-breakdown';
import { JOB_TEMPLATES, getTemplate } from './job-templates';
import { BTN_PRIMARY, money } from './ui';

const field = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 min-h-[48px]';
const CLASS: Record<string, LabourClass> = { electrical: 'electrician', plumbing: 'plumber', hvac: 'hvac_mechanic', carpentry: 'carpenter' };
const MAX_FILE = 500_000;
const pos = (s: string, max = 1e9) => Math.min(Math.max(Number.isFinite(Number(s)) ? Number(s) : 0, 0), max);
const hourCost = (job: string, province: string) => String(labourCost(CLASS[getTemplate(job).trade], province).total);

const LOOK = {
  fix: { icon: TriangleAlert, tone: 'border-red-500/40 bg-red-500/10', mark: 'text-red-300', word: 'Fix' },
  check: { icon: CircleAlert, tone: 'border-amber-500/40 bg-amber-500/10', mark: 'text-amber-300', word: 'Check' },
  ok: { icon: Check, tone: 'border-emerald-500/40 bg-emerald-500/10', mark: 'text-emerald-300', word: 'Good' },
} as const;

function Result({ f }: { f: Finding }) {
  const { icon: Icon, tone, mark, word } = LOOK[f.level];
  return (
    <li className={`flex gap-3 rounded-xl border p-4 ${tone}`}>
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${mark}`} aria-label={word} />
      <div className="min-w-0">
        <p className="font-semibold text-white">{f.title}</p>
        <p className="mt-1 text-sm text-slate-300">{f.detail}</p>
      </div>
    </li>
  );
}

export default function QuoteCheck() {
  const app = useInApp();
  const inApp = app !== null;
  const start = sampleChoice(app?.trade ?? 'electrical', app?.province ?? 'SK');
  const [job, setJob] = useState(start.job);
  const [province, setProvince] = useState(start.region);
  const [materials, setMaterials] = useState('900');
  const [hours, setHours] = useState('10');
  const [cost, setCost] = useState(() => hourCost(start.job, start.region));
  const [price, setPrice] = useState('1600');
  const [tax, setTax] = useState('80');
  const [want, setWant] = useState('25');
  const [list, setList] = useState('');
  const [sample, setSample] = useState(true);
  const [fileNote, setFileNote] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const trade = getTemplate(job).trade;
  useEffect(() => {
    if (!inApp) noteAttribution({ tool: 'quote-check', trade, province });
  }, [inApp, trade, province]);

  const i = { province, trade, materials: pos(materials), hours: pos(hours, 1e5), hourCost: pos(cost, 1000), price: pos(price), tax: pos(tax), wantMarginPct: pos(want, 95) };
  const r = checkQuote(i);
  const parts = list.trim() ? usualParts(job, list) : [];
  const missing = parts.filter((p) => !p.seen);
  const typed = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setSample(false);
    set(e.target.value);
  };

  async function open(f: File | undefined) {
    if (!f) return;
    if (!/\.(csv|txt|tsv)$/i.test(f.name) || f.size > MAX_FILE) return setFileNote('Open a CSV or text file under 500 KB. From Excel or Google Sheets, save as CSV, or copy the cells and paste them here.');
    setList(await f.text());
    setFileNote(`${f.name} opened. It stays on your device.`);
  }

  const num = (id: string, label: string, value: string, set: (v: string) => void, hint?: string) => (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-300">{label}</label>
      <input id={id} type="number" inputMode="decimal" min={0} step="any" value={value} onChange={typed(set)} className={field} />
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-6" data-testid="quote-check">
      {sample && <p className="mb-4 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-300">These are sample numbers. Type over them with a quote you sent.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="qc-job" className="mb-1 block text-sm font-semibold text-slate-300">Closest job</label>
          <select id="qc-job" value={job} onChange={(e) => { setJob(e.target.value); setCost(hourCost(e.target.value, province)); }} className={field}>
            {JOB_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="qc-prov" className="mb-1 block text-sm font-semibold text-slate-300">Province or territory</label>
          <select id="qc-prov" value={province} onChange={(e) => { setProvince(e.target.value); setCost(hourCost(job, e.target.value)); }} className={field}>
            {PROVINCES.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
        </div>
        {num('qc-mat', 'What the materials cost you ($)', materials, setMaterials)}
        {num('qc-hours', 'Labour hours', hours, setHours)}
        {num('qc-cost', 'What an hour costs you ($)', cost, setCost, 'Wage plus CPP, EI, WCB and vacation. Starts at a typical figure and resets when you change the job or province.')}
        {num('qc-want', 'Margin you want (%)', want, setWant, 'Share of the price left after materials and labour.')}
        {num('qc-price', 'Your price before tax ($)', price, setPrice)}
        {num('qc-tax', 'Sales tax on your quote ($)', tax, setTax)}
      </div>

      <h2 className="mt-6 text-xl font-bold text-white">What we found</h2>
      <ul className="mt-3 space-y-3" aria-live="polite">{r.findings.map((f) => <Result key={f.id} f={f} />)}</ul>
      <p className="mt-3 text-sm text-slate-400">Cost {money(r.cost)}: {money(i.materials)} materials and {money(r.labour)} labour.</p>

      <div className="mt-6 border-t border-slate-800 pt-5">
        <label htmlFor="qc-list" className="block text-xl font-bold text-white">Did you leave anything out?</label>
        <p className="mt-1 text-sm text-slate-300">Paste the lines from your quote or spreadsheet, or open a CSV. Your list stays on your device and is not sent to us.</p>
        <textarea id="qc-list" rows={5} value={list} onChange={(e) => { setList(e.target.value); setFileNote(''); }} placeholder={'200A panel, 1, 345\nBreakers, 14, 210\nWire'} className={`${field} mt-3`} />
        <input ref={file} type="file" accept=".csv,.txt,.tsv" className="hidden" aria-label="Open a CSV file" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
        <button type="button" onClick={() => file.current?.click()} className="mt-2 inline-flex min-h-[48px] items-center gap-2 text-sm font-semibold text-amber-300 hover:text-amber-200"><Upload className="h-4 w-4" aria-hidden /> Open a CSV file</button>
        {fileNote && <p role="status" className="text-sm text-slate-300">{fileNote}</p>}
        {parts.length > 0 && (
          <div className="mt-3" data-testid="usual-parts">
            <p className="font-semibold text-white">{missing.length ? `${missing.length} usual ${missing.length === 1 ? 'part' : 'parts'} not seen in your list` : 'Every usual part is in your list'}</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {parts.map((p) => (
                <li key={p.id} className={`flex items-center gap-2 text-sm ${p.seen ? 'text-slate-400' : 'font-semibold text-amber-200'}`}>
                  {p.seen ? <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-label="In your list" /> : <CircleAlert className="h-4 w-4 shrink-0 text-amber-300" aria-label="Not seen" />}
                  {p.label}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-400">Matched by name against a typical {getTemplate(job).name.toLowerCase()}. You may not need every part, and yours may go by another name.</p>
          </div>
        )}
      </div>

      <EmailBreakdown request={{ kind: 'quote-check', ...i, job, missing: missing.map((p) => p.id) }} />
      {!app && <div className="mt-4">
        <Link href="/signup" className={`${BTN_PRIMARY} w-full`}>Start free trial <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        <p className="mt-2 text-center text-sm text-slate-400">Parts, labour, tax and holdback are worked out as you build the quote.</p>
      </div>}
    </div>
  );
}

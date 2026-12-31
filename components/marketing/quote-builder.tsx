'use client';

// The live quote builder on the landing page: pick a job, a region, a labour rate and a markup, and the
// estimate updates as you type. Every figure comes from buildQuote, which uses the real cost engine.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { noteAttribution } from '@/lib/attribution';
import { planPriceLabel } from '@/lib/plan';
import { provinceFromParams } from '@/lib/provinces';
import { useTrackUse } from '@/lib/track';
import { COSTBOOK_AS_OF, REGIONS } from '@/lib/costbook';
import { quoteFromParams, quoteToParams, type QuoteChoice } from '@/lib/quote-link';
import EmailBreakdown, { CopyLink } from './email-breakdown';
import { JOB_TEMPLATES, getTemplate } from './job-templates';
import { buildQuote } from './quote-math';
import { TEMPLATE_ICONS } from './template-icons';
import { BTN_PRIMARY, money, money0 } from './ui';
import { TrialCta } from './trial-cta';

const field = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base lg:text-sm text-white focus:outline-none focus:border-amber-500 min-h-[48px] lg:min-h-0';
const TRADE_WORD = { electrical: 'electrician', plumbing: 'plumber', hvac: 'HVAC mechanic', carpentry: 'carpenter' } as const;
const lab = 'block text-xs font-semibold text-slate-400 mb-1';

/**
 * `locked` keeps it on `initialTemplate`, for a page about that one job. It also offers the link and the email.
 * `initialRegion` opens it on that costbook region (AB, or a city like AB-CALGARY) instead of the job's default. A shared or ?province= link still wins.
 */
export default function QuoteBuilder({ initialTemplate = JOB_TEMPLATES[0].id, compact = false, locked = false, initialRegion }: { initialTemplate?: string; compact?: boolean; locked?: boolean; initialRegion?: string }) {
  const [templateId, setTemplateId] = useState(initialTemplate);
  const template = getTemplate(templateId);
  const [region, setRegion] = useState(initialRegion ?? template.defaultRegion);
  // Null means the typical number for this job and region; a number is the visitor's own, and nothing but them changes it
  const [markup, setMarkup] = useState<number | null>(null);
  const [size, setSize] = useState(template.scale.default);
  const [rate, setRate] = useState<number | null>(null);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [showAll, setShowAll] = useState(false);
  const [option, setOption] = useState(template.option?.default);
  const [touched, setTouched] = useState(false);

  // A shared link opens on the same quote; one that only names a province opens there. Read after mount: the page itself is static.
  useEffect(() => {
    const link = new URLSearchParams(window.location.search);
    const shared = quoteFromParams(link);
    if (!shared || (locked && shared.job !== initialTemplate)) {
      const province = provinceFromParams(link);
      if (province) setRegion(province);
      return;
    }
    const t = getTemplate(shared.job);
    setTemplateId(t.id);
    setRegion(shared.region);
    setMarkup(shared.markup === undefined || shared.markup === t.defaultMarkup ? null : shared.markup);
    setSize(shared.size ?? t.scale.default);
    setRate(shared.rate ?? null);
    setOption(t.option?.choices.some((c) => c.id === shared.option) ? shared.option : t.option?.default);
    setQty(Object.fromEntries(Object.entries(shared.qty ?? {}).map(([i, n]) => [Number(i), n])));
    setTouched(true);
  }, [initialTemplate, locked]);

  const quote = useMemo(
    () => buildQuote({ templateId, region, markupPct: markup ?? template.defaultMarkup, size, option, labourRate: rate ?? undefined, qty }),
    [templateId, region, markup, template.defaultMarkup, size, option, rate, qty]
  );
  const choice: QuoteChoice = { job: templateId, region, size: quote.size, option, markup: quote.markupPct, rate: rate ?? undefined, qty: Object.keys(qty).length ? Object.fromEntries(Object.entries(qty)) : undefined };
  const params = quoteToParams(choice).toString();

  // Remember the quote for signup, but only once the visitor has changed something
  useEffect(() => {
    if (touched) noteAttribution({ quote: params, trade: template.trade, province: quote.province, tool: templateId });
  }, [touched, params, template.trade, quote.province, templateId]);
  const used = useTrackUse(templateId, { trade: template.trade, province: quote.province });
  const t = quote.totals;
  const rows = showAll ? quote.rows : quote.rows.slice(0, compact ? 5 : 6);
  const hiddenMaterial = quote.rows.slice(rows.length).reduce((s, r) => s + r.material, 0);
  const calcName = quote.parts.find((p) => p.calcName)?.calcName;

  function pick(id: string) {
    const next = getTemplate(id);
    setTemplateId(id);
    setSize(next.scale.default);
    setOption(next.option?.default);
    setQty({});
  }

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/40 overflow-clip" data-testid="quote-builder" onChange={() => { setTouched(true); used(); }} onClick={() => setTouched(true)}>
      <div className="tq-hazard h-1.5" aria-hidden />
      <div className="p-4 sm:p-5">
        {!locked && <p className="text-sm font-semibold text-white">Build a quote. Change anything.</p>}
        {!locked && <div role="radiogroup" aria-label="Job" className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {JOB_TEMPLATES.map((j) => {
            const Icon = TEMPLATE_ICONS[j.icon];
            const on = j.id === templateId;
            return (
              <button
                key={j.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(j.id)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs sm:text-sm font-semibold min-h-[48px] lg:min-h-0 transition-colors ${on ? 'border-amber-500 bg-amber-500/10 text-amber-200' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className="leading-tight">{j.name}</span>
              </button>
            );
          })}
        </div>}

        {/* The answer comes first and stays in sight: at the end of the card, a change on a phone moved a price two
            screens away. It is pinned only inside this block, so it lets go before the same total ends the breakdown. */}
        <div className={locked ? '-mt-4 sm:-mt-5' : 'mt-3'}>
          <div className="tq-pin -mx-4 border-b border-slate-700 bg-slate-900 px-4 py-3 sm:-mx-5 sm:px-5" data-testid="qb-price">
            <div className="flex items-end justify-between gap-3">
              <span className="text-sm font-semibold text-slate-300">Total to the client</span>
              <span key={Math.round(t.total * 100)} className="tq-flash text-3xl font-extrabold leading-none tabular-nums text-amber-400 sm:text-4xl">{money(t.total)}</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">{Math.round(t.labourHours)} h labour, {money0(t.material)} materials, {quote.markupPct}% markup, {quote.taxPct}% tax</p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
            {template.option && (
              <div className="col-span-2 sm:col-span-3">
                <label className={lab} htmlFor="qb-option">{template.option.label}</label>
                <select id="qb-option" className={field} value={option} onChange={(e) => { setOption(e.target.value); setQty({}); }}>
                  {template.option.choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
            <div className="col-span-2 sm:col-span-3">
              <label className={lab} htmlFor="qb-size">
                {template.scale.label}: <span className="text-amber-300">{size} {template.scale.unit}</span>
              </label>
              <input id="qb-size" type="range" className="tq-range" min={template.scale.min} max={template.scale.max} step={template.scale.step} value={size} onChange={(e) => { setSize(Number(e.target.value)); setQty({}); }} />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className={lab} htmlFor="qb-region">Province or city</label>
              <select id="qb-region" className={field} value={region} onChange={(e) => setRegion(e.target.value)}>
                {REGIONS.map((r) => (
                  <option key={r.code} value={r.code}>{r.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={lab} htmlFor="qb-rate">Labour $/h</label>
              <input id="qb-rate" className={field} inputMode="decimal" type="number" min={0} step={1} value={(rate ?? quote.suggestedRate) || ''} placeholder="0" onChange={(e) => setRate(e.target.value === '' ? 0 : Number(e.target.value))} />
            </div>
            <div>
              <label className={lab} htmlFor="qb-markup">Markup %</label>
              <input id="qb-markup" className={field} inputMode="decimal" type="number" min={0} max={100} step={1} value={(markup ?? template.defaultMarkup) || ''} placeholder="0" onChange={(e) => setMarkup(e.target.value === '' ? 0 : Number(e.target.value))} />
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {rate === null && markup === null ? (
              <>Labour starts at a typical {TRADE_WORD[template.trade]} rate for {quote.provinceName}. Type your own and it stays.</>
            ) : (
              <>
                Your own {[rate !== null && 'labour rate', markup !== null && 'markup'].filter(Boolean).join(' and ')} will stay when you change the province or the job.{' '}
                <button type="button" onClick={() => { setRate(null); setMarkup(null); }} className="inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200 lg:min-h-0">Use typical numbers</button>
              </>
            )}
          </p>

          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70">
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800 text-xs text-slate-400">
              <span>{calcName ? `Sized by the ${calcName}` : 'Typical scope. Edit any quantity.'}</span>
              <span className="shrink-0 font-semibold text-slate-300">Materials cost</span>
            </div>
            <ul className="divide-y divide-slate-800/70" data-testid="qb-lines">
              {rows.map(({ line: l, material }, i) => (
                <li key={`${l.code}-${i}`} className="grid items-center gap-x-3 gap-y-1 px-3 py-2 text-sm sm:grid-cols-[1fr_auto] sm:py-1.5">
                  <span className="min-w-0 text-slate-200">{l.description}</span>
                  <span className="flex items-center gap-2 justify-self-end">
                    <input
                      aria-label={`Quantity: ${l.description}`}
                      type="number"
                      min={0}
                      inputMode="decimal"
                      value={l.quantity || ''}
                      placeholder="0"
                      onChange={(e) => setQty({ ...qty, [i]: e.target.value === '' ? 0 : Number(e.target.value) })}
                      className="w-20 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-right text-base lg:text-xs text-white min-h-[48px] lg:min-h-0"
                    />
                    <span className="w-8 text-xs text-slate-400">{l.unit}</span>
                    <span className="w-20 text-right font-medium tabular-nums text-slate-100">{money(material)}</span>
                  </span>
                </li>
              ))}
            </ul>
            {quote.rows.length > rows.length && (
              <button type="button" onClick={() => setShowAll(true)} className="w-full border-t border-slate-800 px-3 py-2 text-xs font-semibold text-amber-300 hover:text-amber-200 min-h-[48px] lg:min-h-0">
                Show the other {quote.rows.length - rows.length} lines ({money(hiddenMaterial)})
              </button>
            )}
          </div>

          <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5 text-sm" data-testid="qb-totals">
            <dt className="text-slate-400">Materials, {quote.rows.length} lines</dt>
            <dd className="text-right tabular-nums text-slate-200">{money(t.material)}</dd>
            <dt className="text-slate-400">Labour, about {Math.round(t.labourHours)} h at {money(quote.labourRate)}</dt>
            <dd className="text-right tabular-nums text-slate-200">{money(t.labour)}</dd>
            <dt className="text-slate-400">Markup {quote.markupPct}% on materials and labour</dt>
            <dd className="text-right tabular-nums text-slate-200">{money(t.markup)}</dd>
            <dt className="border-t border-slate-800 pt-1.5 text-slate-300">Subtotal before tax</dt>
            <dd className="border-t border-slate-800 pt-1.5 text-right tabular-nums text-slate-100">{money(t.beforeTax)}</dd>
            <dt className="text-slate-400">Tax {quote.taxPct}% ({quote.province})</dt>
            <dd className="text-right tabular-nums text-slate-200">{money(t.tax)}</dd>
          </dl>
        </div>
        <div className="mt-3 flex items-end justify-between gap-3 border-t border-slate-700 pt-3">
          <span className="text-sm font-semibold text-slate-300">Total to the client</span>
          <span className="text-xl font-extrabold tabular-nums text-amber-400" data-testid="qb-total">{money(t.total)}</span>
        </div>
        {quote.unpriced && <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">Reference prices for this job are not loaded yet, so the figures read zero until they are. Quantities and the rate still work.</p>}
        {quote.taxNote && <p className="mt-2 text-xs text-slate-400">{quote.taxNote}</p>}
        <p className="mt-3 text-xs text-slate-400">Reference prices are dated baselines ({COSTBOOK_AS_OF}) for {quote.materialsName}. Confirm with your supplier before you send it.</p>
        <div className="mt-5" data-testid="qb-trial">
          <TrialCta placement="quote-builder" href={`/signup?${params}`} className={`${BTN_PRIMARY} w-full`}>Start free trial with this quote</TrialCta>
          <p className="mt-3 text-sm text-slate-300">
            It opens in your account as an estimate you can turn into a proposal your client signs. 7 days free, no credit card, then {planPriceLabel()} CAD a month for the whole crew if you subscribe.
          </p>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-6">
          <Link href={`/demo?${params}`} className="inline-flex min-h-[48px] items-center text-sm font-semibold text-amber-300 hover:text-amber-200">See this quote signed and billed in the demo</Link>
          {locked && <CopyLink params={params} />}
        </div>
        {locked && <EmailBreakdown request={{ kind: 'job', quote: choice }} />}
      </div>
    </div>
  );
}

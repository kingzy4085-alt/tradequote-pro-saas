// The "email me this breakdown" message for the public calculators. The browser sends only the choices; every
// figure and every word is worked out here, so the form can't be used to send someone else's text.
import { z } from 'zod';
import { JOB_PAGES } from '@/app/free-calculators/jobs';
import { buildQuote } from '@/components/marketing/quote-math';
import { money } from '@/components/marketing/ui';
import { changeOrderTotals } from '@/lib/billing-math';
import { COSTBOOK_AS_OF, getRegion } from '@/lib/costbook';
import { holdbackBreakdown, hourlyBreakdown, markupBreakdown, markupForMargin, progressClaim } from '@/lib/money-tools';
import { QuoteChoiceSchema, quoteOptions, quoteToParams } from '@/lib/quote-link';

const n = (max = 1e9) => z.coerce.number().finite().min(0).max(max);
const pct = (max = 100) => n(max);

export const BreakdownSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('job'), quote: QuoteChoiceSchema }),
  z.object({ kind: z.literal('holdback'), billed: n(), holdbackPct: pct(), taxPct: pct(), taxHoldbackNow: z.boolean() }),
  z.object({ kind: z.literal('markup'), cost: n(), markupPct: pct(1000), marginPct: pct(95) }),
  z.object({ kind: z.literal('hourly'), wage: n(1000), burdenPct: pct(300), billablePct: pct(), overheadPct: pct(500), profitPct: pct(500) }),
  z.object({ kind: z.literal('progress'), contract: n(), changeOrders: z.coerce.number().finite().min(-1e9).max(1e9), percentComplete: pct(), previouslyBilled: n(), holdbackPct: pct(), taxPct: pct(), taxHoldbackNow: z.boolean() }),
  z.object({ kind: z.literal('change-order'), material_cost: n(), labour_hours: n(1e5), labour_rate: n(1000), markup_pct: pct(1000), tax_pct: pct() }),
]);
export type BreakdownRequest = z.infer<typeof BreakdownSchema>;

export interface Breakdown {
  title: string;
  /** Where the calculator lives, with the same choices when it can carry them. */
  path: string;
  rows: [label: string, value: string][];
  notes: string[];
  trade?: string;
  province?: string;
}

const jobPath = (id: string) => {
  const page = JOB_PAGES.find((j) => j.templateId === id);
  return page ? `/free-calculators/${page.slug}` : '/demo';
};
const one = (x: number) => `${Math.round(x * 10) / 10}%`;

export function buildBreakdown(b: BreakdownRequest): Breakdown {
  switch (b.kind) {
    case 'job': {
      const q = buildQuote(quoteOptions(b.quote));
      const choice = q.template.option?.choices.find((c) => c.id === (b.quote.option ?? q.template.option!.default));
      return {
        title: `${q.template.name}, ${q.regionName}`,
        path: `${jobPath(b.quote.job)}?${quoteToParams(b.quote)}`,
        trade: q.template.trade,
        province: q.province,
        rows: [
          ...(choice ? [[q.template.option!.label, choice.name] as [string, string]] : []),
          [q.template.scale.label, `${q.size} ${q.template.scale.unit}`],
          ...q.rows.filter((r) => r.line.quantity > 0).map((r): [string, string] => [`${r.line.description} x ${r.line.quantity} ${r.line.unit}`, money(r.material)]),
          ['Materials', money(q.totals.material)],
          [`Labour, about ${Math.round(q.totals.labourHours)} h at ${money(q.labourRate)}`, money(q.totals.labour)],
          [`Markup ${q.markupPct}%`, money(q.totals.markup)],
          ['Subtotal before tax', money(q.totals.beforeTax)],
          [`Tax ${q.taxPct}%`, money(q.totals.tax)],
          ['Total to the client', money(q.totals.total)],
        ],
        notes: [`Prices are reference prices dated ${COSTBOOK_AS_OF}. Confirm them with your supplier before you quote.`, ...(q.taxNote ? [q.taxNote] : [])],
      };
    }
    case 'holdback': {
      const r = holdbackBreakdown(b);
      return {
        title: 'Holdback on this bill',
        path: '/free-calculators/holdback',
        rows: [['Work on this bill', money(r.billed)], [`Holdback ${b.holdbackPct}%`, money(r.holdback)], ['Tax now', money(r.taxNow)], ['Due now', money(r.dueNow)], ['Tax when the holdback is released', money(r.taxLater)], ['Due when the holdback is released', money(r.dueLater)], ['Whole bill with tax', money(r.total)]],
        notes: ['General information, not legal or tax advice. Check your contract and the lien Act in your province.'],
      };
    }
    case 'markup': {
      const r = markupBreakdown(b.cost, b.markupPct);
      return {
        title: 'Markup and margin',
        path: '/free-calculators/markup-margin-hourly-rate',
        rows: [['Your cost', money(r.cost)], [`Markup ${b.markupPct}%`, money(r.profit)], ['Price before tax', money(r.price)], ['Margin', one(r.marginPct)], [`Markup needed for a ${b.marginPct}% margin`, one(markupForMargin(b.marginPct))]],
        notes: [],
      };
    }
    case 'hourly': {
      const r = hourlyBreakdown(b);
      return {
        title: 'Your hourly charge-out rate',
        path: '/free-calculators/markup-margin-hourly-rate',
        rows: [['Wage', `${money(r.wage)}/h`], ['With CPP, EI, WCB, vacation and holidays', `${money(r.cost)}/h`], [`Spread over the ${b.billablePct}% of hours you bill`, `${money(r.perBillable)}/h`], [`With ${b.overheadPct}% overhead`, `${money(r.withOverhead)}/h`], [`With ${b.profitPct}% profit`, `${money(r.rate)}/h`]],
        notes: ['Overhead and billable time are yours to set. Use last year’s numbers if you have them.'],
      };
    }
    case 'progress': {
      const r = progressClaim(b);
      return {
        title: 'Progress claim',
        path: '/free-calculators/progress-billing-change-order',
        rows: [['Contract with approved change orders', money(r.contractNow)], [`Earned at ${b.percentComplete}% complete`, money(r.earned)], ['Already billed', money(r.previous)], ['This claim', money(r.billed)], [`Holdback ${b.holdbackPct}%`, money(r.holdback)], ['Tax now', money(r.taxNow)], ['Due now', money(r.dueNow)], ['Left to bill on the contract', money(r.leftToBill)]],
        notes: ['General information, not legal or tax advice. Check your contract and the lien Act in your province.'],
      };
    }
    case 'change-order': {
      const r = changeOrderTotals(b);
      return {
        title: 'Change order price',
        path: '/free-calculators/progress-billing-change-order',
        rows: [['Materials', money(b.material_cost)], [`Labour, ${b.labour_hours} h at ${money(b.labour_rate)}`, money(r.labour)], [`Markup ${b.markup_pct}%`, money(r.markup)], ['Price before tax', money(r.price)], [`Tax ${b.tax_pct}%`, money(r.tax)], ['Total for the client to sign', money(r.total)]],
        notes: ['Get it signed before the extra work starts.'],
      };
    }
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The message itself. `sender` is the legal business name and address; `unsubscribe` is the one-click link. */
export function breakdownEmail(b: Breakdown, opts: { site: string; sender: { business: string; address: string }; unsubscribe: string }) {
  const link = `${opts.site}${b.path}`;
  const why = `You asked for this at ${opts.site.replace(/^https?:\/\//, '')}. If it wasn't you, ignore it.`;
  const foot = `${opts.sender.business}, ${opts.sender.address}`;
  return {
    subject: `Your breakdown: ${b.title}`,
    text: [b.title, '', ...b.rows.map(([k, v]) => `${k}: ${v}`), '', ...b.notes, ...(b.notes.length ? [''] : []), `Open it again: ${link}`, '', why, foot, `Unsubscribe: ${opts.unsubscribe}`].join('\n'),
    html: `<h2>${esc(b.title)}</h2><table cellpadding="6" style="border-collapse:collapse">${b.rows.map(([k, v]) => `<tr><td style="border-bottom:1px solid #ddd">${esc(k)}</td><td align="right" style="border-bottom:1px solid #ddd"><b>${esc(v)}</b></td></tr>`).join('')}</table>${b.notes.map((x) => `<p>${esc(x)}</p>`).join('')}<p><a href="${esc(link)}">Open it again</a></p><p style="color:#666;font-size:12px">${esc(why)}<br>${esc(foot)}<br><a href="${esc(opts.unsubscribe)}">Unsubscribe</a></p>`,
  };
}

// A public quote as a link: /free-calculators/panel-change?job=panel-change&region=SK&size=30 reopens the same
// quote in the calculator, the demo and at signup. Only choices travel, never prices: they are worked out again.
import { z } from 'zod';
import { JOB_TEMPLATES } from '@/components/marketing/job-templates';
import { REGIONS } from '@/lib/costbook';

const number = (max: number) => z.coerce.number().finite().min(0).max(max);

export const QuoteChoiceSchema = z.object({
  job: z.string().refine((id) => JOB_TEMPLATES.some((t) => t.id === id)),
  region: z.string().refine((code) => REGIONS.some((r) => r.code === code)),
  size: number(100_000).optional(),
  option: z.string().max(40).optional(),
  markup: number(100).optional(),
  rate: number(1_000).optional(),
  /** Edited quantities by line position. */
  qty: z.record(z.string().regex(/^\d{1,2}$/), number(100_000)).optional(),
});
export type QuoteChoice = z.infer<typeof QuoteChoiceSchema>;

export function quoteToParams(q: QuoteChoice): URLSearchParams {
  const p = new URLSearchParams({ job: q.job, region: q.region });
  for (const key of ['size', 'option', 'markup', 'rate'] as const) if (q[key] !== undefined) p.set(key, String(q[key]));
  const edits = Object.entries(q.qty ?? {});
  if (edits.length) p.set('qty', edits.map(([i, n]) => `${i}:${n}`).join('_'));
  return p;
}

/** The quote in a link, or null when there isn't a usable one. */
export function quoteFromParams(p: URLSearchParams): QuoteChoice | null {
  if (!p.get('job')) return null;
  const raw: Record<string, unknown> = { region: 'SK' };
  for (const key of ['job', 'region', 'size', 'option', 'markup', 'rate']) if (p.get(key)) raw[key] = p.get(key);
  if (p.get('qty')) raw.qty = Object.fromEntries(p.get('qty')!.split('_').map((pair) => pair.split(':')));
  const parsed = QuoteChoiceSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The choice in the shape buildQuote takes. */
export function quoteOptions(q: QuoteChoice) {
  const template = JOB_TEMPLATES.find((t) => t.id === q.job)!;
  const qty = q.qty ? Object.fromEntries(Object.entries(q.qty).map(([i, n]) => [Number(i), n])) : undefined;
  return { templateId: q.job, region: q.region, markupPct: q.markup ?? template.defaultMarkup, size: q.size, option: q.option, labourRate: q.rate, qty };
}

/** What to call it in a sentence: "panel change". */
export const quoteName = (q: QuoteChoice) => {
  const name = JOB_TEMPLATES.find((t) => t.id === q.job)!.name;
  return /^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
};

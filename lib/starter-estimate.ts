// A new company's first estimate: the quote they built on the public site, or the sample job for their trade.
// Prices are worked out again here from the choices, never taken from the browser.
import { getTemplate } from '@/components/marketing/job-templates';
import { buildQuote } from '@/components/marketing/quote-math';
import { SAMPLE_PREFIX } from './first-win';
import { quoteOptions, type QuoteChoice } from './quote-link';

export const TRADES = [
  { id: 'electrical', name: 'Electrical', sample: 'panel-change' },
  { id: 'plumbing', name: 'Plumbing', sample: 'water-heater' },
  { id: 'hvac', name: 'HVAC', sample: 'furnace-replacement' },
  { id: 'carpentry', name: 'General carpentry', sample: 'basement-finish' },
] as const;
export type TradeId = (typeof TRADES)[number]['id'];

export const isTrade = (v: unknown): v is TradeId => TRADES.some((t) => t.id === v);

/** The sample job for a trade, priced for the company's province. */
export const sampleChoice = (trade: TradeId, province: string): QuoteChoice => ({ job: TRADES.find((t) => t.id === trade)!.sample, region: province });

export function starterEstimate(choice: QuoteChoice, sample: boolean) {
  const quote = buildQuote(quoteOptions(choice));
  const template = getTemplate(choice.job);
  const option = template.option?.choices.find((c) => c.id === choice.option) ?? template.option?.choices.find((c) => c.id === template.option!.default);
  return {
    estimate: {
      title: sample ? `${SAMPLE_PREFIX}${template.name}` : template.name,
      status: 'Draft',
      ...(sample ? { client_name: 'Sample Client' } : {}),
      labour_rate: quote.labourRate,
      markup_percentage: quote.markupPct,
      tax_percentage: quote.taxPct,
      scope: [template.name, `${template.scale.label.toLowerCase()} ${quote.size} ${template.scale.unit}`, option?.name].filter(Boolean).join(', ') + '.',
    },
    items: quote.estimateLines,
    total: quote.totals.total,
  };
}

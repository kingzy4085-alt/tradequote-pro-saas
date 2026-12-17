import { JOB_PAGES, MONEY_PAGES } from '@/app/free-calculators/jobs';
import { getTemplate } from '@/components/marketing/job-templates';
import { CALCULATORS } from '@/lib/calc/registry';
import { coreTrade, type CoreTrade } from '@/lib/core-trades';

export interface CalculatorCard {
  id: string;
  kind: 'job' | 'size' | 'money';
  /** Null for the money calculators, which are for every trade. */
  trade: CoreTrade | null;
  name: string;
  note: string;
  /** More words the search box matches. */
  words: string;
}

/** "Free" is for visitors. Here it comes with the app. */
export const moneyName = (heading: string) => heading.replace(/^Free q/, 'Q');

/** Every calculator on the public site, as plain cards: whole jobs, then sizes and takeoffs, then money. */
export const CARDS: CalculatorCard[] = [
  ...JOB_PAGES.map((j) => {
    const job = getTemplate(j.templateId);
    return { id: j.slug, kind: 'job' as const, trade: coreTrade(job.trade), name: job.name, note: job.blurb, words: j.heading };
  }),
  ...CALCULATORS.map((c) => ({ id: c.id, kind: 'size' as const, trade: coreTrade(c.trade), name: c.name, note: c.summary, words: [c.trade, c.category, ...(c.keywords ?? [])].join(' ') })),
  ...MONEY_PAGES.map((m) => ({ id: m.slug, kind: 'money' as const, trade: null, name: moneyName(m.heading), note: m.intro, words: m.title })),
];

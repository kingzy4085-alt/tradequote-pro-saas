import Link from 'next/link';
import { notFound } from 'next/navigation';
import { JOB_PAGES, MONEY_PAGES } from '@/app/free-calculators/jobs';
import ToolWorkbench from '@/app/tools/[id]/tool-workbench';
import { ChangeOrderTool, HoldbackTool, HourlyTool, MarkupTool, ProgressTool } from '@/components/marketing/money-tools';
import QuoteBuilder from '@/components/marketing/quote-builder';
import QuoteCheck from '@/components/marketing/quote-check';
import { PageHeader, Panel } from '@/components/ui';
import { getCalculator } from '@/lib/calc/registry';
import { moneyName } from '../cards';

type Props = { params: Promise<{ id: string }> };

const BACK = { href: '/trade-calculators', label: 'All calculators' };
const MONEY: Record<(typeof MONEY_PAGES)[number]['slug'], React.ReactNode> = {
  'quote-check': <QuoteCheck />,
  holdback: <HoldbackTool />,
  'markup-margin-hourly-rate': <><MarkupTool /><HourlyTool /></>,
  'progress-billing-change-order': <><ProgressTool /><ChangeOrderTool /></>,
};

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const name = getCalculator(id)?.name ?? [...JOB_PAGES, ...MONEY_PAGES].find((p) => p.slug === id)?.heading;
  return name ? { title: `${name} · Scope Iron Pro` } : {};
}

export default async function CalculatorPage({ params }: Props) {
  const { id } = await params;

  const calc = getCalculator(id);
  if (calc) {
    return (
      <>
        <PageHeader title={calc.name} subtitle={calc.summary} back={BACK} />
        <ToolWorkbench calcId={calc.id} />
      </>
    );
  }

  const job = JOB_PAGES.find((j) => j.slug === id);
  if (job) {
    const related = job.related.flatMap((r) => getCalculator(r) ?? []);
    return (
      <>
        <PageHeader title={job.heading} subtitle={job.intro} back={BACK} />
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <QuoteBuilder initialTemplate={job.templateId} locked />
          <div className="space-y-6">
            {([['What changes the price', job.priceFactors], ['What is not included', job.leftOut]] as const).map(([title, list]) => (
              <Panel key={title} title={title}>
                <ul className="list-disc space-y-2 pl-5 text-slate-300">{list.map((x) => <li key={x}>{x}</li>)}</ul>
              </Panel>
            ))}
            {related.length > 0 && (
              <Panel title="Size it first">
                <ul className="space-y-2">
                  {related.map((c) => (
                    <li key={c.id}><Link href={`/trade-calculators/${c.id}`} className="inline-flex min-h-[48px] items-center font-semibold text-amber-400 hover:underline lg:min-h-0">{c.name}</Link></li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        </div>
      </>
    );
  }

  const money = MONEY_PAGES.find((m) => m.slug === id);
  if (!money) notFound();
  return (
    <>
      <PageHeader title={moneyName(money.heading)} subtitle={money.intro} back={BACK} />
      <div className="max-w-3xl space-y-6">{MONEY[money.slug]}</div>
    </>
  );
}

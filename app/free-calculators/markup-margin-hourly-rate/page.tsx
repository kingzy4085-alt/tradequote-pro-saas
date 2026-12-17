import MoneyPage, { moneyPageMeta } from '@/components/marketing/money-page';
import { HourlyTool, MarkupTool } from '@/components/marketing/money-tools';
import { money, money0 } from '@/components/marketing/ui';
import { BILLING_DEFAULTS, labourCost } from '@/lib/costbook';
import { hourlyBreakdown, markupBreakdown, markupForMargin } from '@/lib/money-tools';

export const metadata = moneyPageMeta('markup-margin-hourly-rate');

const MARGINS = [10, 15, 20, 25, 30, 35, 40];
const oneDp = (x: number) => Math.round(x * 10) / 10;

export default function MarkupPage() {
  const job = markupBreakdown(10_000, 20);
  const wage = labourCost('electrician', 'SK');
  const rate = hourlyBreakdown({ wage: wage.wage, burdenPct: wage.burdenPct, billablePct: BILLING_DEFAULTS.utilizationPct, overheadPct: BILLING_DEFAULTS.overheadPct, profitPct: BILLING_DEFAULTS.profitPct });
  const faqs = [
    { q: 'What is the difference between markup and margin?', a: `Markup is profit as a share of your cost. Margin is profit as a share of the price. Mark up ${money0(job.cost)} by 20% and the price is ${money0(job.price)}, but the margin is only ${oneDp(job.marginPct)}%.` },
    { q: 'What markup gives me a 20% margin?', a: `${oneDp(markupForMargin(20))}%. Divide the margin by what is left: 20 divided by 80.` },
    { q: 'Why is my hourly rate so much higher than the wage?', a: `Because you pay for more than the wage and bill for fewer hours than you pay. With the starting numbers here, a Saskatchewan electrician on ${money(rate.wage)} an hour costs ${money(rate.cost)} with CPP, EI, WCB, vacation and holidays. Bill ${BILLING_DEFAULTS.utilizationPct}% of the paid hours, add ${BILLING_DEFAULTS.overheadPct}% overhead and ${BILLING_DEFAULTS.profitPct}% profit, and the rate is ${money(rate.rate)}.` },
    { q: 'Where do the starting numbers come from?', a: `Wages and burden are our reference figures dated ${wage.asOf}. Billable time, overhead and profit are common starting points. Replace all of them with your own books.` },
  ];
  return (
    <MoneyPage
      slug="markup-margin-hourly-rate"
      faqs={faqs}
      aside={
        <section>
          <h2 className="text-2xl font-bold text-white">Margin to markup</h2>
          <table className="mt-4 w-full rounded-xl border border-slate-800 text-sm">
            <thead className="bg-slate-900 text-slate-300">
              <tr><th scope="col" className="px-4 py-2 text-left">Margin you want</th><th scope="col" className="px-4 py-2 text-right">Markup to add</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {MARGINS.map((m) => <tr key={m}><th scope="row" className="px-4 py-2 text-left font-medium text-white">{m}%</th><td className="px-4 py-2 text-right tabular-nums text-slate-200">{oneDp(markupForMargin(m))}%</td></tr>)}
            </tbody>
          </table>
        </section>
      }
    >
      <MarkupTool />
      <HourlyTool />
    </MoneyPage>
  );
}

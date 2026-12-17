import MoneyPage, { moneyPageMeta } from '@/components/marketing/money-page';
import QuoteCheck from '@/components/marketing/quote-check';

export const metadata = moneyPageMeta('quote-check');

const FAQS = [
  { q: 'Do you keep my quote?', a: 'No. The check runs on your own device. If you ask for it by email, we get the figures you typed and the names of any parts not seen, never your pasted list or file.' },
  { q: 'Does a person look at it?', a: 'No. It is arithmetic on your numbers, so the answer is there as you type. Nobody will call you.' },
  { q: 'What margin should I aim for?', a: 'That is yours to set. The margin here is before overhead, so it has to cover your truck, insurance, phone and office as well as profit. The markup and margin calculator can help you work it out.' },
  { q: 'Is the tax figure always right?', a: 'It is the usual rate for the trade and province. Some jobs are taxed differently, such as work for an exempt buyer, so ask your accountant when you are not sure.' },
];

export default function QuoteCheckPage() {
  return (
    <MoneyPage
      slug="quote-check"
      faqs={FAQS}
      aside={
        <section>
          <h2 className="text-2xl font-bold text-white">What it checks</h2>
          <ul className="mt-4 space-y-3 text-slate-300">
            <li><span className="font-semibold text-white">Margin.</span> What is left after materials and labour, and the price that gets you the margin you want.</li>
            <li><span className="font-semibold text-white">Sales tax.</span> Your tax against the usual rate for the trade and province.</li>
            <li><span className="font-semibold text-white">Holdback.</span> How much the client may keep, and whether that is more than your profit.</li>
            <li><span className="font-semibold text-white">Missing parts.</span> The usual parts for a job like yours that are not on your list.</li>
          </ul>
        </section>
      }
    >
      <QuoteCheck />
    </MoneyPage>
  );
}

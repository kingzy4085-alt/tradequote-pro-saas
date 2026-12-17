import Link from 'next/link';
import MoneyPage, { moneyPageMeta } from '@/components/marketing/money-page';
import { ChangeOrderTool, ProgressTool } from '@/components/marketing/money-tools';

export const metadata = moneyPageMeta('progress-billing-change-order');

const FAQS = [
  { q: 'How do I work out a progress claim?', a: 'Take the contract plus signed change orders, multiply by the percent complete, and subtract what you have already billed. That is this claim. Take the holdback off it and add tax to get what is due.' },
  { q: 'Do change orders go on the next progress claim?', a: 'Signed ones do. They raise the contract amount, so the percent complete applies to them too. If a change is finished while the rest of the job is not, bill it on its own line instead.' },
  { q: 'What should a change order say?', a: 'What changed, the price before tax, the tax, the new total, and who approved it on what date. If it adds days to the job, write that down as well.' },
  { q: 'What if the client says go ahead but won’t sign?', a: 'Send the price in writing and ask for a written yes before you start, even by text or email. Your contract may say how changes have to be approved, so check it first.' },
];

export default function ProgressPage() {
  return (
    <MoneyPage
      slug="progress-billing-change-order"
      faqs={FAQS}
      aside={
        <section>
          <h2 className="text-2xl font-bold text-white">Before you send the claim</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-300">
            <li>Every change order on it is signed.</li>
            <li>The percent complete matches what the client can see on site.</li>
            <li>The holdback is on its own line, with the running total. See the <Link href="/free-calculators/holdback" className="font-semibold text-amber-300 underline hover:text-amber-200">holdback calculator</Link>.</li>
            <li>The amount already billed matches your last claim before tax and holdback.</li>
          </ul>
        </section>
      }
    >
      <ProgressTool />
      <ChangeOrderTool />
    </MoneyPage>
  );
}

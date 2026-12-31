import MoneyPage, { moneyPageMeta } from '@/components/marketing/money-page';
import { HoldbackTool } from '@/components/marketing/money-tools';
import { HOLDBACK_RULES } from '@/lib/money-tools';

export const metadata = moneyPageMeta('holdback');

const GST_URL = 'https://laws-lois.justice.gc.ca/eng/acts/E-15/section-168.html';
const a = 'font-semibold text-amber-300 underline hover:text-amber-200';

const FAQS = [
  { q: 'How much holdback can a client keep?', a: `Ten percent of the work in ${HOLDBACK_RULES.filter((r) => r.pct === 10).map((r) => r.name).join(', ').replace(/, ([^,]+)$/, ' and $1')}, and 7.5% in Manitoba. We have read those five Acts. In other provinces and the territories, use the percentage in your contract and check the local lien Act.` },
  { q: 'Do I charge GST or HST on the holdback now?', a: 'When the holdback is kept under a lien Act or a written construction contract, GST or HST on it becomes payable on the day it is paid or the day it becomes payable, whichever is first. That is subsection 168(7) of the Excise Tax Act. Provincial sales tax can work differently, so ask your accountant.' },
  { q: 'When do I get the holdback?', a: 'After the lien period in your province ends, as long as no lien has been claimed against it. The table on this page gives the period for the five provinces we have checked.' },
  { q: 'Should each bill show its own holdback?', a: 'Yes. Keep a running total of what has been held back and bill it on its own once it is due.' },
];

export default function HoldbackPage() {
  return (
    <MoneyPage
      slug="holdback"
      faqs={FAQS}
      aside={
        <section>
          <h2 className="text-2xl font-bold text-white">Holdback rules by province</h2>
          <ul className="mt-4 space-y-4">
            {HOLDBACK_RULES.map((r) => (
              <li key={r.province} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <p className="font-semibold text-white">{r.name}: {r.pct}%</p>
                <p className="mt-1 text-sm text-slate-300">Released {r.release}.</p>
                <p className="mt-2 text-sm"><a href={r.url} className={a} rel="noopener">{r.act}</a> <span className="text-slate-400">{r.section}</span></p>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-400">
            Read from the Acts on December 17, 2026 (Manitoba: December 30, 2026). GST timing is in the <a href={GST_URL} className={a} rel="noopener">Excise Tax Act, s. 168(7)</a>. This is general information, not legal or tax advice. The Act and your contract decide.
          </p>
        </section>
      }
    >
      <HoldbackTool />
    </MoneyPage>
  );
}

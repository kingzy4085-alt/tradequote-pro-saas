import Link from 'next/link';
import { planPriceLabel } from '@/lib/plan';
import { SupportEmailLink } from '@/components/support-contact';
import { H, WRAP } from './ui';

/** Plain answers about records, signatures and leaving. Every line describes something the app does today. */
export const TRUST: readonly { id: string; q: string; a: string }[] = [
  { id: 'signature', q: 'What does a signature record?', a: 'The client types their name and draws a signature on their own phone. The app stores both with the date and time, the network address and the device, and the proposal price is locked. You can print or save the signed copy as a PDF. For a contract that needs more than that, ask your lawyer.' },
  { id: 'access', q: 'Who can see our records?', a: 'Only people you invite. Access rules are enforced in the database as well as on screen, each company is kept separate, and each person gets a role. Connections are encrypted.' },
  { id: 'export', q: 'Can we take our data with us?', a: 'Yes. The owner can download every company record in one file at any time, including after a trial or subscription ends. Invoices, payments and payroll hours also download as spreadsheets.' },
  { id: 'cancel', q: 'How do we cancel?', a: `From the Billing page, any time, with no call. You keep access to the end of the month you paid for. After that your records can still be read and downloaded. The price is ${planPriceLabel()} CAD a month, with no setup fee or contract term.` },
  { id: 'support', q: 'How does support work?', a: 'In writing, by email. There are no sales calls and no demo to book: the live demo and the trial are open now.' },
];

export function Trust({ email }: { email?: string }) {
  return (
    <section className="border-y border-slate-800 bg-slate-900/40">
      <div className={`${WRAP} py-16 sm:py-24`}>
        <h2 className={`${H} max-w-3xl text-4xl text-white sm:text-5xl`}>What you would ask before trusting us with a job.</h2>
        <dl className="mt-10 grid gap-x-14 gap-y-8 lg:grid-cols-2">
          {TRUST.map((t) => (
            <div key={t.id}>
              <dt className="text-lg font-bold text-white">{t.q}</dt>
              <dd className="mt-2 text-slate-300">{t.a}</dd>
              {t.id === 'support' && email && <dd><SupportEmailLink email={email} subject="Scope Iron Pro question" /></dd>}
            </div>
          ))}
        </dl>
        <Link href="/support" className="mt-8 inline-flex min-h-[48px] items-center font-semibold text-amber-300 hover:text-amber-200">Support, data and recent updates</Link>
      </div>
    </section>
  );
}

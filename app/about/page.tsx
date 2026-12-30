import Link from 'next/link';
import { SiteFooter, SiteShell } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { pageMeta } from '@/components/marketing/seo';
import { BuiltBy } from '@/components/marketing/built-by';
import { BTN_GHOST, BTN_PRIMARY, H, WRAP } from '@/components/marketing/ui';
import { TrialCta } from '@/components/marketing/trial-cta';

const AREAS = [
  ['Quoting', 'Calculators that size the work, regional material prices, labour, markup and provincial tax, then a proposal your client signs on a phone'],
  ['Billing', 'Progress draws with holdback and tax worked out, invoices, payments, bills to pay and who owes you'],
  ['Job costing', 'Approved hours, bills, purchase orders and change orders counted against the budget while the job runs'],
  ['Field', 'Timecards with foreman approval, daily logs with photos, lockout permits, tailgate meetings, inspections and the punch list'],
  ['Testing and turnover', 'Cable and megger readings, commissioning, deficiencies, warranty dates and lien deadlines'],
  ['Project paperwork', 'Change orders with client sign-off, RFIs, submittals, drawings and documents'],
  ['Shop and crew', 'Crew schedule, tool crib, trucks, rentals, stock on the shelf, tickets and subtrade insurance'],
  ['Alerts', 'Overdue invoices, expiring insurance and open safety items flagged every day, in the app and by email'],
];

export const metadata = pageMeta({
  title: 'About Scope Iron Pro',
  description: 'Quoting, billing and job tracking for Canadian electrical, plumbing, HVAC and carpentry contractors, built by an electrician and carpenter who has had the same headaches.',
  path: '/about',
});

export default function AboutPage() {
  return (
    <SiteShell>
      <SiteHeader />
      <main id="main-content" className={`${WRAP} max-w-5xl pb-12 pt-12 sm:pb-16 sm:pt-16`}>
        <h1 className={`${H} text-5xl text-white sm:text-7xl`}>About Scope Iron Pro</h1>
        <p className="mt-3 text-lg text-slate-400">Quoting, billing and job tracking for Canadian electrical, plumbing, HVAC and general carpentry contractors</p>

        <div className="mt-8 max-w-3xl space-y-4 text-lg text-slate-300">
          <p>Scope Iron Pro (SIP) takes a job from the first quote to the last payment on one record. The estimate becomes the proposal, the proposal becomes the job, and the job becomes the invoice, so nothing gets typed twice.</p>
          <p>Electrical, plumbing, HVAC and general carpenter contractors each get 10 calculators priced for their province and city, and the same proposals, change orders, billing and job costing, in every province and territory.</p>
        </div>
      </main>

      <BuiltBy />

      <div className={`${WRAP} max-w-5xl py-12 sm:py-16`}>
        <h2 className={`${H} text-3xl text-white sm:text-4xl`}>What&apos;s inside</h2>
        <dl className="mt-6 grid gap-x-12 sm:grid-cols-2">
          {AREAS.map(([t, d]) => (
            <div key={t} className="border-t border-slate-800 py-5">
              <dt className="font-bold text-amber-300">{t}</dt>
              <dd className="mt-1.5 text-sm text-slate-300">{d}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-10 grid gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm sm:grid-cols-3">
          <div><p className="font-semibold text-slate-400">Version</p><p className="mt-1 text-white">1.0</p></div>
          <div><p className="font-semibold text-slate-400">Works on</p><p className="mt-1 text-white">Windows, Android, iPhone, any browser</p></div>
          <div><p className="font-semibold text-slate-400">Data</p><p className="mt-1 text-white">Encrypted cloud database; each company sees only its own records</p></div>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <TrialCta placement="about" className={BTN_PRIMARY}>Start free trial</TrialCta>
          <Link href="/demo" className={BTN_GHOST}>Try the live demo</Link>
          <Link href="/pricing" className={BTN_GHOST}>Pricing</Link>
        </div>
      </div>
      <SiteFooter />
    </SiteShell>
  );
}

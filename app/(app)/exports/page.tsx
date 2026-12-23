import { notFound } from 'next/navigation';
import { PageHeader, Panel } from '@/components/ui';
import { getPageContext } from '@/lib/context';
import { getModule } from '@/lib/modules';
import { hasRank } from '@/lib/roles';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Bookkeeping Export · Scope Iron Pro' };

// A plain link, not next/link: the browser downloads the file instead of the app trying to open it as a page
const DOWNLOAD =
  'min-h-[48px] lg:min-h-0 inline-flex items-center justify-center gap-2 transition-colors bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold shadow px-4 py-2.5 rounded-lg';

/** The two CSV files a bookkeeper asks for. Open to whoever can read invoices, and still open once a trial has ended. */
export default async function ExportsPage() {
  const result = await getPageContext();
  if (result.status !== 'ok') notFound();
  if (!hasRank(result.ctx.role, getModule('invoices')!.read)) notFound();

  return (
    <>
      <PageHeader title="Bookkeeping export" subtitle="Spreadsheet files your bookkeeper can open or import." back={{ href: '/invoices', label: 'Back to Invoices' }} />
      <div className="grid md:grid-cols-2 gap-6 max-w-4xl">
        <Panel title="Invoices">
          <p className="text-sm text-slate-300 mb-4">Every invoice you have sent, in CAD, with its tax, holdback, what has been paid, the payments recorded against it and what is still owed. Drafts are left out; void invoices stay in so their numbers are accounted for.</p>
          <a href="/api/exports/invoices" download className={DOWNLOAD}>
            Download invoices (CSV)
          </a>
        </Panel>
        <Panel title="Payments">
          <p className="text-sm text-slate-300 mb-4">Every payment recorded against an invoice, in CAD, with the date it came in, how it was paid and its reference. Its total matches the Payments Recorded column on the invoices file.</p>
          <a href="/api/exports/payments" download className={DOWNLOAD}>
            Download payments (CSV)
          </a>
        </Panel>
      </div>
      <p className="text-sm text-slate-400 mt-6 max-w-4xl">
        Dates are the calendar dates on the records. If there is nothing to export yet, the file still downloads with its header row, so your bookkeeper can see the columns. A file holds up to 100,000 rows; past that it says so instead of handing over a file with rows missing. The company owner can also download every company record in one file from Settings, then Account.
      </p>
    </>
  );
}

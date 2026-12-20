import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { formatMoney, formatValue } from '@/lib/format';
import { isPortalToken, portalContacts, portalViewProblem, type PortalView } from '@/lib/portal';
import { loadPortal, portalIp } from '@/lib/portal-server';
import { Letterhead, PoweredBy } from '@/lib/print';
import PrintButton from '@/app/print/proposal/[id]/print-button';
import DecisionForm from './decision-form';
import DecidedDate from './decided-date';

export const dynamic = 'force-dynamic';
// The link is the key: keep it out of search results and out of the Referer header of anything the page links to
export const metadata: Metadata = { title: 'Proposal', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const heading = 'text-xs font-bold uppercase text-black mb-1';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-white text-gray-700">
      <article className="max-w-[8.5in] mx-auto p-6 sm:p-10 text-sm leading-relaxed">
        {children}
        <PoweredBy />
      </article>
    </main>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Shell>
      <h1 className="text-2xl font-bold text-black mb-3">{title}</h1>
      <div className="text-base">{children}</div>
    </Shell>
  );
}

/** The company's own phone/email as tappable links on a phone, plain text when they do not look dialable/mailable. */
function ContactLinks({ company }: { company: PortalView['company'] }) {
  const contacts = portalContacts(company);
  if (!contacts.length) return null;
  return (
    <>
      {' at '}
      {contacts.map((contact, i) => (
        <span key={contact.label}>
          {i > 0 ? ' or ' : ''}
          {contact.href ? (
            <a href={contact.href} className="font-semibold text-black underline underline-offset-2 break-all">
              {contact.label}
            </a>
          ) : (
            <span className="break-all">{contact.label}</span>
          )}
        </span>
      ))}
    </>
  );
}

const quantityFormat = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 3 });
const formatQuantity = (value: number) => (Number.isFinite(Number(value)) ? quantityFormat.format(Number(value)) : '—');

// What the client sees from a shared link: the proposal, then accept or decline. No account.
export default async function PortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invalid = (
    <Message title="This link is not valid">
      <p>Check that you opened the whole link, or ask the company that sent it for a new one.</p>
    </Message>
  );
  if (!isPortalToken(token)) return invalid;

  const headerStore = await headers();
  const result = await loadPortal(token, portalIp(headerStore));
  if (result.status === 'limited') {
    return (
      <Message title="Too many requests">
        <p>Wait a while, then open the link again. Your proposal has not been changed by this.</p>
      </Message>
    );
  }
  if (result.status === 'error') {
    return (
      <Message title="This page could not be loaded">
        <p>Reload the page to try again. If it keeps happening, contact the company that sent you this link and ask them to send it again.</p>
      </Message>
    );
  }
  const view = result.view;
  if (!view) return invalid;
  // A malformed payload must not crash the page or leak internals: same generic
  // recovery copy as a load failure, with no company details to trust yet.
  if (!view.company || typeof view.company.name !== 'string' || !view.company.name.trim()) {
    return (
      <Message title="This page could not be loaded">
        <p>Reload the page to try again. If it keeps happening, contact the company that sent you this link and ask them to send it again.</p>
      </Message>
    );
  }

  if (view.state === 'closed' || !view.proposal) {
    return (
      <Message title="This proposal is no longer open">
        <p>
          The link has expired or was withdrawn, so it cannot be answered here. Contact {view.company.name}
          <ContactLinks company={view.company} /> for a current one.
        </p>
      </Message>
    );
  }

  // The client signs the numbers on this page. If they do not reconcile, do not
  // offer the form under them: fail closed and point at the company.
  if (portalViewProblem(view)) {
    return (
      <Message title="This page could not be loaded">
        <p>
          Something about this proposal did not load correctly, so it cannot be answered here. Contact {view.company.name}
          <ContactLinks company={view.company} /> and ask them to send the link again.
        </p>
      </Message>
    );
  }

  const p = view.proposal;
  // Built from an estimate: its lines at sell price and its totals, laid out as the printed proposal lays them out
  const lines = view.lines ?? [];
  const totals = view.totals;
  return (
    <Shell>
      {/* The client's own copy: the browser's print dialog saves it as a PDF. The answer form is left off the page. */}
      <div className="flex justify-end mb-4 print:hidden">
        <PrintButton />
      </div>
      <Letterhead company={view.company} document="Proposal">
        <p>{formatValue('date', p.created_on)}</p>
        {p.valid_until && <p>Prices valid until {formatValue('date', p.valid_until)}</p>}
      </Letterhead>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-5">
        {(p.client_name || p.client_address) && (
          <div>
            <p className={heading}>Prepared for</p>
            {p.client_name && <p className="text-black font-semibold">{p.client_name}</p>}
            {p.client_address && <p className="break-words">{p.client_address}</p>}
          </div>
        )}
        <div>
          <p className={heading}>Project</p>
          <p className="text-black font-semibold">{p.title}</p>
        </div>
      </section>

      {p.scope_of_work && (
        <section className="pb-5">
          <h2 className={heading}>Scope of work</h2>
          <p className="whitespace-pre-line break-words">{p.scope_of_work}</p>
        </section>
      )}

      {lines.length > 0 && (
        <div className="overflow-x-auto print:overflow-visible mb-5">
        <table className="doc-table w-full min-w-[26rem] print:min-w-0 border-collapse">
          <caption className="sr-only">Priced items in this proposal</caption>
          <thead>
            <tr className="border-b border-black text-left text-black text-xs uppercase">
              <th scope="col" className="py-2">Description</th>
              <th scope="col" className="py-2 pl-3 text-right">Qty</th>
              <th scope="col" className="py-2 pl-3">Unit</th>
              <th scope="col" className="py-2 pl-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
              <tr key={i} className="border-b border-gray-300 break-inside-avoid">
                <td className="py-2 [overflow-wrap:anywhere]">{line.description}</td>
                <td className="py-2 pl-3 text-right whitespace-nowrap">{formatQuantity(line.quantity)}</td>
                <td className="py-2 pl-3 [overflow-wrap:anywhere]">{line.unit}</td>
                <td className="py-2 pl-3 text-right whitespace-nowrap">{formatMoney(line.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {totals ? (
        <dl className="ml-auto w-full sm:w-64 space-y-1 mb-6 break-inside-avoid">
          <div className="flex justify-between gap-4">
            <dt>Subtotal</dt>
            <dd>{formatMoney(totals.subtotal)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>{`Tax (${Number(totals.tax_percentage) || 0}%)`}</dt>
            <dd>{formatMoney(totals.tax)}</dd>
          </div>
          <div className="flex justify-between gap-4 text-black font-bold text-base border-t border-black pt-1">
            <dt>Total (CAD)</dt>
            <dd>{formatMoney(totals.total)}</dd>
          </div>
        </dl>
      ) : (
        <section className="flex items-baseline justify-between gap-4 border-y-2 border-black py-4 mb-5">
          <h2 className="text-sm font-bold uppercase text-black">Total price</h2>
          <p className="text-2xl font-bold text-black">{p.total_amount === null ? 'To be confirmed' : formatMoney(p.total_amount)}</p>
        </section>
      )}

      {p.terms && (
        <section className="pb-6">
          <h2 className={heading}>Terms</h2>
          <p className="whitespace-pre-line break-words">{p.terms}</p>
        </section>
      )}

      {view.state === 'open' ? (
        <DecisionForm token={token} company={view.company.name} />
      ) : (
        <section role="status" className={`rounded-xl border-2 p-5 text-base ${view.state === 'accepted' ? 'border-green-700 bg-green-50 text-green-900' : 'border-gray-400 bg-gray-50 text-gray-800'}`}>
          <p className="font-bold">
            {view.state === 'accepted' ? 'Accepted' : 'Declined'}
            {view.decided_at ? (
              <>
                {' on '}
                <DecidedDate decidedAt={String(view.decided_at)} />
              </>
            ) : (
              ''
            )}
            {view.state === 'accepted' && view.signer_name ? ` by ${view.signer_name}` : ''}.
          </p>
          <p className="mt-1">
            Your answer is recorded on {view.company.name}&apos;s copy of this proposal. This link cannot be used to change it.
            {portalContacts(view.company).length ? (
              <>
                {' Questions? Reach them'}
                <ContactLinks company={view.company} />.
              </>
            ) : (
              ''
            )}
          </p>
        </section>
      )}
    </Shell>
  );
}

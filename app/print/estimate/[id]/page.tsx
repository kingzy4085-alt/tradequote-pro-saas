import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { estimateTotals, lineSellPrice } from '@/lib/estimate-math';
import { formatMoney } from '@/lib/format';
import { getModule } from '@/lib/modules';
import { Letterhead, PoweredBy, loadLetterhead } from '@/lib/print';
import { hasRank } from '@/lib/roles';
import { recordIdSchema } from '@/lib/validation';
import PrintButton from '../../proposal/[id]/print-button';

export const dynamic = 'force-dynamic';

const fmt = (d: Date) => d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

// A look at how an estimate will read to a client: one price per line, markup folded in, costs hidden.
// The document a client gets, accepts and signs is the proposal at app/print/proposal, which carries the
// validity date. So this one has neither a validity date nor a place to sign.
export default async function PrintEstimate({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  if (!recordIdSchema.safeParse(resolvedParams.id).success) notFound();
  const result = await getPageContext();
  if (result.status === 'signed-out') redirect('/login');
  if (result.status !== 'ok') redirect('/onboarding');
  const { ctx } = result;
  if (!hasRank(ctx.role, getModule('estimates')!.read)) notFound();

  const [{ data: est, error }, { data: items, error: itemsError }, company] = await Promise.all([
    ctx.supabase.from('estimates').select('*').eq('id', resolvedParams.id).maybeSingle(),
    ctx.supabase.from('estimate_items').select('*').eq('estimate_id', resolvedParams.id).order('sort'),
    loadLetterhead(ctx),
  ]);
  if (error ?? itemsError) {
    console.error('Estimate preview could not be loaded', error ?? itemsError);
    throw new Error('This estimate could not be loaded');
  }
  if (!est) notFound();

  const lines = items ?? [];
  const t = estimateTotals(lines, est.labour_rate, est.markup_percentage, est.tax_percentage);
  const issued = new Date(est.updated_at ?? est.created_at);

  return (
    <main className="min-h-screen bg-white text-gray-700">
      <article className="max-w-[8.5in] mx-auto p-10 print:p-0 text-sm leading-relaxed">
        <Letterhead company={company} document="Quote preview">
          <p>{fmt(issued)}</p>
          <p>Internal preview. Not an offer.</p>
        </Letterhead>

        <section className="grid grid-cols-2 gap-6 py-5">
          <div>
            <p className="text-xs font-bold uppercase text-black">Prepared for</p>
            <p className="text-black font-semibold">{est.client_name || '—'}</p>
            {est.client_address && <p>{est.client_address}</p>}
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-black">Project</p>
            <p className="text-black font-semibold">{est.title}</p>
          </div>
        </section>

        {est.scope && (
          <section className="pb-5">
            <h2 className="text-xs font-bold uppercase text-black mb-1">Scope of work</h2>
            <p className="whitespace-pre-line">{est.scope}</p>
          </section>
        )}

        {lines.length > 0 && (
          <table className="doc-table w-full border-collapse mb-5">
            <thead>
              <tr className="border-b border-black text-left text-black text-xs uppercase">
                <th className="py-2">Description</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 pl-3">Unit</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((it, i) => (
                <tr key={it.id} className="border-b border-gray-300 break-inside-avoid">
                  <td className="py-2">{it.description}</td>
                  <td className="py-2 text-right">{Number(it.quantity)}</td>
                  <td className="py-2 pl-3">{it.unit}</td>
                  <td className="py-2 text-right">{formatMoney(lineSellPrice(t, i, est.labour_rate))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <dl className="ml-auto w-64 space-y-1 break-inside-avoid">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{formatMoney(t.beforeTax)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Tax ({Number(est.tax_percentage) || 0}%)</dt>
            <dd>{formatMoney(t.tax)}</dd>
          </div>
          <div className="flex justify-between text-black font-bold text-base border-t border-black pt-1">
            <dt>Total (CAD)</dt>
            <dd>{formatMoney(t.total)}</dd>
          </div>
        </dl>

        {(est.terms || company.default_terms) && (
          <section className="pt-6 break-inside-avoid">
            <h2 className="text-xs font-bold uppercase text-black mb-1">Terms</h2>
            <p className="whitespace-pre-line">{est.terms || company.default_terms}</p>
          </section>
        )}

        <PoweredBy />

        <div className="mt-10 flex items-center justify-between gap-4 print:hidden">
          <Link href={`/estimates/${resolvedParams.id}`} className="underline">Back to the estimate</Link>
          <PrintButton />
        </div>
      </article>
    </main>
  );
}

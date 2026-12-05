import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { formatMoney, formatValue } from '@/lib/format';
import { getModule } from '@/lib/modules';
import { Letterhead, loadLetterhead } from '@/lib/print';
import { hasRank } from '@/lib/roles';
import { uuidSchema } from '@/lib/validation';
import PrintButton from './print-button';

export const dynamic = 'force-dynamic';

const heading = 'text-xs font-bold uppercase text-black mb-1';

// The document the client signs. One price per line with markup folded in: no cost, labour or markup detail.
export default async function PrintProposal(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!uuidSchema.safeParse(params.id).success) notFound();
  const result = await getPageContext();
  if (result.status === 'signed-out') redirect('/login');
  if (result.status !== 'ok') redirect('/onboarding');
  const { ctx } = result;
  if (!hasRank(ctx.role, getModule('proposals')!.read)) notFound();

  const [{ data: canonical, error: canonicalError }, { data: legacy, error: legacyError }, company] = await Promise.all([
    ctx.supabase.from('proposal_headers').select('*').eq('id', params.id).maybeSingle(),
    ctx.supabase.from('proposals').select('*').eq('id', params.id).maybeSingle(),
    loadLetterhead(ctx),
  ]);
  if (canonicalError || legacyError) throw new Error('Could not load this proposal.');
  if (!canonical && !legacy) notFound();

  const isCanonical = !!canonical;
  const p = canonical
    ? {
        ...canonical,
        status: String(canonical.status).toLowerCase() === 'accepted' ? 'Accepted' : String(canonical.status),
        client_name: canonical.client_name ?? '',
        scope_of_work: canonical.scope,
        total_amount: canonical.total,
      }
    : legacy!;
  const canonicalLines = canonical
    ? await ctx.supabase
        .from('proposal_lines')
        .select('id, description, quantity, unit, total, is_optional, selected, position')
        .eq('proposal_id', params.id)
        .order('position')
    : null;
  if (canonicalLines?.error) throw new Error('Could not load this proposal.');

  if (!isCanonical && p.estimate_id) throw new Error('Could not load this proposal.');

  const lines = isCanonical ? (canonicalLines?.data ?? []).filter((line) => !line.is_optional || line.selected) : [];
  const t = isCanonical
    ? { beforeTax: Number(canonical?.subtotal ?? 0), tax: Number(canonical?.tax ?? 0), total: Number(canonical?.total ?? 0) }
    : null;
  const terms = p.terms || company.default_terms;

  // The client's acceptance, if they signed from the shared link. A failed read leaves the blank
  // signature line, which is what a proposal that was never shared prints anyway.
  type Signed = { signer_name: string | null; signature: string | null; decided_at: string | null };
  let signed: Signed | null = null as Signed | null;
  if (p.status === 'Accepted') {
    try {
      const { data } = await ctx.supabase.from('proposal_shares').select('signer_name, signature, decided_at').eq('proposal_id', params.id).eq('decision', 'accepted').order('decided_at', { ascending: false }).limit(1).maybeSingle();
      signed = (data as Signed | null) ?? null;
    } catch {
      signed = null;
    }
  }
  // Only ever a drawn PNG: the database refuses anything else when the client signs
  const signature = signed?.signature?.startsWith('data:image/png;base64,') ? signed.signature : null;

  return (
    <main className="min-h-screen bg-white text-gray-700">
      <article className="max-w-[8.5in] mx-auto p-6 sm:p-10 print:p-0 text-sm leading-relaxed">
        <Letterhead company={company} document="Proposal">
          <p>{formatValue('date', String(p.created_at).slice(0, 10))}</p>
          {p.valid_until && <p>Prices valid until {formatValue('date', p.valid_until)}</p>}
        </Letterhead>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-5">
          <div>
            <p className={heading}>Prepared for</p>
            <p className="text-black font-semibold">{p.client_name || '—'}</p>
            {canonical?.client_address && <p>{canonical.client_address}</p>}
          </div>
          <div>
            <p className={heading}>Project</p>
            <p className="text-black font-semibold">{p.title}</p>
          </div>
        </section>

        {p.scope_of_work && (
          <section className="pb-5">
            <h2 className={heading}>Scope of work</h2>
            <p className="whitespace-pre-line">{p.scope_of_work}</p>
          </section>
        )}

        {t && lines.length > 0 && (
          <table className="w-full border-collapse mb-5">
            <thead>
              <tr className="border-b border-black text-left text-black text-xs uppercase">
                <th className="py-2">Description</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 pl-3">Unit</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((it) => (
                <tr key={it.id} className="border-b border-gray-300 break-inside-avoid">
                  <td className="py-2">{it.description}</td>
                  <td className="py-2 text-right">{Number(it.quantity)}</td>
                  <td className="py-2 pl-3">{it.unit}</td>
                  <td className="py-2 text-right">{formatMoney(it.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {t ? (
          <dl className="ml-auto w-full sm:w-64 space-y-1 break-inside-avoid">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{formatMoney(t.beforeTax)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Tax ({isCanonical ? (Number(canonical?.tax_pct) || 0) + (Number(canonical?.tax2_pct) || 0) : 0}%)</dt>
              <dd>{formatMoney(t.tax)}</dd>
            </div>
            <div className="flex justify-between text-black font-bold text-base border-t border-black pt-1">
              <dt>Total (CAD)</dt>
              <dd>{formatMoney(p.total_amount)}</dd>
            </div>
          </dl>
        ) : (
          // Typed by hand, with no estimate behind it
          <div className="flex justify-between items-baseline border-y border-black py-3 text-black font-bold break-inside-avoid">
            <span>Total (CAD, before applicable taxes)</span>
            <span className="text-xl">{formatMoney(p.total_amount)}</span>
          </div>
        )}

        {terms && (
          <section className="pt-6 break-inside-avoid">
            <h2 className={heading}>Terms</h2>
            <p className="whitespace-pre-line">{terms}</p>
          </section>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-10 pt-14 break-inside-avoid">
          {signed ? (
            <div>
              <div className="border-b border-black h-16 flex items-end">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {signature && <img src={signature} alt={`Signature of ${signed.signer_name ?? 'the client'}`} className="max-h-16" />}
              </div>
              <p className="text-xs mt-1">
                {`Accepted online by ${signed.signer_name ?? 'the client'}${signed.decided_at ? ` on ${formatValue('date', String(signed.decided_at).slice(0, 10))}` : ''}`}
              </p>
            </div>
          ) : (
            <div>
              <div className="border-b border-black h-10" />
              <p className="text-xs mt-1">Accepted by (client), signature and date</p>
            </div>
          )}
          <div>
            <div className="border-b border-black h-10" />
            <p className="text-xs mt-1">For {company.name}, signature and date</p>
          </div>
        </section>

        <div className="mt-10 flex items-center justify-between gap-4 print:hidden">
          <Link href={`/proposals/${params.id}`} className="underline">Back to the proposal</Link>
          <PrintButton />
        </div>
      </article>
    </main>
  );
}

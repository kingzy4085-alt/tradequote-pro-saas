// The priced lines on a shared proposal. The database sends them with the proposal where it can
// (public.portal_view); where it sends the total alone, they are worked out here with the same
// sums that print the contractor's copy, so the client always sees what the total is made of.
import type { SupabaseClient } from '@supabase/supabase-js';
import { estimateTotals, lineSellPrice, type EstimateLine } from './estimate-math';
import type { PortalView } from './portal';

interface SharedEstimate {
  client_address: string | null;
  labour_rate: number | null;
  markup_percentage: number | null;
  tax_percentage: number | null;
}

/**
 * The view with the estimate's lines at sell price and its totals. Never a cost, labour hours, the
 * labour rate or the markup. If the estimate no longer adds up to the price on the proposal, the
 * view comes back as it was: the price the client is agreeing to is the one on the proposal.
 */
export function priceLines(view: PortalView, estimate: SharedEstimate, items: readonly EstimateLine[]): PortalView {
  if (!view.proposal || items.length === 0) return view;
  const t = estimateTotals([...items], estimate.labour_rate, estimate.markup_percentage, estimate.tax_percentage);
  if (view.proposal.total_amount === null || Math.abs(t.total - Number(view.proposal.total_amount)) >= 0.005) return view;
  return {
    ...view,
    proposal: { ...view.proposal, client_address: view.proposal.client_address ?? estimate.client_address },
    lines: items.map((l, i) => ({ description: l.description, quantity: Number(l.quantity), unit: l.unit, amount: lineSellPrice(t, i) })),
    totals: { subtotal: t.beforeTax, tax_percentage: Number(estimate.tax_percentage) || 0, tax: t.tax, total: t.total },
  };
}

/** Fills in the lines for a link the database answered without them. Any failed read leaves the view as it was. */
export async function withPricedLines(admin: SupabaseClient, tokenHash: string, view: PortalView | null): Promise<PortalView | null> {
  if (!view?.proposal || view.lines) return view;
  const { data: share } = await admin.from('proposal_shares').select('proposal_id, company_id').eq('token_hash', tokenHash).maybeSingle();
  if (!share?.proposal_id) return view;
  // Each read names the company as well: the service role is not held back by row security
  const { data: proposal } = await admin.from('proposals').select('estimate_id').eq('id', share.proposal_id).eq('company_id', share.company_id).maybeSingle();
  if (!proposal?.estimate_id) return view;
  const [{ data: estimate }, { data: items, error }, { data: company }] = await Promise.all([
    admin.from('estimates').select('client_address, labour_rate, markup_percentage, tax_percentage').eq('id', proposal.estimate_id).eq('company_id', share.company_id).maybeSingle(),
    admin.from('estimate_items').select('description, quantity, unit, material_unit_cost, labour_hours_per_unit').eq('estimate_id', proposal.estimate_id).order('sort').order('id'),
    admin.from('companies').select('tax_number').eq('id', share.company_id).maybeSingle(),
  ]);
  if (error || !estimate || !items) return view;
  // A business client needs the contractor's tax number on their copy
  const named = { ...view, company: { ...view.company, tax_number: view.company.tax_number ?? (company?.tax_number as string | null | undefined) ?? null } };
  return priceLines(named, estimate as SharedEstimate, items as EstimateLine[]);
}

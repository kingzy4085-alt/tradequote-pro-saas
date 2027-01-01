// The client portal link: a random token in the URL, and only its hash in the database.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { isPortalSignature } from './portal-signature';
import { SignerName } from './signature';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** 32 random bytes, URL-safe. Shown to the contractor once and never stored. */
export const newPortalToken = () => randomBytes(32).toString('base64url');

/** An HMAC under a key made for one purpose only, so a value signed for one thing is never valid for another. */
export const purposeHmac = (secret: string, purpose: string, value: string) =>
  createHmac('sha256', createHmac('sha256', secret).update(`scope-iron:${purpose}`).digest()).update(value).digest('base64url');

/**
 * The token of an emailed link, made from a random seed and the server's secret. The same seed always
 * gives the same token, so a reminder can carry the link the client already has while the database
 * holds only the seed, which opens nothing by itself.
 */
export const portalTokenFromSeed = (seed: string, secret: string) => purposeHmac(secret, 'proposal-link', seed);

export const isPortalToken = (value: unknown): value is string => typeof value === 'string' && TOKEN.test(value);

/** What the database stores and looks up by. */
export const hashPortalToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const portalUrl = (siteUrl: string, token: string) => `${siteUrl.replace(/\/$/, '')}/portal/${token}`;

// A portal signature must be a real PNG of plausible canvas size, not just a
// data-URL prefix: see lib/portal-signature.ts. (The shared SignatureImage in
// lib/signature.ts still governs signed-in records; this lane is portal-only.)
export const PortalSignature = z.string().refine(isPortalSignature, 'Draw your signature in the box first');

export const PortalDecision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('accepted'), name: SignerName, signature: PortalSignature }),
  z.object({ decision: z.literal('declined'), name: z.string().trim().max(200).optional(), reason: z.string().trim().max(2000).optional() }),
]);
export type PortalDecision = z.infer<typeof PortalDecision>;

export type PortalState = 'open' | 'accepted' | 'declined' | 'closed';

/** One line of the proposal as the client sees it: one price with the markup folded in, as lineSellPrice prints it. */
export interface PortalLine {
  description: string;
  quantity: number;
  unit: string;
  amount: number;
}

/** The estimate's totals as the client sees them. `subtotal` is the price before tax. */
export interface PortalTotals {
  subtotal: number;
  tax_percentage: number;
  tax: number;
  total: number;
}

/**
 * What public.portal_view sends for a link. `lines` and `totals` come only with a proposal built
 * from an estimate, and never carry a cost, labour hours, the labour rate or the markup.
 */
export interface PortalView {
  state: PortalState;
  company: { name: string; contact?: string | null; phone?: string | null; email?: string | null; address?: string | null; tax_number?: string | null };
  proposal?: {
    title: string;
    client_name: string | null;
    client_address?: string | null;
    scope_of_work: string | null;
    terms: string | null;
    total_amount: number | null;
    valid_until: string | null;
    created_on: string;
  };
  lines?: PortalLine[];
  totals?: PortalTotals;
  expires_at?: string;
  decided_at?: string | null;
  signer_name?: string | null;
}

export interface ShareRow {
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  first_viewed_at: string | null;
  decided_at: string | null;
  decision: 'accepted' | 'declined' | null;
  signer_name: string | null;
  decline_reason: string | null;
}

export type ShareStatus = 'none' | 'live' | 'viewed' | 'accepted' | 'declined' | 'expired' | 'revoked';

/** What the contractor sees about the newest link for a proposal. */
export function shareStatus(share: ShareRow | null | undefined, now: Date = new Date()): ShareStatus {
  if (!share) return 'none';
  if (share.decision) return share.decision;
  if (share.revoked_at) return 'revoked';
  if (new Date(share.expires_at) <= now) return 'expired';
  return share.first_viewed_at ? 'viewed' : 'live';
}

const cents = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

/**
 * Why an open portal view must not be shown for signing, or null when it adds up.
 * The client signs the numbers on this page, so they are reconciled in cents
 * before the form is offered: the lines sum to the subtotal, subtotal + tax is
 * the total, and the proposal's own total agrees. A payload that does not add
 * up (or carries non-finite amounts) fails closed with a contact-the-company
 * message instead of asking for a signature under wrong numbers. Answered and
 * closed views are records, not offers, and are not second-guessed here.
 * There is no holdback in the portal payload, so none is displayed or implied.
 */
export function portalViewProblem(view: PortalView): string | null {
  if (!view || typeof view !== 'object') return 'missing view';
  if (!view.company || typeof view.company.name !== 'string' || !view.company.name.trim()) return 'missing company';
  if (view.state !== 'open') return null;
  const proposal = view.proposal;
  if (!proposal || typeof proposal.title !== 'string') return 'missing proposal';
  const proposalTotal = proposal.total_amount === null || proposal.total_amount === undefined ? null : cents(proposal.total_amount);
  if (proposal.total_amount !== null && proposal.total_amount !== undefined && proposalTotal === null) return 'proposal total is not a number';

  const hasLines = view.lines !== undefined;
  const hasTotals = view.totals !== undefined;
  if (hasLines !== hasTotals) return 'lines and totals disagree about being present';
  if (!hasTotals) return null;

  const lines = view.lines!;
  if (!Array.isArray(lines)) return 'lines are not a list';
  let lineSum = 0;
  for (const line of lines) {
    const amount = cents(line?.amount);
    const quantity = Number(line?.quantity);
    if (amount === null || !Number.isFinite(quantity) || quantity < 0) return 'a line amount or quantity is not a number';
    if (typeof line.description !== 'string' || typeof line.unit !== 'string') return 'a line is malformed';
    lineSum += amount;
  }
  const totals = view.totals!;
  const subtotal = cents(totals.subtotal);
  const tax = cents(totals.tax);
  const total = cents(totals.total);
  const taxPercentage = Number(totals.tax_percentage);
  if (subtotal === null || tax === null || total === null) return 'totals are not numbers';
  if (!Number.isFinite(taxPercentage) || taxPercentage < 0 || taxPercentage > 100) return 'tax percentage is out of range';
  // One cent of slack for a rounding edge; anything more is a wrong price.
  if (Math.abs(lineSum - subtotal) > 1) return 'lines do not add up to the subtotal';
  if (Math.abs(subtotal + tax - total) > 1) return 'subtotal plus tax is not the total';
  if (proposalTotal !== null && Math.abs(proposalTotal - total) > 1) return 'proposal total disagrees with the totals';
  return null;
}

/**
 * Tappable contact links for the company that sent the link, from the company's
 * own published phone/email only. Values that do not plainly look like a phone
 * number or an email address are returned as plain text (href null), never as
 * a link a crafted company record could turn into something else.
 */
export interface PortalContact {
  label: string;
  href: string | null;
}

export function portalContacts(company: PortalView['company']): PortalContact[] {
  const contacts: PortalContact[] = [];
  const phone = typeof company?.phone === 'string' ? company.phone.trim() : '';
  if (phone) {
    const digits = phone.replace(/[^0-9+]/g, '');
    const dialable = /^\+?[0-9]{7,15}$/.test(digits) && /^[+0-9][0-9\s().-]*$/.test(phone);
    contacts.push({ label: phone, href: dialable ? `tel:${digits}` : null });
  }
  const email = typeof company?.email === 'string' ? company.email.trim() : '';
  if (email) {
    const mailable = /^[A-Za-z0-9.!#$'*+\-/^_`{|}~]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(email);
    contacts.push({ label: email, href: mailable ? `mailto:${email}` : null });
  }
  return contacts;
}

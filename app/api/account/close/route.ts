import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { dbError, jsonError, readJson, requireApi } from '@/lib/api';
import { getStripe, withBillingIds } from '@/lib/billing';
import {
  BillingCancelError,
  cancelCompanySubscriptions,
  knownAttachmentPaths,
  mayBillWithoutStripeIds,
  needsStripeToClose,
  removeCompanyFiles,
} from '@/lib/company-closure';
import { ATTACHMENTS_BUCKET } from '@/lib/attachments';

export const dynamic = 'force-dynamic';
// Stripe, the stored files and the delete, one after another
export const maxDuration = 60;

const WRONG_NAME = 'Type the company name exactly as it is shown to confirm.';

/** Stripe, when this server has a key for it. */
function stripeIfConfigured(): Stripe | null {
  return process.env.STRIPE_SECRET_KEY ? getStripe() : null;
}

// The owner only: closes the company account for good, immediately — there is no grace period and
// no undo. Not limited to a company that can still make changes: a company whose trial or
// subscription has ended can always leave.
// Order matters, and every step is safe to retry after a failure:
//   0. A mistyped name stops everything, before Stripe or storage is touched.
//   1. The attachment paths the database records are read, so a read failure also stops everything.
//   2. Billing stops. A failure here deletes nothing (some subscriptions may already be cancelled;
//      the message says so, and a retry only cancels what is left).
//   3. Stored files the owner may remove are removed. If they could not all be checked, closure
//      stops here rather than orphaning files nobody counted; retrying removes more each time.
//      Files storage protects (signed/locked records, a lapsed company) are counted and reported,
//      and closure still proceeds — refusing would trap every company with a signed log.
//   4. The database deletes the company and every row it owns (team access, invitations and
//      client share links go with it), then the owner is signed out.
export async function POST(request: Request) {
  const ctx = await requireApi({ minRank: 5 });
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await readJson(request, 2_000);
  } catch {
    return jsonError(400, 'Invalid request');
  }
  const typed = (body as { confirm_name?: unknown } | null)?.confirm_name;
  const confirmName = typeof typed === 'string' ? typed : '';

  // The database checks the name again; checking here first means a typo never reaches Stripe
  const { data: company, error: readError } = await ctx.supabase.from('companies').select('name').eq('id', ctx.company.id).maybeSingle();
  if (readError) return dbError(readError, 'loading the company');
  if (!company) return jsonError(404, 'Not found');
  const storedName = (company as { name: string }).name;
  // Stray spaces on either side must not block a confirmed close: the typed text is compared
  // trimmed, and the database is handed the stored name exactly as it is held.
  if (confirmName.trim() !== storedName.trim()) return jsonError(400, WRONG_NAME);

  // 1. What files the database says the company has, before anything is cancelled or deleted
  let attachmentPaths: string[];
  try {
    attachmentPaths = await knownAttachmentPaths(ctx.supabase, ctx.company.id);
  } catch (err) {
    console.error('Could not list attachment files while closing a company', err);
    return jsonError(503, 'Your stored files could not be checked just now, so nothing was deleted and your subscription was not touched. Try again in a moment.');
  }

  // 2. Billing stops first, and only a company Stripe has never seen may close without it
  const billing = await withBillingIds(ctx);
  if (!billing) return jsonError(503, 'Could not load your billing details, so nothing was deleted. Try again in a moment.');
  if (mayBillWithoutStripeIds(billing)) {
    return jsonError(409, 'This company shows an active subscription but no billing details to cancel it with, so closing could leave charges running. Nothing was deleted. Contact support to close the account.');
  }
  let stripe: Stripe | null;
  try {
    stripe = stripeIfConfigured();
  } catch (err) {
    console.error('Stripe is not configured', err);
    stripe = null;
  }
  if (!stripe && needsStripeToClose(billing)) {
    return jsonError(409, 'This company still has a subscription, and billing is not connected here, so it cannot be cancelled. Nothing was deleted. Contact support to close the account.');
  }
  let cancelled: string[] = [];
  if (stripe && (billing.stripe_customer_id || billing.stripe_subscription_id)) {
    try {
      cancelled = await cancelCompanySubscriptions(stripe, billing);
    } catch (err) {
      console.error('Could not cancel the subscription while closing a company', err);
      const already = err instanceof BillingCancelError ? err.cancelled.length : 0;
      return jsonError(
        502,
        already
          ? `${already} subscription${already === 1 ? ' was' : 's were'} cancelled, but the rest could not be cancelled with Stripe just now, so nothing was deleted. Try again in a few minutes; closing again only cancels what is left.`
          : 'Your subscription could not be cancelled with Stripe just now, so nothing was deleted. Try again in a few minutes.'
      );
    }
  }

  // 3. The stored files the owner may remove. Files the storage rules protect stay, and are counted.
  const files = await removeCompanyFiles(ctx.supabase, ctx.company.id, { knownPaths: { [ATTACHMENTS_BUCKET]: attachmentPaths } });
  if (!files.complete) {
    // Fail closed: closing now would orphan files nobody counted, with no way back in to retry.
    console.warn(`Closing company ${ctx.company.id} stopped: stored files could not all be checked (${files.removed} removed, ${files.left.length} left)`, files.leftByBucket);
    return jsonError(
      503,
      cancelled.length
        ? 'Your subscription was cancelled, so there will be no more charges, but your stored files could not all be checked, so the company account was not closed. Try again in a moment; each try removes more files.'
        : 'Your stored files could not all be checked, so the company account was not closed and nothing else was deleted. Try again in a moment; each try removes more files.'
    );
  }

  // 4. The company and every row it owns
  const { error: closeError } = await ctx.supabase.rpc('close_company', { p_confirm_name: storedName });
  if (closeError) {
    if (['42501', '22023', 'P0002'].includes(closeError.code ?? '')) return dbError(closeError, 'closing the company account');
    console.error('Could not close the company account', closeError);
    const stopped = cancelled.length ? 'Your subscription was cancelled, so there will be no more charges, and ' : '';
    const removed = files.removed ? `${files.removed} stored file${files.removed === 1 ? ' was' : 's were'} already removed, but ` : '';
    const lead = stopped || removed ? `${stopped}${removed}the` : 'The';
    return jsonError(500, `${lead} company account could not be closed. Try again in a moment.`);
  }
  if (files.left.length) {
    // Nobody signed in can list or open these any more, but a signed link issued before closure
    // works until it expires. Listed by bucket for whoever clears storage with the service key.
    console.warn(`Closed company ${ctx.company.id}: ${files.left.length} stored files could not be removed`, files.leftByBucket);
  }

  // 5. Signed out everywhere: the account they were signed in to is gone
  try {
    const { error } = await ctx.supabase.auth.signOut();
    if (error) console.error('Sign-out after closing the company failed', error);
  } catch (err) {
    console.error('Sign-out after closing the company failed', err);
  }

  return NextResponse.json({
    data: {
      closed: true,
      subscriptions_cancelled: cancelled.length,
      files_removed: files.removed,
      files_left: files.left.length,
      files_left_by_bucket: Object.fromEntries(Object.entries(files.leftByBucket).map(([bucket, paths]) => [bucket, paths.length])),
      files_checked: files.complete,
    },
  });
}

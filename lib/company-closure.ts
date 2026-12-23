// Closing a company account, the steps before the database deletes it (public.close_company in
// 20261113000140_company_logo_and_closure.sql): stop Stripe billing, then remove the company's
// stored files. Billing is stopped first and a failure there deletes nothing. File removal runs
// before the database delete because afterwards nobody signed in can reach the files — so a
// failure after some files are removed leaves the company standing with those files gone, and
// closing again is the retry: every step is safe to run twice. See docs/company-closure.md.
import type Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ATTACHMENTS_BUCKET } from '@/lib/attachments';
import { subscriptionEnded } from '@/lib/billing';
import { COMPANY_LOGOS_BUCKET } from '@/lib/company-logo';
import { JOB_PHOTOS_BUCKET } from '@/lib/daily-log';

/**
 * Every bucket that holds company files, each under <company id>/. All three private buckets the
 * migrations create: job photos (daily logs and safety records), record attachments (drawings,
 * documents, site vault) and the company logo. A bucket added later must be added here, or closure
 * silently leaves its files behind — tests/company-closure.test.ts checks this list against the
 * bucket names in the code and migrations.
 */
export const COMPANY_FILE_BUCKETS = [JOB_PHOTOS_BUCKET, ATTACHMENTS_BUCKET, COMPANY_LOGOS_BUCKET];

export interface CompanyBilling {
  id: string;
  subscription_status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
}

/**
 * True while Stripe may still charge this company: it is paying or past due, or it has a
 * subscription that has not been cancelled (an unfinished first payment can still go through).
 */
export function mayStillBill(company: Pick<CompanyBilling, 'subscription_status' | 'stripe_subscription_id'>): boolean {
  if (company.subscription_status === 'active' || company.subscription_status === 'past_due') return true;
  return !!company.stripe_subscription_id && company.subscription_status !== 'canceled';
}

/**
 * True when closure must not proceed without reaching Stripe. Wider than mayStillBill: a company
 * row that says "canceled" can still have another live subscription on its Stripe customer (a
 * second checkout, a subscription the webhook never wrote back), and only listing that customer
 * proves otherwise. No customer and no subscription is the only state that needs no Stripe.
 */
export function needsStripeToClose(company: CompanyBilling): boolean {
  return mayStillBill(company) || !!company.stripe_customer_id;
}

/**
 * True when the row says billing may continue but carries no Stripe ids to cancel it by. There is
 * nothing to call: closing anyway could leave a charge running with no company left to stop it
 * from, so the route refuses and sends the owner to support instead.
 */
export function mayBillWithoutStripeIds(company: CompanyBilling): boolean {
  return mayStillBill(company) && !company.stripe_customer_id && !company.stripe_subscription_id;
}

/** Cancelling stopped part-way. `cancelled` holds the subscriptions already ended, for honest copy. */
export class BillingCancelError extends Error {
  constructor(
    readonly cancelled: string[],
    cause: unknown
  ) {
    super(`Could not cancel every subscription: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'BillingCancelError';
  }
}

const isMissing = (err: unknown) => (err as { code?: string } | null)?.code === 'resource_missing';
const customerOf = (sub: Pick<Stripe.Subscription, 'customer'>) => (typeof sub.customer === 'string' ? sub.customer : (sub.customer?.id ?? null));

/**
 * Cancels, at once, every subscription Stripe could still bill the company for: all of its
 * customer's subscriptions that have not ended, and the one on the company row. Returns their ids.
 * Throws if Stripe can't be reached, so the caller stops before deleting anything.
 */
export async function cancelCompanySubscriptions(stripe: Stripe, company: CompanyBilling): Promise<string[]> {
  const live = new Set<string>();
  if (company.stripe_customer_id) {
    let startingAfter: string | undefined;
    for (;;) {
      let page: Stripe.ApiList<Stripe.Subscription>;
      try {
        page = await stripe.subscriptions.list({ customer: company.stripe_customer_id, status: 'all', limit: 100, ...(startingAfter ? { starting_after: startingAfter } : {}) });
      } catch (err) {
        // A customer deleted in Stripe has nothing left to bill
        if (isMissing(err)) break;
        throw err;
      }
      for (const sub of page.data) if (!subscriptionEnded(sub.status)) live.add(sub.id);
      if (!page.has_more || !page.data.length) break;
      startingAfter = page.data[page.data.length - 1].id;
    }
  }
  if (company.stripe_subscription_id && !live.has(company.stripe_subscription_id)) {
    let sub: Stripe.Subscription | null = null;
    try {
      sub = await stripe.subscriptions.retrieve(company.stripe_subscription_id);
    } catch (err) {
      if (!isMissing(err)) throw err;
    }
    // Never another customer's subscription, whatever the row says
    const ours = !company.stripe_customer_id || (sub && customerOf(sub) === company.stripe_customer_id);
    if (sub && ours && !subscriptionEnded(sub.status)) live.add(sub.id);
  }
  const cancelled: string[] = [];
  for (const id of live) {
    try {
      // Immediate, not at period end: no further charges, and no refund for time already paid.
      // The idempotency key is stable per company and subscription, so a retry after a partial
      // failure re-asks Stripe for the same cancellation instead of starting a new one; a
      // subscription already ended is also skipped by the listing above.
      await stripe.subscriptions.cancel(id, {}, { idempotencyKey: `close-company:${company.id}:${id}` });
    } catch (err) {
      throw new BillingCancelError(cancelled, err);
    }
    cancelled.push(id);
  }
  return cancelled;
}

type Storage = ReturnType<SupabaseClient['storage']['from']>;
type Listed = { name: string; id: string | null };

export interface FileRemoval {
  /** Files deleted. */
  removed: number;
  /**
   * Files found that the caller may not delete: a photo on a signed or locked record, an
   * attachment whose record is already gone, or any file once the company has lapsed (storage
   * delete policies all require a company that can still write). These stay in storage after the
   * company is deleted; nobody signed in can list or open them, but a signed link issued before
   * closure still works until it expires, and only the service key can delete them for good.
   */
  left: string[];
  /** The same files, by bucket, so the owner and support can see what kind of file is left. */
  leftByBucket: Record<string, string[]>;
  /** False when a folder could not be listed, or time ran out: there may be files nobody counted. */
  complete: boolean;
}

const LIST_PAGE = 1000;
const REMOVE_BATCH = 500;
const LIST_AT_ONCE = 8;

/** Files and sub-folders directly inside one folder. */
async function listFolder(storage: Storage, folder: string): Promise<{ files: string[]; folders: string[] } | null> {
  const files: string[] = [];
  const folders: string[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await storage.list(folder, { limit: LIST_PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) {
      console.error(`Could not list ${folder}`, error);
      return null;
    }
    const entries = (data ?? []) as Listed[];
    // Storage lists a folder as an entry with no id
    for (const entry of entries) (entry.id ? files : folders).push(`${folder}/${entry.name}`);
    if (entries.length < LIST_PAGE) return { files, folders };
  }
}

/** Every file under <company id>/ in one bucket that the caller can see, until the deadline. */
async function listCompanyFiles(storage: Storage, companyId: string, deadline: number): Promise<{ files: string[]; complete: boolean }> {
  const files: string[] = [];
  const queue = [companyId];
  let complete = true;
  while (queue.length) {
    if (Date.now() > deadline) return { files, complete: false };
    const listed = await Promise.all(queue.splice(0, LIST_AT_ONCE).map((folder) => listFolder(storage, folder)));
    for (const result of listed) {
      if (!result) {
        complete = false;
        continue;
      }
      files.push(...result.files);
      queue.push(...result.folders);
    }
  }
  return { files, complete };
}

const PATH_PAGE = 1000;

/**
 * Every attachment path the database records for the company. Needed beside the storage listing:
 * the attachments bucket's read policy only shows a file while its parent record exists and the
 * caller's rank allows reading that module, so a recorded file can be missing from the listing
 * yet still be there — and still be the owner's to remove. Throws on a read failure so the caller
 * stops before anything is cancelled or deleted. Paths outside the company's folder are dropped:
 * they are never this closure's to touch, whatever the row says.
 */
export async function knownAttachmentPaths(supabase: Pick<SupabaseClient, 'from'>, companyId: string): Promise<string[]> {
  const paths: string[] = [];
  for (let from = 0; ; from += PATH_PAGE) {
    const { data, error } = await supabase
      .from('record_attachments')
      .select('path')
      .eq('company_id', companyId)
      .order('path', { ascending: true })
      .range(from, from + PATH_PAGE - 1);
    if (error) throw new Error(`Could not list the company's attachment files: ${error.message}`);
    const rows = (data ?? []) as { path: unknown }[];
    for (const row of rows) {
      if (typeof row.path === 'string' && row.path.startsWith(`${companyId}/`)) paths.push(row.path);
    }
    if (rows.length < PATH_PAGE) return paths;
  }
}

/**
 * Buckets whose read policy is the company folder alone, so a file missing from a fresh listing
 * really is gone. Attachments are not one: their read policy also needs the parent record, so an
 * unlisted attachment may still exist and must stay counted as left, never verified away.
 */
const LISTING_PROVES_GONE = new Set<string>([JOB_PHOTOS_BUCKET, COMPANY_LOGOS_BUCKET]);

/**
 * Removes every stored file of the company that the caller is allowed to remove, as the signed-in
 * user. Storage's own rules decide: what they protect stays, and is reported in `left`.
 * `knownPaths` adds database-recorded paths per bucket to whatever the listing finds.
 * Safe to run again after a partial failure: files already gone are simply not found, and a file
 * another tab removed mid-run is verified against a fresh listing instead of reported as left
 * (except in the attachments bucket, where listing cannot prove absence — see above).
 */
export async function removeCompanyFiles(
  supabase: Pick<SupabaseClient, 'storage'>,
  companyId: string,
  options: { timeLimitMs?: number; knownPaths?: Record<string, string[]> } = {}
): Promise<FileRemoval> {
  const deadline = Date.now() + (options.timeLimitMs ?? 20_000);
  const result: FileRemoval = { removed: 0, left: [], leftByBucket: {}, complete: true };
  const leave = (bucket: string, paths: string[]) => {
    if (!paths.length) return;
    result.left.push(...paths);
    (result.leftByBucket[bucket] ??= []).push(...paths);
  };
  for (const bucket of COMPANY_FILE_BUCKETS) {
    const storage = supabase.storage.from(bucket);
    const { files: listed, complete } = await listCompanyFiles(storage, companyId, deadline);
    if (!complete) result.complete = false;
    const known = (options.knownPaths?.[bucket] ?? []).filter((path) => path.startsWith(`${companyId}/`));
    const files = [...new Set([...listed, ...known])];
    const unremoved: string[] = [];
    for (let i = 0; i < files.length; i += REMOVE_BATCH) {
      if (Date.now() > deadline) {
        // Known files not yet attempted. Incomplete, so the caller stops and the owner retries;
        // each attempt removes more, so a company with very many files still gets there.
        result.complete = false;
        unremoved.push(...files.slice(i));
        break;
      }
      const batch = files.slice(i, i + REMOVE_BATCH);
      const { data, error } = await storage.remove(batch);
      if (error) {
        console.error(`Could not remove files from ${bucket}`, error);
        unremoved.push(...batch);
        continue;
      }
      const gone = new Set(((data ?? []) as { name: string }[]).map((f) => f.name));
      result.removed += gone.size;
      unremoved.push(...batch.filter((path) => !gone.has(path)));
    }
    if (!unremoved.length) continue;
    if (!LISTING_PROVES_GONE.has(bucket) || Date.now() > deadline) {
      if (Date.now() > deadline && LISTING_PROVES_GONE.has(bucket)) result.complete = false;
      leave(bucket, unremoved);
      continue;
    }
    // A path storage did not report removing is either protected or already gone (a second tab,
    // an earlier attempt). Re-list its folder and only report what is still there.
    const folders = new Map<string, string[]>();
    for (const path of unremoved) {
      const folder = path.slice(0, path.lastIndexOf('/'));
      (folders.get(folder) ?? folders.set(folder, []).get(folder)!).push(path);
    }
    for (const [folder, paths] of folders) {
      const listedAgain = await listFolder(storage, folder);
      if (!listedAgain) {
        result.complete = false;
        leave(bucket, paths);
        continue;
      }
      const present = new Set(listedAgain.files);
      leave(
        bucket,
        paths.filter((path) => present.has(path))
      );
    }
  }
  return result;
}

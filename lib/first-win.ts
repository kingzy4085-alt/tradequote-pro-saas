// The path from a first quote to a paid job. The dashboard checklist, how much of the menu a new company
// sees, and which trial email goes out all read from here, so they can't disagree.
import type { SupabaseClient } from '@supabase/supabase-js';

export type Milestone = 'quote' | 'sent' | 'change' | 'billed' | 'costed';

export interface Progress {
  done: ReadonlySet<Milestone>;
  /** A client has accepted a proposal. */
  signed: boolean;
  /** More than one person is in the company. */
  crew: boolean;
  /** The estimate to open next, or null if there is none. */
  estimateId: string | null;
  /** Only the labelled sample estimate exists so far — no real job priced yet. */
  sampleOnly: boolean;
}

/** What a sample estimate's title starts with. See lib/starter-estimate.ts. */
export const SAMPLE_PREFIX = 'Sample: ';

/**
 * Where one company is. Runs as the signed-in user on the dashboard, and as the server in the trial email
 * job, so the company is always named. Null if any part could not be read: unknown is not the same as undone.
 */
export async function loadProgress(db: SupabaseClient, companyId: string): Promise<Progress | null> {
  const some = (table: string, statuses?: string[]) => {
    const q = db.from(table).select('id', { count: 'exact', head: true }).eq('company_id', companyId);
    return statuses ? q.in('status', statuses) : q;
  };
  const [estimates, sent, signed, changes, invoices, hours, people] = await Promise.all([
    db.from('estimates').select('id, title').eq('company_id', companyId).order('created_at', { ascending: false }).limit(20),
    some('proposals', ['Sent', 'Accepted', 'Declined']),
    some('proposals', ['Accepted']),
    some('change_orders', ['Sent', 'Approved', 'Rejected']),
    some('invoices'),
    some('timecards', ['Approved', 'Exported']),
    db.from('company_users').select('user_id', { count: 'exact', head: true }).eq('company_id', companyId),
  ]);
  const failed = [estimates, sent, signed, changes, invoices, hours, people].find((r) => r.error);
  if (failed) {
    console.error('Could not read how far a company has got', failed.error);
    return null;
  }
  const rows = (estimates.data ?? []) as { id: string | number; title: string | null }[];
  const own = rows.find((r) => !r.title?.startsWith(SAMPLE_PREFIX));
  const done = new Set<Milestone>();
  if (own) done.add('quote');
  if (sent.count) done.add('sent');
  if (changes.count) done.add('change');
  if (invoices.count) done.add('billed');
  if (hours.count) done.add('costed');
  return { done, signed: !!signed.count, crew: (people.count ?? 0) > 1, estimateId: own || rows[0] ? String((own ?? rows[0]).id) : null, sampleOnly: !own && rows.length > 0 };
}

/** Until a company has sent a proposal and billed for work, show it the quote-to-paid tools first. */
export const isSettled = (done: ReadonlySet<Milestone>) => done.has('sent') && done.has('billed');

/** The same answer for the menu, from two small reads. If they fail, show the whole menu. */
export async function menuIsSettled(db: SupabaseClient, companyId: string): Promise<boolean> {
  const [sent, billed] = await Promise.all([
    db.from('proposals').select('id', { count: 'exact', head: true }).eq('company_id', companyId).in('status', ['Sent', 'Accepted', 'Declined']),
    db.from('invoices').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
  ]);
  if (sent.error || billed.error) return true;
  return !!sent.count && !!billed.count;
}

/** The modules one job passes through, in order. */
export const FIRST_MODULES = ['crm', 'estimates', 'proposals', 'projects', 'change-orders', 'timecards', 'progress-billing', 'invoices', 'job-costing'];

export interface FirstWinStep {
  id: Milestone;
  title: string;
  how: string;
  href: string;
  action: string;
}

export function firstWinSteps(estimateId: string | null): FirstWinStep[] {
  const estimate = estimateId ? `/estimates/${estimateId}` : '/estimates?new=1';
  return [
    { id: 'quote', title: 'Price a real job', how: estimateId ? 'An estimate is started for you. Put your job name on it, then set your labour rate, markup and parts.' : 'Set your labour rate and markup, then change the parts until it is your price.', href: estimate, action: estimateId ? 'Open the estimate' : 'Start an estimate' },
    { id: 'sent', title: 'Send it for a signature', how: 'Open the estimate, press Create proposal, then share the link. Your client signs on their phone.', href: estimate, action: 'Open the estimate' },
    { id: 'change', title: 'Get an extra approved', how: 'Price the change and send it before the work is done. The contract total follows.', href: '/change-orders?new=1', action: 'Write a change order' },
    { id: 'billed', title: 'Bill for progress', how: 'Create the invoice with holdback and tax worked out.', href: '/invoices', action: 'Create an invoice' },
    { id: 'costed', title: 'Check the margin', how: 'Approve the hours on the job, then see cost against contract.', href: '/job-costing', action: 'Open job costing' },
  ];
}

/** Billing and costing one job is the whole loop, so the checklist has done its work. */
export const checklistIsFinished = (done: ReadonlySet<Milestone>) => done.has('billed') && done.has('costed');

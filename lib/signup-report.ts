// The numbers behind /operator/signups: every company created in a range, the channel it came from, and how far it
// got. The steps are the scoreboard's own (lib/funnel.ts), so the two can't disagree. Companies only: no person's
// name, address or phone number is read.
import type { SupabaseClient } from '@supabase/supabase-js';
import { AttributionSchema, sourceOnly } from './attribution';
import { activationFromRecords, type ActivationCompany, type ActivationEstimate, type ActivationShare } from './funnel';
import { TABLE_MISSING } from './growth-events';
import { CHANNELS, heardFromLabel, lastLink, signupChannel, type Channel, type SignupChannel } from './signup-source';

export interface Steps {
  estimate: boolean;
  proposal: boolean;
  subscribed: boolean;
}
export interface Signup extends Steps {
  id: string;
  company: string;
  province: string;
  created_at: string;
  from: SignupChannel;
  last_link: string | null;
  answer: string | null;
  is_test: boolean;
}
export type ChannelCount = { channel: Channel; trials: number } & Record<keyof Steps, number>;
export interface SignupReport {
  /** Newest first, our own tests included and marked. */
  signups: Signup[];
  /** Tests left out. Most trials first. */
  channels: ChannelCount[];
  total: Omit<ChannelCount, 'channel'>;
  tests: number;
  /** The table is not in this database yet. Channels then come from the signup events alone, without answers or tests. */
  table_missing: boolean;
}

type DbError = { code?: string; message: string };
type Query = (from: number, to: number) => PromiseLike<{ data: unknown; error: DbError | null }>;
const PAGE = 1000;
const IDS = 100;

/** Every row, or null when the table is not there. Any other failure throws: a short count must not pass for a real one. */
async function readAll<T>(query: Query): Promise<T[] | null> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await query(rows.length, rows.length + PAGE - 1);
    if (error && TABLE_MISSING.has(error.code ?? '')) return null;
    if (error) throw new Error(error.message);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

async function readFor<T>(ids: string[], query: (ids: string[]) => Query): Promise<T[] | null> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += IDS) {
    const page = await readAll<T>(query(ids.slice(i, i + IDS)));
    if (!page) return null;
    rows.push(...page);
  }
  return rows;
}

function byCompany<T extends { company_id: string }>(rows: T[] | null): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows ?? []) map.set(row.company_id, [...(map.get(row.company_id) ?? []), row]);
  return map;
}

// A company is sometimes named after a mailbox or a phone number. A numbered company (102345678 Saskatchewan Ltd.) keeps its name.
const withoutContact = (name: string) => name.replace(/\S+@\S+/g, '[email]').replace(/(\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g, '[phone]');

/** Companies created from `since` up to, not including, `until`. Read with the service role: only an operator page may call it. */
export async function readSignups(admin: SupabaseClient, range: { since: string; until: string }, now = new Date()): Promise<SignupReport> {
  const companies =
    (await readAll<ActivationCompany & { name: string; province: string }>((a, b) =>
      admin
        .from('companies')
        .select('id, name, province, created_at, subscription_status, stripe_subscription_id')
        .gte('created_at', range.since)
        .lt('created_at', range.until)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(a, b)
    )) ?? [];
  const ids = companies.map((c) => c.id);
  const [sources, events, estimates, shares] = await Promise.all([
    readFor<{ company_id: string; attribution: unknown; heard_from: string | null; is_test: boolean }>(ids, (some) => (a, b) =>
      admin.from('company_signup_sources').select('company_id, attribution, heard_from, is_test').in('company_id', some).order('company_id', { ascending: true }).range(a, b)
    ),
    readFor<{ key: string; company_id: string; data: unknown }>(ids, (some) => (a, b) =>
      admin.from('growth_events').select('key, company_id, data').in('key', some.map((id) => `trial_started:${id}`)).order('key', { ascending: true }).range(a, b)
    ),
    readFor<ActivationEstimate>(ids, (some) => (a, b) => admin.from('estimates').select('company_id, title, created_at').in('company_id', some).order('id', { ascending: true }).range(a, b)),
    readFor<ActivationShare>(ids, (some) => (a, b) =>
      admin.from('proposal_shares').select('company_id, proposal_id, created_at, decision, decided_at').in('company_id', some).order('id', { ascending: true }).range(a, b)
    ),
  ]);
  const [sourceOf, eventOf, estimatesOf, sharesOf] = [byCompany(sources), byCompany(events), byCompany(estimates), byCompany(shares)];

  const signups = companies.map((c): Signup => {
    const kept = sourceOf.get(c.id)?.[0];
    // No row: a company from before this was kept, or one whose save failed. The daily sweep noted its signup link.
    const attribution = sourceOnly(AttributionSchema.parse((kept ? kept.attribution : eventOf.get(c.id)?.[0]?.data) ?? {}));
    const { milestones } = activationFromRecords({ companies: [c], estimates: estimatesOf.get(c.id) ?? [], shares: sharesOf.get(c.id) ?? [], now });
    return {
      id: c.id,
      company: withoutContact(c.name),
      province: c.province,
      created_at: c.created_at,
      from: signupChannel(attribution, kept?.heard_from),
      last_link: lastLink(attribution),
      answer: heardFromLabel(kept?.heard_from),
      is_test: kept?.is_test === true,
      estimate: milestones.first_estimate.reached > 0,
      proposal: milestones.proposal_sent.reached > 0,
      subscribed: milestones.paid.reached > 0,
    };
  });

  const real = signups.filter((s) => !s.is_test);
  const count = (list: Signup[]) => ({
    trials: list.length,
    estimate: list.filter((s) => s.estimate).length,
    proposal: list.filter((s) => s.proposal).length,
    subscribed: list.filter((s) => s.subscribed).length,
  });
  const channels = (Object.keys(CHANNELS) as Channel[])
    .map((channel) => ({ channel, ...count(real.filter((s) => s.from.channel === channel)) }))
    .filter((c) => c.trials > 0)
    .sort((a, b) => b.trials - a.trials);
  return { signups, channels, total: count(real), tests: signups.length - real.length, table_missing: sources === null };
}

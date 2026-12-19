// Loads the calendar's dated records. Server only: it takes the signed-in user's own Supabase
// client, so row security decides which rows come back, and nothing here uses the service role.
import type { SupabaseClient } from '@supabase/supabase-js';
import { toItems, type CalendarItem, type CalendarSource } from '@/lib/calendar';
import { getModule, type ModuleDef } from '@/lib/modules';

/** Most records one module puts on a single view. Past this the page says so. */
export const PER_MODULE = 500;

type Row = Record<string, unknown>;

/** One module's records that touch the range. A crew booking counts if any of its days fall in it. */
async function loadModule(supabase: SupabaseClient, mod: ModuleDef, sources: CalendarSource[], from: string, to: string): Promise<{ rows: Row[]; more: boolean } | null> {
  const columns = new Set(['id', 'title', 'status', ...sources.flatMap((source) => (source.end ? [source.start, source.end] : [source.start]))]);
  if (mod.slug === 'progress-billing') columns.add('invoice_id');
  let query = supabase.from(mod.table).select([...columns].join(', '));
  const span = sources.find((source) => source.end);
  if (span) {
    // The start counts too: a booking with no end, or one that ends before it starts, is a one-day item
    query = query.lte(span.start, to).or(`${span.start}.gte.${from},${span.end}.gte.${from}`);
  } else if (sources.length === 1) {
    query = query.gte(sources[0].start, from).lte(sources[0].start, to);
  } else {
    query = query.or(sources.map((source) => `and(${source.start}.gte.${from},${source.start}.lte.${to})`).join(','));
  }
  const { data, error } = await query.order(sources[0].start, { ascending: true }).limit(PER_MODULE + 1);
  if (error) {
    console.error(`Could not load ${mod.slug} for the calendar`, error);
    return null;
  }
  const rows = (data ?? []) as unknown as Row[];
  return { rows: rows.slice(0, PER_MODULE), more: rows.length > PER_MODULE };
}

export interface CalendarFeed {
  items: CalendarItem[];
  /** Names of modules that couldn't be read, so a gap is never shown as an empty day. */
  failed: string[];
  /** Names of modules with more records than one view shows. */
  cut: string[];
}

/** Everything the given sources have between two days, inclusive. */
export async function loadCalendar(supabase: SupabaseClient, sources: CalendarSource[], from: string, to: string): Promise<CalendarFeed> {
  const loaded = await Promise.all(
    [...new Set(sources.map((source) => source.module))].map(async (slug) => {
      const mod = getModule(slug)!;
      const mine = sources.filter((source) => source.module === slug);
      return { mod, mine, result: await loadModule(supabase, mod, mine, from, to) };
    }),
  );
  // A draw and the invoice made from it carry the same holdback date. Show it once, on the draw.
  const drawn = new Set(loaded.filter((l) => l.mod.slug === 'progress-billing').flatMap((l) => l.result?.rows.map((row) => `invoice-holdback:${row.invoice_id}`) ?? []));
  return {
    items: loaded.flatMap(({ mine, result }) => (result ? mine.flatMap((source) => toItems(source, result.rows)).filter((item) => !drawn.has(item.key)) : [])),
    failed: loaded.filter((l) => !l.result).map((l) => l.mod.label),
    cut: loaded.filter((l) => l.result?.more).map((l) => l.mod.label),
  };
}

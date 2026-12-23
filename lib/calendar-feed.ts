// Loads the calendar's dated records. Server only: it takes the signed-in user's own Supabase
// client, so row security decides which rows come back, and nothing here uses the service role.
import type { SupabaseClient } from '@supabase/supabase-js';
import { toItems, type CalendarItem, type CalendarSource } from '@/lib/calendar';
import { getModule, type ModuleDef } from '@/lib/modules';
import { recordConfig, withDerivedRecordState } from '@/lib/records';

/** Most records one module puts on a single view. Past this the page says so. */
export const PER_MODULE = 500;

type Row = Record<string, unknown>;

/** One module's records that touch the range. A crew booking counts if any of its days fall in it. */
async function loadModule(supabase: SupabaseClient, mod: ModuleDef, sources: CalendarSource[], from: string, to: string): Promise<{ rows: Row[]; more: boolean } | null> {
  const columns = new Set(['id', 'title', 'status', ...sources.flatMap((source) => (source.end ? [source.start, source.end] : [source.start]))]);
  if (mod.fields.some((field) => field.key === 'project_id')) columns.add('project_id');
  for (const source of sources) if (source.personField) columns.add(source.personField);
  // Signed records (tailgate, safety inspection, LOTO) read their status from the signatures,
  // not the cached column, which can lag — the same derivation the list pages use. The
  // signatures themselves are stripped by withDerivedRecordState and never reach the page.
  if (recordConfig(mod.slug)) columns.add('signatures');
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
  const rows = ((data ?? []) as unknown as Row[]).map((row) => {
    if (!recordConfig(mod.slug)) return row;
    // PostgREST hands jsonb back parsed; a text copy (tests, exports) needs parsing first
    const signatures = typeof row.signatures === 'string' ? safeParse(row.signatures) : row.signatures;
    return withDerivedRecordState(mod.slug, { ...row, signatures });
  });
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

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

/**
 * Names for the projects these items belong to, read as the signed-in user so row security
 * decides. Only call this for someone who may read projects; a failure leaves names off
 * rather than failing the calendar.
 */
export async function loadProjectTitles(supabase: SupabaseClient, items: CalendarItem[]): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  for (const item of items) if (item.projectId && item.projectTitle) titles.set(item.projectId, item.projectTitle);
  const ids = [...new Set(items.map((item) => item.projectId).filter((id): id is string => !!id && !titles.has(id)))].slice(0, PER_MODULE);
  if (ids.length === 0) return titles;
  const { data, error } = await supabase.from('projects').select('id, title').in('id', ids).limit(PER_MODULE);
  if (error) {
    console.error('Could not load project names for the calendar', error);
    return titles;
  }
  for (const row of (data ?? []) as unknown as Row[]) {
    if (typeof row.id === 'string' && typeof row.title === 'string' && row.title.trim()) titles.set(row.id, row.title.trim());
  }
  return titles;
}

/** Items with their project names attached, where a name was found. */
export function withProjectTitles(items: CalendarItem[], titles: Map<string, string>): CalendarItem[] {
  return items.map((item) => (item.projectId && !item.projectTitle && titles.has(item.projectId) ? { ...item, projectTitle: titles.get(item.projectId)! } : item));
}

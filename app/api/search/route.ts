import { NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { NOT_TEXT_COLUMN_ERROR, SEARCH_PER_MODULE, cleanQuery, numberSafeFilter, searchFilter, searchTargets, toHit, type SearchGroup } from '@/lib/search';

export const dynamic = 'force-dynamic';

/**
 * One search across every module the caller's role can read. Each query runs as the
 * signed-in user, so row security decides what comes back (their company, their own rows).
 */
export async function GET(request: Request) {
  const ctx = await requireApi({ minRank: 1 });
  if (ctx instanceof Response) return ctx;

  const q = cleanQuery(new URL(request.url).searchParams.get('q'));
  if (!q) return NextResponse.json({ groups: [] });

  const targets = searchTargets(ctx.role);
  const results = await Promise.all(
    targets.map(async (target): Promise<SearchGroup | null> => {
      const run = (filter: string) =>
        ctx.supabase
          .from(target.mod.table)
          .select(['id', 'status', ...target.columns].join(', '))
          .or(filter)
          .order('updated_at', { ascending: false })
          .limit(SEARCH_PER_MODULE);
      let { data, error } = await run(searchFilter(target.columns, q));
      // A record number stored as an integer can't be matched as text: match it exactly instead
      if (error?.code === NOT_TEXT_COLUMN_ERROR) ({ data, error } = await run(numberSafeFilter(target.columns, q)));
      if (error) {
        // One module failing shouldn't blank the rest of the results
        console.error(`Search failed in ${target.mod.slug}`, error);
        return null;
      }
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      if (!rows.length) return null;
      return { slug: target.mod.slug, label: target.mod.label, hits: rows.map((row) => toHit(target, row, q)) };
    })
  );

  return NextResponse.json({ groups: results.filter((g): g is SearchGroup => g !== null) });
}

import { NextResponse } from 'next/server';
import { requireApi } from '@/lib/api';
import { NOT_TEXT_COLUMN_ERROR, SEARCH_PER_MODULE, SEARCH_POOL, cleanQuery, numberSafeFilter, rankRows, scoreRow, searchFilter, searchTargets, toHit, type SearchGroup } from '@/lib/search';

export const dynamic = 'force-dynamic';

/**
 * One search across every module the caller's role can read. Each query runs as the
 * signed-in user, so row security decides what comes back (their company, their own rows).
 * A pool is fetched per module and ranked by how well it answers, so the five shown are the
 * best five, not merely the five most recently edited. Groups are ordered by their best hit.
 */
export async function GET(request: Request) {
  const ctx = await requireApi({ minRank: 1 });
  if (ctx instanceof Response) return ctx;

  const q = cleanQuery(new URL(request.url).searchParams.get('q'));
  if (!q) return NextResponse.json({ groups: [], failed: 0 });

  const targets = searchTargets(ctx.role);
  let failed = 0;
  const results = await Promise.all(
    targets.map(async (target, order): Promise<{ group: SearchGroup; best: number; order: number } | null> => {
      const run = (filter: string) =>
        ctx.supabase
          .from(target.mod.table)
          .select(['id', 'status', 'updated_at', ...target.columns].join(', '))
          .or(filter)
          .order('updated_at', { ascending: false })
          .limit(SEARCH_POOL);
      let { data, error } = await run(searchFilter(target.columns, q, target.phoneColumns));
      // A record number stored as an integer can't be matched as text: match it exactly instead
      if (error?.code === NOT_TEXT_COLUMN_ERROR) ({ data, error } = await run(numberSafeFilter(target.columns, q, target.phoneColumns)));
      if (error) {
        // One module failing shouldn't blank the rest of the results, but it is reported:
        // "nothing matches" and "half the app couldn't be searched" are different answers.
        console.error(`Search failed in ${target.mod.slug}`, error);
        failed++;
        return null;
      }
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      if (!rows.length) return null;
      const ranked = rankRows(target, rows, q);
      const shown = ranked.slice(0, SEARCH_PER_MODULE);
      return {
        group: { slug: target.mod.slug, label: target.mod.label, hits: shown.map((row) => toHit(target, row, q)), more: rows.length > shown.length },
        best: scoreRow(target, ranked[0], q),
        order,
      };
    })
  );

  // Every module failed: that is an error, not an empty result.
  if (targets.length > 0 && failed === targets.length) {
    return NextResponse.json({ error: 'Search could not be reached. Try again.' }, { status: 502 });
  }

  const groups = results
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => b.best - a.best || a.order - b.order)
    .map((r) => r.group);
  return NextResponse.json({ groups, failed });
}

from pathlib import Path
import re
p = Path(r'C:\Users\kylei\scopeiron-pro-reconcile\app\(app)\page.tsx')
s = p.read_text(encoding='utf-8')
s = s.replace("import { FOLLOW_UP_DAYS, WIN_RATE_DAYS, daysAgo, followUpsDue, winRateSince, type WinRate } from '@/lib/followups';", "import { FOLLOW_UP_DAYS, WIN_RATE_DAYS, daysAgo, type WinRate } from '@/lib/followups';")
s = s.replace("import { PIPELINE_STAGES, toCard, type PipelineKind } from '@/lib/pipeline';", "import { PIPELINE_STAGES, type PipelineKind } from '@/lib/pipeline';")
new='''/** Production compatibility for legacy quote tables: created_at is the available age signal. */
async function loadQuoteStats(ctx: AppContext, today: string): Promise<{ win: WinRate; followUps: number } | null> {
  if (!QUOTE_KINDS.every((kind) => hasRank(ctx.role, getModule(kind)!.read))) return null;
  const since = daysAgo(today, WIN_RATE_DAYS);
  const followUpBefore = daysAgo(today, FOLLOW_UP_DAYS - 1);
  const results = await Promise.all(
    QUOTE_KINDS.flatMap((kind) => {
      const table = getModule(kind)!.table;
      return [
        ctx.supabase.from(table).select('id, status, created_at').in('status', [stageStatus('won', kind), stageStatus('lost', kind)]).gt('created_at', since).limit(QUOTE_ROWS),
        ctx.supabase.from(table).select('id, status, created_at').eq('status', stageStatus('sent', kind)).lt('created_at', followUpBefore).limit(QUOTE_ROWS),
      ];
    })
  );
  if (results.some((r) => r.error)) return null;
  const rows = (i: number) => (results[i].data ?? []) as unknown as Record<string, unknown>[];
  const decided = [
    ...rows(0).map((r) => ({ kind: 'estimates' as const, status: String(r.status ?? '') })),
    ...rows(2).map((r) => ({ kind: 'proposals' as const, status: String(r.status ?? '') })),
  ];
  const won = decided.filter((c) => c.status === stageStatus('won', c.kind)).length;
  return { win: { won, decided: decided.length, rate: decided.length ? Math.round((won / decided.length) * 100) : null }, followUps: rows(1).length + rows(3).length };
}
'''
pattern=r"/\*\* Win rate over the last 90 days.*?\nasync function loadQuoteStats\(.*?\n}\n"
s2,n=re.subn(pattern,new,s,flags=re.S)
if n != 1:
    raise SystemExit(f'STOP: found {n} loadQuoteStats blocks; file not changed')
p.write_text(s2, encoding='utf-8')
print('PATCH APPLIED')

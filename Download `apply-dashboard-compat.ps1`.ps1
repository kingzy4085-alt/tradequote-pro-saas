$ErrorActionPreference = 'Stop'
$repo = 'C:\Users\kylei\scopeiron-pro-reconcile'
$p = Join-Path $repo 'app\(app)\page.tsx'
Set-Location $repo

if ((git branch --show-current).Trim() -ne 'fix/production-dashboard-compat') {
  throw 'STOP: wrong branch. Expected fix/production-dashboard-compat.'
}

$src = [IO.File]::ReadAllText($p)
$backup = "$p.before-production-compat"
[IO.File]::WriteAllText($backup, $src, [Text.UTF8Encoding]::new($false))

$src = $src.Replace(
  "import { FOLLOW_UP_DAYS, WIN_RATE_DAYS, daysAgo, followUpsDue, winRateSince, type WinRate } from '@/lib/followups';",
  "import { FOLLOW_UP_DAYS, WIN_RATE_DAYS, daysAgo, type WinRate } from '@/lib/followups';"
)
$src = $src.Replace(
  "import { PIPELINE_STAGES, toCard, type PipelineKind } from '@/lib/pipeline';",
  "import { PIPELINE_STAGES, type PipelineKind } from '@/lib/pipeline';"
)

$newFunction = @'
/**
 * Production compatibility: the legacy estimates/proposals tables do not have updated_at/notes.
 * Use created_at as the age signal until the canonical schema is reconciled, and only request
 * columns present in both generations. This keeps the dashboard honest without fabricating rows.
 */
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

  const asCard = (row: Record<string, unknown>, kind: PipelineKind) => ({
    id: String(row.id),
    kind,
    status: String(row.status ?? ''),
    updated_at: String(row.created_at ?? ''),
    title: '',
    client: null,
    amount: null,
    date: null,
  });
  const cards = (i: number, kind: PipelineKind) =>
    ((results[i].data ?? []) as unknown as Record<string, unknown>[]).map((row) => asCard(row, kind));
  const decided = [...cards(0, 'estimates'), ...cards(2, 'proposals')];
  const waiting = [...cards(1, 'estimates'), ...cards(3, 'proposals')];
  const won = decided.filter((c) => c.status === stageStatus('won', c.kind)).length;
  const decidedCount = decided.length;
  return {
    win: { won, decided: decidedCount, rate: decidedCount ? Math.round((won / decidedCount) * 100) : null },
    followUps: waiting.length,
  };
}
'@

$pattern = '(?ms)^/\*\* Win rate over the last 90 days.*?^}\r?\n(?=\r?\nconst SEVERITY_CHIP)'
$m = [regex]::Matches($src, $pattern)
if ($m.Count -ne 1) { throw "STOP: expected one loadQuoteStats block, found $($m.Count). File not written." }
$src = [regex]::Replace($src, $pattern, ($newFunction.TrimEnd() + "`r`n"), 1)
[IO.File]::WriteAllText($p, $src, [Text.UTF8Encoding]::new($false))

Write-Host 'PATCH APPLIED' -ForegroundColor Green
git diff --check
if ($LASTEXITCODE -ne 0) { throw 'git diff --check failed' }
git diff --stat -- 'app/(app)/page.tsx'
git diff -- 'app/(app)/page.tsx'

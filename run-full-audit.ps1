param(
  [switch]$ApplyFixes,
  [switch]$SkipDb,
  [switch]$SkipTests,
  [switch]$SkipBuild
)
$ErrorActionPreference = "Continue"
$root = "C:\Users\kylei\scopeiron-pro-reconcile"
Set-Location -LiteralPath $root

function Section($title) { Write-Host "`n==================== $title ====================" -ForegroundColor Cyan }

Section "1. INVENTORY: 51 PAGES, 60 APIS, 99 LIBS, 60 TESTS"
$pages = Get-ChildItem -Recurse -File -Path .\app -Filter "page.tsx" -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName.Substring((Resolve-Path .\app).Path.Length) -replace '\\page\.tsx$','' -replace '\\','/' } | ForEach-Object { if ($_ -eq "") { "/" } else { $_ } } | Sort-Object -Unique
$apis  = Get-ChildItem -Recurse -File -Path .\app\api -Filter "route.ts" -ErrorAction SilentlyContinue | ForEach-Object { '/api' + ($_.FullName.Substring((Resolve-Path .\app\api).Path.Length) -replace '\\route\.ts$','' -replace '\\','/') } | Sort-Object -Unique
$libs  = Get-ChildItem -Recurse -File -Path .\lib -Include *.ts,*.tsx -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\(node_modules|\.next)\\' } | ForEach-Object { $_.FullName.Substring((Resolve-Path .\lib).Path.Length + 1) -replace '\\','/' } | Sort-Object -Unique
$tests = Get-ChildItem -Recurse -File -Path .\tests -Include *.test.ts,*.test.tsx,*.spec.ts,*.spec.tsx -ErrorAction SilentlyContinue | ForEach-Object { $_.Name } | Sort-Object -Unique
Write-Host "Pages: $($pages.Count) | APIs: $($apis.Count) | Libs: $($libs.Count) | Tests: $($tests.Count)"

Section "2. LANDING, PRICING ($299) & LIVE SITE"
$planRaw = if (Test-Path ".\lib\plan.ts") { Get-Content -LiteralPath ".\lib\plan.ts" -Raw } else { "" }
$price149App = Get-ChildItem -Recurse -File -Include *.ts,*.tsx,*.js,*.jsx -Path .\app,.\components,.\lib -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\(node_modules|\.next|\.git)\\' } | Select-String -Pattern '\$?\b149\b'
Write-Host "PLAN_PRICE_MONTHLY_CAD = 299 present: $($planRaw -match '\b299\b') | App/Lib/Components hits for 149: $(@($price149App).Count)"
try {
  $r = Invoke-WebRequest -Uri "https://scopeiron-pro-five.vercel.app" -UseBasicParsing -TimeoutSec 20
  Write-Host "Landing HTTP status: $($r.StatusCode)"
} catch {
  Write-Host "Landing HTTP error: $($_.Exception.Message)" -ForegroundColor Yellow
}

if (-not $SkipDb) {
  Section "3. SUPABASE TABLES, RPCS, RLS & STARTER CATALOG"
  $dbCheck = @"
SELECT
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') AS public_tables,
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity = false) AS tables_without_rls,
  (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'clone_starter_catalog') AS clone_fn_cnt,
  (SELECT CASE WHEN pg_get_functiondef('public.create_company(text, text, text)'::regprocedure) ILIKE '%clone_starter_catalog%' THEN 1 ELSE 0 END) AS create_company_calls_clone,
  (SELECT count(*) FROM public.assemblies WHERE company_id = '01fceba0-b908-405c-a240-8afaaeb1fe77') AS pop_asm_cnt,
  (SELECT count(*) FROM public.assembly_items ai JOIN public.assemblies a ON a.id = ai.assembly_id WHERE a.company_id = '01fceba0-b908-405c-a240-8afaaeb1fe77') AS pop_asm_items_cnt,
  (SELECT count(*) FROM public.assemblies WHERE company_id = 'b7d7fa12-ce19-48e5-b717-8d0b642305c3') AS stub_asm_cnt,
  (SELECT count(*) FROM public.estimate_templates WHERE company_id = 'f5c500b5-b051-4d3c-8b52-7b7887c3d348') AS starter_tpl_cnt,
  (SELECT count(*) FROM public.material_price_book WHERE company_id = 'f5c500b5-b051-4d3c-8b52-7b7887c3d348') AS starter_price_book_cnt;
"@
  supabase db query --linked $dbCheck
}

Section "4. ENGINE COVERAGE AUDIT (PAGES vs APIS vs LIBS vs TESTS)"
$engineGroups = @(
  @{ Name = "Auth & Setup"; Match = "auth|login|signup|reset-password|update-password|onboarding|account|company|team" },
  @{ Name = "Billing, Pricing & Webhooks"; Match = "pricing|billing|checkout|portal|webhook|plan|trial|unsubscribe" },
  @{ Name = "Catalog, Price Book & Assemblies"; Match = "price-book|assemblies|costbook|catalog" },
  @{ Name = "Calculators (23 modules)"; Match = "calc/|/tools" },
  @{ Name = "Estimates, Proposals & Portal"; Match = "estimates|proposals|portal|send-proposal" },
  @{ Name = "AI Scope, Voice & Assistant"; Match = "ai/|assistant|voice" },
  @{ Name = "Jobs, CRM, Pipeline & Calendar"; Match = "projects|crm|pipeline|calendar|leads|draw|progress-billing" },
  @{ Name = "Invoices, Payments & Job Costing"; Match = "invoices|payments|job-cost|exports" },
  @{ Name = "Timecards & Field/Safety/Inspections"; Match = "timecards|daily-logs|loto-permits|safety-inspections|tailgate-logs|industrial|attachments|files|print" },
  @{ Name = "Alerts, Search, Cron & Automation"; Match = "alerts|search|cron|automation|followups|rate-limit|client-errors|health" }
)
@(foreach ($g in $engineGroups) {
  $mPages = @($pages | Where-Object { $_ -match $g.Match }).Count
  $mApis  = @($apis  | Where-Object { $_ -match $g.Match }).Count
  $mLibs  = @($libs  | Where-Object { $_ -match $g.Match }).Count
  [PSCustomObject]@{ EngineGroup = $g.Name; Pages = $mPages; Apis = $mApis; Libs = $mLibs }
}) | Format-Table -AutoSize

if (-not $SkipTests) {
  Section "5. TEST SUITE (VITEST)"
  npx vitest run
}
if (-not $SkipBuild) {
  Section "6. TYPECHECK & PRODUCTION BUILD"
  npx tsc --noEmit
  npm run build
}



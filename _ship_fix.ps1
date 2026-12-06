$ErrorActionPreference = "Stop"
$root = (Get-Location).Path.TrimEnd('\')
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$bt = [string][char]96
$dl = [string][char]36

$cebPath = Join-Path $root "app\(app)\estimates\create-estimate-button.tsx"
$raw = [System.IO.File]::ReadAllText($cebPath, [System.Text.Encoding]::UTF8)
$target = "router.push(/estimates/);"
$replacement = "router.push(" + $bt + "/estimates/" + $dl + "{json.data.id}" + $bt + ");"
if ($raw.Contains($target)) {
  $raw = $raw.Replace($target, $replacement)
  [System.IO.File]::WriteAllText($cebPath, $raw, $utf8NoBom)
}

npx tsc --noEmit
if ($LASTEXITCODE -ne 0) { throw "TypeScript check failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "Next.js build failed" }

git add -A
git commit -m "fix(pipeline): resolve hydration, persist customer_id, and carry incl-tax contract value"
git push

param(
  [string]$RepoRoot     = (Split-Path -Parent $PSScriptRoot),
  [string]$RawSitesCsv  = "",
  [string]$BatchCsv     = "",
  [string]$LeadsCsv     = "",
  [string]$OverflowCsv  = "",
  [string]$RejectedCsv  = "",
  [string]$LogFile      = "",
  [int]$MaxBatchSize    = 25,
  # Collects email addresses from the sites in raw-websites.csv. Off by default: PIPEDA restricts
  # gathering addresses with software, even public ones. Get legal advice before using it.
  [switch]$Crawl,
  # Previews on temporary copies. Only the log is written.
  [switch]$DryRun,
  [switch]$SkipSend
)

Set-Location -LiteralPath $RepoRoot
if (-not $RawSitesCsv) { $RawSitesCsv = Join-Path $RepoRoot "sales\raw-websites.csv" }
if (-not $BatchCsv)    { $BatchCsv    = Join-Path $RepoRoot "sales\western-canada-batch-2.csv" }
if (-not $LeadsCsv)    { $LeadsCsv    = Join-Path $RepoRoot "leads.csv" }
if (-not $OverflowCsv) { $OverflowCsv = Join-Path $RepoRoot "sales\overflow-leads.csv" }
if (-not $RejectedCsv) { $RejectedCsv = Join-Path $RepoRoot "sales\rejected-leads.csv" }
if (-not $LogFile)     { $LogFile     = Join-Path $RepoRoot "sales\autopilot.log" }

# Same rule as send-outreach.cjs, so both scripts read one tracker and one suppression list
$TrackerCsv = if ($env:OUTREACH_TRACKER_PATH) { $env:OUTREACH_TRACKER_PATH } else { "$env:USERPROFILE\Desktop\outreach_tracker.csv" }
$SuppressionFile = if ($env:SUPPRESSION_PATH) { $env:SUPPRESSION_PATH } else { Join-Path $RepoRoot "data\suppressed_recipients.txt" }

$previewFiles = @()
if ($DryRun) {
  $runId = [guid]::NewGuid().ToString("N")
  foreach ($name in "RawSitesCsv", "BatchCsv", "LeadsCsv", "OverflowCsv", "RejectedCsv") {
    $real = Get-Variable -Name $name -ValueOnly
    $copy = Join-Path ([System.IO.Path]::GetTempPath()) "outreach-$runId-$name.csv"
    if (Test-Path -LiteralPath $real) { Copy-Item -LiteralPath $real -Destination $copy }
    Set-Variable -Name $name -Value $copy
    $previewFiles += $copy
  }
}

$logDir = Split-Path -Parent $LogFile
if ($logDir -and -not (Test-Path -LiteralPath $logDir)) {
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}

function Write-Log([string]$Msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Msg
  Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8
}

function Get-FallbackWesternCanadaSites {
  return @(
    [PSCustomObject]@{ ShopName = "Pro-Tec Electric Ltd"; Website = "https://www.protecelectricltd.com/"; City = "Moose Jaw"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "L & I Electric"; Website = "https://www.lielectric.ca/"; City = "Moose Jaw"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "Apex Electric Ltd"; Website = "http://www.apexelectric.ca/"; City = "Moose Jaw"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "Arrow Electric Co."; Website = "http://www.arrowelectric.ca"; City = "Moose Jaw"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "Electrical Solutions Inc"; Website = "https://www.electricalsolutionsinc.ca/"; City = "Regina"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "Arrow Plumbing and Heating Co. Ltd."; Website = "http://arrowplumbing.ca"; City = "Regina"; Province = "SK"; Trade = "Plumbing" },
    [PSCustomObject]@{ ShopName = "Age of Electric"; Website = "http://ageofelectric.ca"; City = "Saskatoon"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "All-Brite Electric Co. Ltd."; Website = "http://allbriteelectric.ca"; City = "Saskatoon"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "Canyon Plumbing & Heating"; Website = "https://www.canyonplumbing.com/"; City = "Calgary"; Province = "AB"; Trade = "Plumbing" },
    [PSCustomObject]@{ ShopName = "A K Brown"; Website = "https://www.akbrown.com/"; City = "Calgary"; Province = "AB"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "Furnace Family"; Website = "https://furnacefamily.com/"; City = "Calgary"; Province = "AB"; Trade = "HVAC" },
    [PSCustomObject]@{ ShopName = "Prairie Electric Ltd."; Website = "https://www.prairieelectric.ca/"; City = "Regina"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "Vanguard Mechanical"; Website = "https://www.vanguardmechanical.ca/"; City = "Regina"; Province = "SK"; Trade = "HVAC" },
    [PSCustomObject]@{ ShopName = "Bridge City Electric"; Website = "https://www.bridgecityelectric.ca/"; City = "Saskatoon"; Province = "SK"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "River City Electric"; Website = "https://www.rivercityelectric.ca/"; City = "Edmonton"; Province = "AB"; Trade = "Electrical" }
  )
}

function Invoke-SiteCrawlWithDiagnostics([string]$BaseUrl) {
  $result = [PSCustomObject]@{
    Outcome = "HttpError"
    Status  = "Unreachable"
    Emails  = [System.Collections.Generic.List[string]]::new()
  }

  $uri = [Uri]$BaseUrl
  try {
    $null = [System.Net.Dns]::GetHostAddresses($uri.Host)
  } catch {
    $result.Outcome = "DnsFailure"
    $result.Status  = "DNS failed ($($uri.Host))"
    return $result
  }

  $emailRegex = [regex]'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}'
  $ignorePattern = '(sentry\.io|wixpress\.com|squarespace\.com|@email\.com|example\.|noreply|no-reply|donotreply|\.png|\.jpg|\.webp)'
  $found = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  $reachedHttp = $false
  $lastError = $null

  foreach ($page in @($BaseUrl, ($BaseUrl.TrimEnd('/') + "/contact"), ($BaseUrl.TrimEnd('/') + "/contact-us"))) {
    try {
      $resp = Invoke-WebRequest -Uri $page -TimeoutSec 8 -MaximumRedirection 5 -Headers @{
        "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
      } -ErrorAction Stop
      $reachedHttp = $true
      foreach ($m in $emailRegex.Matches([string]$resp.Content)) {
        $em = $m.Value.Trim().ToLowerInvariant()
        if ($em -notmatch $ignorePattern) { [void]$found.Add($em) }
      }
      if ($found.Count -gt 0) { break }
    } catch {
      $msg = $_.Exception.Message
      if ($msg -match 'timed out|timeout') {
        $lastError = "Timeout on $page"
      } else {
        $lastError = "HTTP error on $page ($msg)"
      }
    }
  }

  foreach ($em in $found) { [void]$result.Emails.Add($em) }

  if ($result.Emails.Count -gt 0) {
    $result.Outcome = "Extracted"
    $result.Status  = "Extracted $($result.Emails.Count) email(s)"
  } elseif ($reachedHttp) {
    $result.Outcome = "NoEmail"
    $result.Status  = "Resolved, no public email found"
  } else {
    $result.Outcome = "HttpError"
    $result.Status  = if ($lastError) { $lastError } else { "DNS resolved, connection failed" }
  }

  return $result
}

Write-Log "=== Autopilot run started ==="

$dnsFailures = 0; $httpOrTimeoutErrors = 0; $noEmailSites = 0; $extractedCount = 0
if ($Crawl) {
  if (-not (Test-Path -LiteralPath $RawSitesCsv)) {
    $rawDir = Split-Path -Parent $RawSitesCsv
    if ($rawDir -and -not (Test-Path -LiteralPath $rawDir)) { New-Item -ItemType Directory -Path $rawDir -Force | Out-Null }
    "ShopName,Website,City,Province,Trade" | Set-Content -LiteralPath $RawSitesCsv -Encoding UTF8
  }

  $rawRows = @(Import-Csv -LiteralPath $RawSitesCsv)
  if ($rawRows.Count -eq 0) {
    Write-Log "No manual rows in raw-websites.csv; seeding Western Canada contractor list..."
    $seedSites = @(Get-FallbackWesternCanadaSites)
    $seedSites | Export-Csv -LiteralPath $RawSitesCsv -NoTypeInformation -Encoding UTF8
    $rawRows = @(Import-Csv -LiteralPath $RawSitesCsv)
  }

  if ($rawRows.Count -gt 0) {
    $extracted = [System.Collections.Generic.List[PSCustomObject]]::new()
    foreach ($row in $rawRows) {
      $url = ([string]$row.Website).Trim()
      if ([string]::IsNullOrWhiteSpace($url)) { continue }
      if ($url -notmatch '^https?://') { $url = "https://$url" }

      $diag = Invoke-SiteCrawlWithDiagnostics -BaseUrl $url
      Write-Log "Site check [$($row.ShopName)] $url -> $($diag.Status)"
      switch ($diag.Outcome) {
        "DnsFailure" { $dnsFailures++ }
        "HttpError"  { $httpOrTimeoutErrors++ }
        "NoEmail"    { $noEmailSites++ }
      }
      foreach ($em in $diag.Emails) {
        $extracted.Add([PSCustomObject]@{ ShopName = $row.ShopName; Email = $em; City = $row.City; Province = $row.Province; Trade = $row.Trade })
      }
    }
    $extractedCount = $extracted.Count
    if ($extractedCount -gt 0) {
      $extracted | Export-Csv -LiteralPath $BatchCsv -Append -NoTypeInformation -Encoding UTF8
      Write-Log "Extracted $extractedCount total emails -> $BatchCsv"
    } else {
      Write-Log "No public emails extracted from raw-websites.csv."
    }
    "ShopName,Website,City,Province,Trade" | Set-Content -LiteralPath $RawSitesCsv -Encoding UTF8
  }

  Write-Log "Run summary: DNS failures=$dnsFailures | Timeouts/HTTP errors=$httpOrTimeoutErrors | No-email sites=$noEmailSites | Extracted emails=$extractedCount"
} else {
  Write-Log "Website crawl is off; using leads already collected."
}

$exitCode = 0
try {
  & (Join-Path $RepoRoot "scripts\format-validate-leads.ps1") `
    -InputCsvPath $BatchCsv `
    -OutputCsvPath $LeadsCsv `
    -OverflowCsvPath $OverflowCsv `
    -RejectedPath $RejectedCsv `
    -TrackerPath $TrackerCsv `
    -SuppressionPath $SuppressionFile `
    -MaxBatchSize $MaxBatchSize | Out-Null
} catch {
  Write-Log "Could not build the queue, so nothing was sent: $($_.Exception.Message)"
  $exitCode = 1
}

if ($exitCode -eq 0 -and (Test-Path -LiteralPath $LeadsCsv)) {
  $queued = @(Import-Csv -LiteralPath $LeadsCsv)
  if ($queued.Count -gt 0) {
    if ($SkipSend) {
      Write-Log "SkipSend enabled; leaving $($queued.Count) validated leads in $LeadsCsv"
    } elseif ($DryRun) {
      Write-Log "DryRun enabled; previewing $($queued.Count) validated leads via send-outreach.cjs --dry-run"
      node (Join-Path $RepoRoot "scripts\send-outreach.cjs") --dry-run --leads $LeadsCsv 2>&1 | ForEach-Object { Write-Log $_ }
      $exitCode = $LASTEXITCODE
    } else {
      Write-Log "Sending $($queued.Count) validated leads via send-outreach.cjs"
      node (Join-Path $RepoRoot "scripts\send-outreach.cjs") --leads $LeadsCsv 2>&1 | ForEach-Object { Write-Log $_ }
      $exitCode = $LASTEXITCODE
    }
  } else {
    Write-Log "No new valid leads to send."
  }
}

# send-outreach.cjs takes sent leads out of the queue itself, so nothing is cleared here
foreach ($file in $previewFiles) {
  if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
}
Write-Log "=== Autopilot run finished (exit $exitCode) ==="
exit $exitCode

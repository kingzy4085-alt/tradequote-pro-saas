param(
  [string]$RawSitesCsv = "C:\Users\kylei\tradequote-pro-reconcile\sales\raw-websites.csv",
  [string]$BatchCsv    = "C:\Users\kylei\tradequote-pro-reconcile\sales\western-canada-batch-2.csv",
  [string]$LeadsCsv    = "C:\Users\kylei\tradequote-pro-reconcile\leads.csv",
  [string]$LogFile     = "C:\Users\kylei\tradequote-pro-reconcile\sales\autopilot.log",
  [int]$MaxBatchSize   = 25,
  [switch]$DryRun,
  [switch]$SkipSend
)

Set-Location -LiteralPath "C:\Users\kylei\tradequote-pro-reconcile"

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
    [PSCustomObject]@{ ShopName = "Peak Plumbing & Heating"; Website = "https://www.peakplumbingheating.ca/"; City = "Saskatoon"; Province = "SK"; Trade = "Plumbing" },
    [PSCustomObject]@{ ShopName = "Chinook Electrical"; Website = "https://www.chinookelectrical.ca/"; City = "Calgary"; Province = "AB"; Trade = "Electrical" },
    [PSCustomObject]@{ ShopName = "North Star HVAC Ltd."; Website = "https://www.northstarhvac.ca/"; City = "Edmonton"; Province = "AB"; Trade = "HVAC" },
    [PSCustomObject]@{ ShopName = "River City Electric"; Website = "https://www.rivercityelectric.ca/"; City = "Edmonton"; Province = "AB"; Trade = "Electrical" }
  )
}

function Get-WesternCanadaDirectorySites {
  $targets = @(
    @{ Query = "electrical contractors"; City = "Moose Jaw"; Province = "SK"; Trade = "Electrical" },
    @{ Query = "electrical contractors"; City = "Regina"; Province = "SK"; Trade = "Electrical" },
    @{ Query = "electrical contractors"; City = "Saskatoon"; Province = "SK"; Trade = "Electrical" },
    @{ Query = "electrical contractors"; City = "Calgary"; Province = "AB"; Trade = "Electrical" },
    @{ Query = "electrical contractors"; City = "Edmonton"; Province = "AB"; Trade = "Electrical" },
    @{ Query = "HVAC contractors"; City = "Regina"; Province = "SK"; Trade = "HVAC" },
    @{ Query = "plumbing contractors"; City = "Saskatoon"; Province = "SK"; Trade = "Plumbing" }
  )

  $headers = @{
    "User-Agent"      = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    "Accept-Language" = "en-CA,en;q=0.9"
  }

  $discovered = [System.Collections.Generic.List[PSCustomObject]]::new()
  $seenUrls = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

  foreach ($t in $targets) {
    $qEncoded = [Uri]::EscapeDataString($t.Query)
    $locEncoded = [Uri]::EscapeDataString("$($t.City), $($t.Province)")
    $searchUrl = "https://www.yellowpages.ca/search/si/1/$qEncoded/$locEncoded"

    try {
      $resp = Invoke-WebRequest -Uri $searchUrl -TimeoutSec 10 -MaximumRedirection 5 -Headers $headers -ErrorAction Stop
      if ([int]$resp.StatusCode -eq 200 -and ([string]$resp.Content).Length -gt 500) {
        foreach ($m in [regex]::Matches([string]$resp.Content, 'href="(https?://[^"]+)"')) {
          $candidate = [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value.Trim())
          if ($candidate -notmatch '(^https?://(www\.)?(yellowpages\.ca|pagesjaunes\.ca|yp\.ca|solutions\.yp\.ca|businessresources\.yp\.ca|google\.|facebook\.|instagram\.|youtube\.|twitter\.|x\.com|linkedin\.|tiktok\.|canada411\.|bbb\.org|homestars\.com|trustedpros\.com|yelp\.ca))' -and $seenUrls.Add($candidate)) {
            $hostName = ([Uri]$candidate).Host -replace '^www\.', ''
            $shopGuess = ($hostName -split '\.')[0]
            $discovered.Add([PSCustomObject]@{
              ShopName = $shopGuess
              Website  = $candidate
              City     = $t.City
              Province = $t.Province
              Trade    = $t.Trade
            })
          }
        }
      }
    } catch { }
    Start-Sleep -Milliseconds 400
  }

  if ($discovered.Count -eq 0) {
    Write-Log "Directory returned HTTP 202/empty; using Western Canada contractor seed sites."
    return @(Get-FallbackWesternCanadaSites)
  }

  return $discovered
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

if (-not (Test-Path -LiteralPath $RawSitesCsv)) {
  "ShopName,Website,City,Province,Trade" | Set-Content -LiteralPath $RawSitesCsv -Encoding UTF8
}

$rawRows = @(Import-Csv -LiteralPath $RawSitesCsv)
if ($rawRows.Count -eq 0) {
  Write-Log "No manual rows in raw-websites.csv; running Western Canada directory discovery..."
  $autoSites = @(Get-WesternCanadaDirectorySites)
  if ($autoSites.Count -gt 0) {
    $autoSites | Export-Csv -LiteralPath $RawSitesCsv -Encoding UTF8
    $rawRows = @(Import-Csv -LiteralPath $RawSitesCsv)
    Write-Log "Discovered $($rawRows.Count) candidate contractor websites."
  } else {
    Write-Log "Directory discovery returned 0 sites."
  }
}

$dnsFailures = 0
$httpOrTimeoutErrors = 0
$noEmailSites = 0
$extractedCount = 0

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
      "Extracted"  { }
    }

    foreach ($em in $diag.Emails) {
      $extracted.Add([PSCustomObject]@{
        ShopName = $row.ShopName
        Email    = $em
        City     = $row.City
        Province = $row.Province
        Trade    = $row.Trade
      })
    }
  }

  $extractedCount = $extracted.Count

  if ($extractedCount -gt 0) {
    $extracted | Export-Csv -LiteralPath $BatchCsv -Append -Encoding UTF8
    Write-Log "Extracted $extractedCount total emails from $RawSitesCsv -> $BatchCsv"
  } else {
    Write-Log "No public emails extracted from raw-websites.csv."
  }

  "ShopName,Website,City,Province,Trade" | Set-Content -LiteralPath $RawSitesCsv -Encoding UTF8
}

Write-Log "Run summary: DNS failures=$dnsFailures | Timeouts/HTTP errors=$httpOrTimeoutErrors | No-email sites=$noEmailSites | Extracted emails=$extractedCount"

if (Test-Path -LiteralPath $BatchCsv) {
  .\scripts\format-validate-leads.ps1 `
    -InputCsvPath $BatchCsv `
    -OutputCsvPath $LeadsCsv `
    -TrackerPath "$env:USERPROFILE\Desktop\outreach_tracker.csv" `
    -MaxBatchSize $MaxBatchSize | Out-Null
}

if (Test-Path -LiteralPath $LeadsCsv) {
  $queued = @(Import-Csv -LiteralPath $LeadsCsv)
  if ($queued.Count -gt 0) {
    if ($SkipSend) {
      Write-Log "SkipSend enabled; leaving $($queued.Count) validated leads in $LeadsCsv"
    } elseif ($DryRun) {
      Write-Log "DryRun enabled; previewing $($queued.Count) validated leads via send-outreach.cjs --dry-run"
      node .\scripts\send-outreach.cjs --dry-run 2>&1 | ForEach-Object { Write-Log $_ }
    } else {
      Write-Log "Sending $($queued.Count) validated leads via send-outreach.cjs"
      node .\scripts\send-outreach.cjs 2>&1 | ForEach-Object { Write-Log $_ }
    }
  } else {
    Write-Log "No new valid leads to send."
  }
}

if (-not $DryRun -and -not $SkipSend) {
  "ShopName,Email" | Set-Content -LiteralPath $LeadsCsv -Encoding UTF8
}
Write-Log "=== Autopilot run finished ==="




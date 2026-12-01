param(
  [Parameter(Mandatory = $true)]
  [string]$InputCsvPath,

  [string]$OutputCsvPath = "C:\Users\kylei\tradequote-pro-reconcile\leads.csv",
  [string]$TrackerPath   = "$env:USERPROFILE\Desktop\outreach_tracker.csv",
  [string]$RejectedPath  = "C:\Users\kylei\tradequote-pro-reconcile\sales\rejected-leads.csv",
  [int]$MaxBatchSize     = 60,
  [switch]$AppendToOutput
)

$excludedEmails = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
[void]$excludedEmails.Add("kingzy4085@gmail.com")

if (Test-Path -LiteralPath $TrackerPath) {
  Import-Csv -LiteralPath $TrackerPath | ForEach-Object {
    if (-not [string]::IsNullOrWhiteSpace($_.Email)) {
      [void]$excludedEmails.Add($_.Email.Trim().ToLowerInvariant())
    }
  }
}

$blockedDomains = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($d in @("example.com", "example.ca", "test.com", "sentry.io", "wixpress.com", "squarespace.com", "email.com")) {
  [void]$blockedDomains.Add($d)
}

$validRows    = [System.Collections.Generic.List[PSCustomObject]]::new()
$rejectedRows = [System.Collections.Generic.List[PSCustomObject]]::new()
$seenEmails   = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

if ($AppendToOutput -and (Test-Path -LiteralPath $OutputCsvPath)) {
  Import-Csv -LiteralPath $OutputCsvPath | ForEach-Object {
    if (-not [string]::IsNullOrWhiteSpace($_.Email)) {
      $em = $_.Email.Trim().ToLowerInvariant()
      if ($seenEmails.Add($em)) {
        $validRows.Add([PSCustomObject]@{
          ShopName = (([string]$_.ShopName -replace ',', ' ') -replace '\s+', ' ').Trim()
          Email    = $em
        })
      }
    }
  }
}

$rawRows = Import-Csv -LiteralPath $InputCsvPath
$batchCapReached = $false

foreach ($row in $rawRows) {
  $rawName = if ($row.PSObject.Properties["ShopName"]) { [string]$row.ShopName }
             elseif ($row.PSObject.Properties["company"])  { [string]$row.company }
             elseif ($row.PSObject.Properties["Company"])  { [string]$row.Company }
             elseif ($row.PSObject.Properties["Name"])     { [string]$row.Name }
             else { "" }

  $rawEmail = if ($row.PSObject.Properties["Email"]) { [string]$row.Email }
              elseif ($row.PSObject.Properties["email"]) { [string]$row.email }
              else { "" }

  $rawStatus = if ($row.PSObject.Properties["status"]) { ([string]$row.status).Trim().ToLowerInvariant() }
               elseif ($row.PSObject.Properties["Status"]) { ([string]$row.Status).Trim().ToLowerInvariant() }
               else { "" }

  if ($rawStatus -in @("unsubscribed", "do_not_contact", "dnc", "bounced")) {
    $rejectedRows.Add([PSCustomObject]@{ Reason = "ExcludedStatus:$rawStatus"; ShopName = $rawName; Email = $rawEmail })
    continue
  }

  $cleanEmail = $rawEmail.Trim().ToLowerInvariant()
  if ([string]::IsNullOrWhiteSpace($cleanEmail) -or $cleanEmail -notmatch '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$') {
    $rejectedRows.Add([PSCustomObject]@{ Reason = "InvalidEmailFormat"; ShopName = $rawName; Email = $rawEmail })
    continue
  }

  $domain = $cleanEmail.Split('@')[1]
  if ($blockedDomains.Contains($domain)) {
    $rejectedRows.Add([PSCustomObject]@{ Reason = "BlockedDomain:$domain"; ShopName = $rawName; Email = $cleanEmail })
    continue
  }

  if ($excludedEmails.Contains($cleanEmail)) {
    $rejectedRows.Add([PSCustomObject]@{ Reason = "AlreadyInTrackerOrSelf"; ShopName = $rawName; Email = $cleanEmail })
    continue
  }

  if (-not $seenEmails.Add($cleanEmail)) {
    $rejectedRows.Add([PSCustomObject]@{ Reason = "DuplicateInBatchOrQueue"; ShopName = $rawName; Email = $cleanEmail })
    continue
  }

  if ($MaxBatchSize -gt 0 -and $validRows.Count -ge $MaxBatchSize) {
    $batchCapReached = $true
    $rejectedRows.Add([PSCustomObject]@{ Reason = "OverBatchCap:$MaxBatchSize"; ShopName = $rawName; Email = $cleanEmail })
    continue
  }

  $cleanName = (($rawName -replace ',', ' ') -replace '\s+', ' ').Trim()
  if ([string]::IsNullOrWhiteSpace($cleanName)) {
    $cleanName = $domain.Split('.')[0]
  }

  $validRows.Add([PSCustomObject]@{
    ShopName = $cleanName
    Email    = $cleanEmail
  })
}

$validRows | Export-Csv -LiteralPath $OutputCsvPath

$rejectedDir = Split-Path -Parent $RejectedPath
if ($rejectedDir -and -not (Test-Path -LiteralPath $rejectedDir)) {
  New-Item -ItemType Directory -Path $rejectedDir -Force | Out-Null
}
$rejectedRows | Export-Csv -LiteralPath $RejectedPath

Write-Host "Valid leads in output : $($validRows.Count) -> $OutputCsvPath" -ForegroundColor Green
Write-Host "Rejected / skipped rows: $($rejectedRows.Count) -> $RejectedPath" -ForegroundColor Yellow
if ($batchCapReached) {
  Write-Host "Batch cap ($MaxBatchSize) reached; remaining valid rows were logged to rejected-leads.csv for the next batch." -ForegroundColor Cyan
}

if ($rejectedRows.Count -gt 0) {
  $rejectedRows | Group-Object -Property Reason | Select-Object Name, Count | Format-Table -AutoSize
}


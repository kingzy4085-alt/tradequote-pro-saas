# Builds the send queue from three places, in order: leads already queued, earlier overflow, then new input.
# Whatever doesn't fit in the batch goes back to overflow, so no valid lead is dropped.
param(
  [Parameter(Mandatory = $true)]
  [string]$InputCsvPath,

  [string]$OutputCsvPath   = (Join-Path (Get-Location).Path "leads.csv"),
  # The tracker stays on this PC, outside OneDrive (outreach/import-leads.cjs uses the same path)
  [string]$TrackerPath     = $(if ($env:OUTREACH_TRACKER_PATH) { $env:OUTREACH_TRACKER_PATH } else { 'C:\ScopeIron-Local\outreach_tracker.csv' }),
  [string]$RejectedPath    = (Join-Path (Get-Location).Path "sales\rejected-leads.csv"),
  [string]$OverflowCsvPath = (Join-Path (Get-Location).Path "sales\overflow-leads.csv"),
  [string]$SuppressionPath = (Join-Path (Get-Location).Path "data\suppressed_recipients.txt"),
  [int]$MaxBatchSize       = 25,
  # Paths inside OneDrive are refused unless this is set (or OUTREACH_ALLOW_ONEDRIVE=1)
  [switch]$AllowOneDrive
)

# ScopeIron working files hold prospect addresses, so they stay off OneDrive unless forced
function Test-InsideOneDrive([string]$Path) {
  # Not resolved through a drive, so a path on a drive this PC lacks is still judged by its name
  $full = $(if ([System.IO.Path]::IsPathRooted($Path)) { $Path } else { Join-Path (Get-Location).Path $Path }).Replace('/', '\').TrimEnd('\')
  foreach ($root in @($env:OneDrive, $env:OneDriveConsumer, $env:OneDriveCommercial)) {
    if (-not $root) { continue }
    $root = $root.Replace('/', '\').TrimEnd('\')
    if ($full -eq $root -or $full.StartsWith($root + '\', [System.StringComparison]::OrdinalIgnoreCase)) { return $true }
  }
  return [bool]($full -split '\\' | Where-Object { $_ -match '^onedrive( - .+)?$' })
}
if (-not $AllowOneDrive -and $env:OUTREACH_ALLOW_ONEDRIVE -ne '1') {
  foreach ($p in @(@('TrackerPath', $TrackerPath), @('OutputCsvPath', $OutputCsvPath), @('RejectedPath', $RejectedPath), @('OverflowCsvPath', $OverflowCsvPath))) {
    if (Test-InsideOneDrive $p[1]) { throw "$($p[0]) is inside OneDrive ($($p[1])), so it was refused: ScopeIron working files stay in C:\ScopeIron-Local. Use a local path, or add -AllowOneDrive." }
  }
}

$excludedEmails = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
[void]$excludedEmails.Add("kingzy4085@gmail.com")

if (Test-Path -LiteralPath $TrackerPath) {
  Import-Csv -LiteralPath $TrackerPath | ForEach-Object {
    if (-not [string]::IsNullOrWhiteSpace($_.Email)) {
      [void]$excludedEmails.Add($_.Email.Trim().ToLowerInvariant())
    }
  }
}

if (Test-Path -LiteralPath $SuppressionPath) {
  Get-Content -LiteralPath $SuppressionPath | ForEach-Object {
    $line = $_.Trim().ToLowerInvariant()
    if ($line -and -not $line.StartsWith("#")) { [void]$excludedEmails.Add($line) }
  }
}

$blockedDomains = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($d in @("example.com", "example.ca", "test.com", "sentry.io", "wixpress.com", "squarespace.com", "email.com")) {
  [void]$blockedDomains.Add($d)
}

$validRows    = [System.Collections.Generic.List[PSCustomObject]]::new()
$rejectedRows = [System.Collections.Generic.List[PSCustomObject]]::new()
$overflowRows = [System.Collections.Generic.List[PSCustomObject]]::new()
$seenEmails   = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

$rawRows = @(foreach ($source in @($OutputCsvPath, $OverflowCsvPath, $InputCsvPath)) {
  if ((Test-Path -LiteralPath $source) -and (Get-Item -LiteralPath $source).Length -gt 0) {
    Import-Csv -LiteralPath $source -ErrorAction Stop
  }
})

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

  $cleanName = (($rawName -replace ',', ' ') -replace '\s+', ' ').Trim()
  if ([string]::IsNullOrWhiteSpace($cleanName)) {
    $cleanName = $domain.Split('.')[0]
  }

  $getCol = { param($name) if ($row.PSObject.Properties[$name]) { ([string]$row.$name).Trim() } else { "" } }
  $contact = & $getCol "ContactName"
  $lead = [PSCustomObject]@{
    ShopName        = $cleanName
    Email           = $cleanEmail
    ContactName     = $contact
    casl_basis      = & $getCol "casl_basis"
    source          = & $getCol "source"
    found_on        = & $getCol "found_on"
    relevance       = & $getCol "relevance"
    refusal_checked = & $getCol "refusal_checked"
  }
  if ($MaxBatchSize -gt 0 -and $validRows.Count -ge $MaxBatchSize) {
    $overflowRows.Add($lead)
  } else {
    $validRows.Add($lead)
  }
}

# Export-Csv leaves a 0-byte file when there are no rows, so write the header instead
foreach ($target in @(
  @{ Path = $OverflowCsvPath; Rows = $overflowRows; Header = '"ShopName","Email","ContactName",casl_basis,source,found_on,relevance,refusal_checked' },
  @{ Path = $OutputCsvPath; Rows = $validRows; Header = '"ShopName","Email","ContactName",casl_basis,source,found_on,relevance,refusal_checked' },
  @{ Path = $RejectedPath; Rows = $rejectedRows; Header = '"Reason","ShopName","Email"' }
)) {
  $dir = Split-Path -Parent $target.Path
  if ($dir -and -not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  $csv = if ($target.Rows.Count -gt 0) { $target.Rows | ConvertTo-Csv -NoTypeInformation } else { $target.Header }
  $tmp = "$($target.Path).tmp"
  Set-Content -LiteralPath $tmp -Value $csv -Encoding UTF8 -ErrorAction Stop
  Move-Item -LiteralPath $tmp -Destination $target.Path -Force -ErrorAction Stop
}

Write-Host "Valid leads in output : $($validRows.Count) -> $OutputCsvPath" -ForegroundColor Green
Write-Host "Overflow queued rows  : $($overflowRows.Count) -> $OverflowCsvPath" -ForegroundColor Cyan
Write-Host "Rejected / skipped rows: $($rejectedRows.Count) -> $RejectedPath" -ForegroundColor Yellow

if ($rejectedRows.Count -gt 0) {
  $rejectedRows | Group-Object -Property Reason | Select-Object Name, Count | Format-Table -AutoSize
}

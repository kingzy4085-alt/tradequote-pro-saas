param(
  [string]$RepoRoot     = (Split-Path -Parent $PSScriptRoot),
  [string]$RawSitesCsv  = "",
  [string]$BatchCsv     = "",
  [string]$LeadsCsv     = "",
  [string]$OverflowCsv  = "",
  [string]$RejectedCsv  = "",
  [string]$LogFile      = "",
  [int]$MaxBatchSize    = 25,
  # Previews on temporary copies. Only the log is written. This is what happens unless -Send or -SkipSend is given.
  [switch]$DryRun,
  # Retired: send-outreach.cjs no longer sends, so -Send fails safe. Real sending is the site engine via n8n.
  [switch]$Send,
  [switch]$SkipSend
)

if (-not $Send -and -not $SkipSend) { $DryRun = $true }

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

Write-Log "=== Autopilot run started ==="

Write-Log "Website crawl is off; using leads already collected."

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
      node (Join-Path $RepoRoot "scripts\send-outreach.cjs") --send --leads $LeadsCsv 2>&1 | ForEach-Object { Write-Log $_ }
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

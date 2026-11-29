param(
  [string]$BaseUrl = "http://localhost:3000",
  [string]$Module = "tasks",
  [string]$Status = "To Do",
  [string]$CookieHeader = "",
  [string]$BearerToken = "",
  [string]$WebhookSecret = $env:STRIPE_WEBHOOK_SECRET
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Invoke-ApiJson {
  param(
    [Parameter(Mandatory)] [string]$Method,
    [Parameter(Mandatory)] [string]$Path,
    [object]$Body = $null,
    [hashtable]$ExtraHeaders = @{}
  )

  $headers = @{ "Accept" = "application/json" }
  if ($BearerToken) { $headers["Authorization"] = "Bearer $BearerToken" }
  if ($CookieHeader) { $headers["Cookie"] = $CookieHeader }
  foreach ($k in $ExtraHeaders.Keys) { $headers[$k] = $ExtraHeaders[$k] }

  $params = @{
    Uri         = "$($BaseUrl.TrimEnd('/'))$Path"
    Method      = $Method
    Headers     = $headers
    SkipHttpErrorCheck = $true
  }

  if ($null -ne $Body) {
    $headers["Content-Type"] = "application/json"
    $params["Body"] = ($Body | ConvertTo-Json -Depth 10 -Compress)
  }

  $resp = Invoke-WebRequest @params
  $raw = $resp.Content
  $parsed = $null
  if ($raw) {
    try { $parsed = $raw | ConvertFrom-Json -ErrorAction Stop } catch { $parsed = $raw }
  }

  [pscustomobject]@{
    StatusCode = [int]$resp.StatusCode
    Json       = $parsed
    Raw        = $raw
  }
}

Write-Host "=== 1. Module CRUD Test (/$Module) ===" -ForegroundColor Cyan
$createBody = @{
  title  = "Smoke Test Record $(Get-Date -Format 'HHmmss')"
  status = $Status
  notes  = "Automated PowerShell 7 CRUD verification"
}

$created = Invoke-ApiJson -Method "POST" -Path "/api/modules/$Module" -Body $createBody
if ($created.StatusCode -notin 200, 201) {
  throw "POST /api/modules/$Module failed with HTTP $($created.StatusCode): $($created.Raw)"
}

$recordId = $created.Json.data.id
if (-not $recordId) {
  throw "POST /api/modules/$Module did not return data.id: $($created.Raw)"
}
Write-Host "Created ID: $recordId (HTTP $($created.StatusCode))" -ForegroundColor Green

$fetched = Invoke-ApiJson -Method "GET" -Path "/api/modules/$Module/$recordId"
if ($fetched.StatusCode -ne 200) {
  throw "GET /api/modules/$Module/$recordId failed with HTTP $($fetched.StatusCode): $($fetched.Raw)"
}
Write-Host "Fetched ID: $recordId (HTTP 200)" -ForegroundColor Green

$updated = Invoke-ApiJson -Method "PUT" -Path "/api/modules/$Module/$recordId" -Body @{
  title = "$($createBody.title) - Updated"
  notes = "Updated via PowerShell 7 script"
}
if ($updated.StatusCode -ne 200) {
  throw "PUT /api/modules/$Module/$recordId failed with HTTP $($updated.StatusCode): $($updated.Raw)"
}
Write-Host "Updated ID: $recordId (HTTP 200)" -ForegroundColor Green

$deleted = Invoke-ApiJson -Method "DELETE" -Path "/api/modules/$Module/$recordId"
if ($deleted.StatusCode -notin 200, 204) {
  throw "DELETE /api/modules/$Module/$recordId failed with HTTP $($deleted.StatusCode): $($deleted.Raw)"
}
Write-Host "Deleted ID: $recordId (HTTP $($deleted.StatusCode))" -ForegroundColor Green

$afterDelete = Invoke-ApiJson -Method "GET" -Path "/api/modules/$Module/$recordId"
if ($afterDelete.StatusCode -ne 404) {
  throw "Expected HTTP 404 after delete for $recordId, got HTTP $($afterDelete.StatusCode)"
}
Write-Host "Confirmed 404 after delete" -ForegroundColor Green

Write-Host "=== 2. Stripe Webhook Idempotency Test ===" -ForegroundColor Cyan
if (-not $WebhookSecret) {
  Write-Warning "STRIPE_WEBHOOK_SECRET not set; skipping signed webhook replay check."
} else {
  $eventId = "evt_smoke_$([guid]::NewGuid().ToString('N'))"
  $payloadObj = @{
    id          = $eventId
    object      = "event"
    api_version = "2023-10-16"
    created     = [int][DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    type        = "checkout.session.completed"
    livemode    = $false
    data        = @{
      object = @{
        id   = "cs_test_smoke_check"
        mode = "payment"
      }
    }
  }
  $payload = $payloadObj | ConvertTo-Json -Depth 10 -Compress
  $ts = [int64][DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $signedPayload = "$ts.$payload"

  $hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($WebhookSecret))
  try {
    $sigBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($signedPayload))
    $sigHex = ([BitConverter]::ToString($sigBytes) -replace "-", "").ToLowerInvariant()
  } finally {
    $hmac.Dispose()
  }

  $stripeSig = "t=$ts,v1=$sigHex"
  $first = Invoke-ApiJson -Method "POST" -Path "/api/stripe/webhook" -Body $null -ExtraHeaders @{
    "Stripe-Signature" = $stripeSig
  }
  # Send raw body bytes/string directly so signature matches exact byte payload
  $firstHeaders = @{ "Stripe-Signature" = $stripeSig; "Content-Type" = "application/json" }
  if ($BearerToken) { $firstHeaders["Authorization"] = "Bearer $BearerToken" }
  if ($CookieHeader) { $firstHeaders["Cookie"] = $CookieHeader }

  $r1 = Invoke-WebRequest -Uri "$($BaseUrl.TrimEnd('/'))/api/stripe/webhook" -Method POST -Headers $firstHeaders -Body $payload -SkipHttpErrorCheck
  $r2 = Invoke-WebRequest -Uri "$($BaseUrl.TrimEnd('/'))/api/stripe/webhook" -Method POST -Headers $firstHeaders -Body $payload -SkipHttpErrorCheck

  $j1 = $r1.Content | ConvertFrom-Json
  $j2 = $r2.Content | ConvertFrom-Json

  if ([int]$r1.StatusCode -ne 200 -or [int]$r2.StatusCode -ne 200) {
    throw "Webhook replay failed: first HTTP $([int]$r1.StatusCode), second HTTP $([int]$r2.StatusCode). Bodies: $($r1.Content) | $($r2.Content)"
  }
  if (-not $j2.duplicate) {
    throw "Expected second delivery of $eventId to report duplicate=true, got: $($r2.Content)"
  }
  Write-Host "Webhook idempotency verified for $eventId (first: $($r1.Content) | replay: $($r2.Content))" -ForegroundColor Green
}

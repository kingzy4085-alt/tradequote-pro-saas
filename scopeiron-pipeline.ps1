param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("MakeClips", "AddPost", "ListPosts", "MarkPosted", "SendLeadEvent")]
    [string]$Action,

    # For MakeClips
    [string]$InputVideo = ".\raw\demo-walkthrough.mp4",
    [string]$OutputDir = ".\clips",
    [int]$ClipSeconds = 15,
    [int[]]$StartTimesSec = @(5, 25, 45),

    # For AddPost / MarkPosted
    [string]$Id,
    [string]$ClipFile,
    [string]$TargetUrl = "https://scopeiron.ca/demo",
    [string]$Caption,
    [string]$ScheduledFor,

    # For SendLeadEvent -> n8n webhook (which triggers Resend / logging)
    [string]$N8nWebhookUrl = $env:SCOPEIRON_N8N_WEBHOOK_URL,
    [string]$LeadEmail,
    [string]$LeadName,
    [string]$EventType = "demo_interest",
    [string]$Notes
)

$ErrorActionPreference = "Stop"
$QueueFile = ".\queue.json"

function Ensure-QueueFile {
    if (-not (Test-Path $QueueFile)) {
        "[]" | Set-Content -Path $QueueFile -Encoding UTF8
    }
}

function Read-Queue {
    Ensure-QueueFile
    $raw = Get-Content -Path $QueueFile -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($raw)) { return @() }
    return @($raw | ConvertFrom-Json)
}

function Write-Queue($Items) {
    @($Items) | ConvertTo-Json -Depth 5 | Set-Content -Path $QueueFile -Encoding UTF8
}

switch ($Action) {
    "MakeClips" {
        if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
            throw "ffmpeg was not found in PATH. Install ffmpeg first so clips can be trimmed and muted."
        }
        if (-not (Test-Path $InputVideo)) {
            throw "Input video not found: $InputVideo"
        }

        New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
        $index = 1

        foreach ($start in $StartTimesSec) {
            $outName = "scopeiron-clip-{0:D2}.mp4" -f $index
            $outPath = Join-Path $OutputDir $outName

            & ffmpeg -y -ss $start -i $InputVideo -t $ClipSeconds -an -c:v libx264 -crf 23 -preset fast $outPath
            Write-Host "Created silent clip: $outPath" -ForegroundColor Green
            $index++
        }
    }

    "AddPost" {
        if ([string]::IsNullOrWhiteSpace($Caption)) {
            throw "Provide -Caption for the post queue entry."
        }

        $items = Read-Queue
        $newId = if ($Id) { $Id } else { "post-" + (Get-Date -Format "yyyyMMdd-HHmmss") }

        $entry = [PSCustomObject]@{
            id            = $newId
            clip_file     = $ClipFile
            target_url    = $TargetUrl
            caption       = $Caption
            scheduled_for = if ($ScheduledFor) { $ScheduledFor } else { (Get-Date).ToString("yyyy-MM-dd") }
            status        = "queued"
            created_at    = (Get-Date).ToString("o")
            posted_at     = $null
        }

        $items += $entry
        Write-Queue $items
        Write-Host "Queued post [$newId] -> $TargetUrl" -ForegroundColor Cyan
    }

    "ListPosts" {
        $items = Read-Queue
        if ($items.Count -eq 0) {
            Write-Host "Queue is empty."
        } else {
            $items | Select-Object id, status, scheduled_for, target_url, clip_file, caption | Format-Table -AutoSize
        }
    }

    "MarkPosted" {
        if ([string]::IsNullOrWhiteSpace($Id)) {
            throw "Provide -Id to mark a queued post as posted."
        }

        $items = Read-Queue
        $found = $false

        foreach ($item in $items) {
            if ($item.id -eq $Id) {
                $item.status = "posted"
                $item.posted_at = (Get-Date).ToString("o")
                $found = $true
            }
        }

        if (-not $found) {
            throw "No post found with id: $Id"
        }

        Write-Queue $items
        Write-Host "Marked [$Id] as posted." -ForegroundColor Green
    }

    "SendLeadEvent" {
        if ([string]::IsNullOrWhiteSpace($N8nWebhookUrl)) {
            throw "Set -N8nWebhookUrl or the SCOPEIRON_N8N_WEBHOOK_URL environment variable."
        }
        if ([string]::IsNullOrWhiteSpace($LeadEmail)) {
            throw "Provide -LeadEmail for the lead/event payload."
        }

        $payload = @{
            source     = "scopeiron-cli"
            event_type = $EventType
            lead_name  = $LeadName
            lead_email = $LeadEmail
            target_url = $TargetUrl
            notes      = $Notes
            timestamp  = (Get-Date).ToString("o")
        } | ConvertTo-Json -Depth 4

        $response = Invoke-RestMethod -Uri $N8nWebhookUrl -Method Post -ContentType "application/json" -Body $payload
        Write-Host "Sent event [$EventType] for $LeadEmail to n8n." -ForegroundColor Green
        if ($response) { $response | ConvertTo-Json -Depth 4 }
    }
}

param(
    [string]$N8nBaseUrl = "http://localhost:5678",
    [Parameter(Mandatory = $true)]
    [string]$N8nApiKey,
    [string]$ResendApiKey = $env:RESEND_API_KEY,
    [string]$FromEmail = "hello@scopeiron.ca",
    [switch]$Activate
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$headers = @{
    "X-N8N-API-KEY" = $N8nApiKey
    "Accept"        = "application/json"
    "Content-Type"  = "application/json"
}

# Build the Resend JSON body as an n8n expression string (=...) so {{ $json.body... }} evaluates at runtime
# while keeping HTML double quotes properly escaped inside the JSON string.
$resendPayloadObj = @{
    from    = $FromEmail
    to      = @("{{ $json.body.lead_email }}")
    subject = "ScopeIron — quick follow-up on {{ $json.body.event_type || 'your request' }}"
    html    = '<p>Hey {{ $json.body.lead_name || ''there'' }},</p><p>Thanks for checking out ScopeIron. Here is the link you were looking at: <a href=\"{{ $json.body.target_url || ''https://scopeiron.ca/demo'' }}\">{{ $json.body.target_url || ''https://scopeiron.ca/demo'' }}</a></p><p>If you want to compare timecards, WCB/safety/LOTO logs, and job costing side by side, you can also check <a href=\"https://scopeiron.ca/compare/contractor-timecard-and-wcb-tracking\">scopeiron.ca/compare/contractor-timecard-and-wcb-tracking</a>.</p><p>— Kyle, Ingzys Automation / ScopeIron</p>'
}

$jsonBodyExpr = "=" + ($resendPayloadObj | ConvertTo-Json -Depth 6 -Compress)

$workflowBody = @{
    name = "ScopeIron Lead & Follow-Up"
    nodes = @(
        @{
            id = "webhook-scopeiron-lead"
            name = "Webhook"
            type = "n8n-nodes-base.webhook"
            typeVersion = 2
            position = @(260, 300)
            parameters = @{
                httpMethod = "POST"
                path = "scopeiron-lead"
                responseMode = "onReceived"
                options = @{}
            }
        },
        @{
            id = "resend-followup-email"
            name = "Send Resend Follow-Up"
            type = "n8n-nodes-base.httpRequest"
            typeVersion = 4.2
            position = @(540, 300)
            parameters = @{
                method = "POST"
                url = "https://api.resend.com/emails"
                sendHeaders = $true
                headerParameters = @{
                    parameters = @(
                        @{
                            name = "Authorization"
                            value = ("Bearer " + $ResendApiKey)
                        },
                        @{
                            name = "Content-Type"
                            value = "application/json"
                        }
                    )
                }
                sendBody = $true
                specifyBody = "json"
                jsonBody = $jsonBodyExpr
                options = @{}
            }
        }
    )
    connections = @{
        "Webhook" = @{
            main = @(
                @(
                    @{
                        node = "Send Resend Follow-Up"
                        type = "main"
                        index = 0
                    }
                )
            )
        }
    }
    settings = @{
        executionOrder = "v1"
    }
} | ConvertTo-Json -Depth 10

$created = Invoke-RestMethod -Uri "$N8nBaseUrl/api/v1/workflows" -Method Post -Headers $headers -Body $workflowBody
Write-Host "Created n8n workflow [$($created.id)]: $($created.name)" -ForegroundColor Green

if ($Activate) {
    $null = Invoke-RestMethod -Uri "$N8nBaseUrl/api/v1/workflows/$($created.id)/activate" -Method Post -Headers $headers -ContentType "application/json" -Body "{}"
    Write-Host "Activated workflow $($created.id)" -ForegroundColor Green
}
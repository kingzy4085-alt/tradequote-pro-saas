$script:N8nBaseUrl = if ($env:N8N_URL) { $env:N8N_URL } else { "http://localhost:5678" }

function Set-N8nApiKey {
    $script:N8nApiKey = (Read-Host "Paste n8n REST API Key").Trim().Trim('"').Trim("'")
}

function Get-N8nHeaders {
    if (-not $script:N8nApiKey) { Set-N8nApiKey }
    return @{
        "X-N8N-API-KEY" = $script:N8nApiKey
        "Accept"        = "application/json"
        "Content-Type"  = "application/json"
    }
}

function New-N8nWorkflow {
    param([Parameter(Mandatory)]$Definition)
    $json = $Definition | ConvertTo-Json -Depth 20
    Invoke-RestMethod -Uri "$script:N8nBaseUrl/api/v1/workflows" `
        -Headers (Get-N8nHeaders) `
        -Method Post `
        -Body $json
}

function Enable-N8nWorkflow {
    param([Parameter(Mandatory)][string]$Id)
    Invoke-RestMethod -Uri "$script:N8nBaseUrl/api/v1/workflows/$Id/activate" `
        -Headers (Get-N8nHeaders) `
        -Method Post
}

function Get-N8nWorkflows {
    Invoke-RestMethod -Uri "$script:N8nBaseUrl/api/v1/workflows" `
        -Headers (Get-N8nHeaders) `
        -Method Get
}

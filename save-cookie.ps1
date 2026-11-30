$clip = Get-Clipboard -Raw
if ([string]::IsNullOrWhiteSpace($clip)) {
  Write-Error "Clipboard is empty. Re-run the cookieStore command in Console first."
  exit 1
}
$lines = $clip -split "`r?`n" | Where-Object { $_ -match '\S' }
@('# Netscape HTTP Cookie File') + $lines | Set-Content -LiteralPath 'cookie.txt' -Encoding ascii
Get-Content .\cookie.txt | Select-Object -Skip 1 | ForEach-Object {
  $p = $_ -split "`t"
  "$($p[5]) -> len=$($p[6].Length)"
}
curl.exe -sS -L -b cookie.txt -o NUL -w "Auth HTTP status: %{http_code}`n" "https://scopeiron.ca/api/modules/proposals?limit=1"

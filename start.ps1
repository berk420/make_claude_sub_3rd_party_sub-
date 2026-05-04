# Start both the .NET backend and the Vite frontend concurrently.
# Usage: .\start.ps1

$backendJob = Start-Job -Name "backend" -ScriptBlock {
    Set-Location "$using:PSScriptRoot\backend"
    dotnet run --launch-profile http
}

$frontendJob = Start-Job -Name "frontend" -ScriptBlock {
    Set-Location "$using:PSScriptRoot\frontend"
    npm run dev
}

Write-Host "Backend  -> http://localhost:5000  (SignalR hub: /terminalHub)" -ForegroundColor Cyan
Write-Host "Frontend -> http://localhost:5173" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop both..." -ForegroundColor Yellow

try {
    while ($true) {
        Receive-Job $backendJob  -ErrorAction SilentlyContinue
        Receive-Job $frontendJob -ErrorAction SilentlyContinue
        Start-Sleep 1
    }
} finally {
    Stop-Job  $backendJob,  $frontendJob
    Remove-Job $backendJob, $frontendJob
}

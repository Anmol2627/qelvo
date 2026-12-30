$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
New-Item -ItemType Directory -Force .data | Out-Null
if (!(Test-Path ".venv/Scripts/python.exe") -or !(Test-Path "apps/web/dist/index.html")) {
    throw "Install and build Qelvo using README.md first."
}
function Start-QelvoProcess([string]$Name,[string[]]$Arguments) {
    $process = Start-Process -FilePath ".venv/Scripts/python.exe" -ArgumentList $Arguments -WindowStyle Hidden -PassThru -RedirectStandardOutput ".data/$Name.log" -RedirectStandardError ".data/$Name.err.log"
    Write-Output "$Name started with PID $($process.Id)"
}
if (!(Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue)) {
    Start-QelvoProcess "server" @("-m","uvicorn","qelvo.api:app","--port","8000")
}
if (!(Get-CimInstance Win32_Process -Filter "name='python.exe'" | Where-Object { $_.CommandLine -match ' -m qelvo[.]worker' })) {
    Start-QelvoProcess "worker" @("-m","qelvo.worker")
}
Write-Output "Qelvo URL http://localhost:8000"

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontendRoot = Join-Path $projectRoot 'resqai-frontend'
$classifierRoot = Join-Path $projectRoot 'disaster_classification_model'

if (-not (Test-Path -LiteralPath $frontendRoot -PathType Container)) {
    throw "Frontend folder not found: $frontendRoot"
}
if (-not (Test-Path -LiteralPath $classifierRoot -PathType Container)) {
    throw "Classifier folder not found: $classifierRoot"
}

function Test-LocalPortInUse([int]$Port) {
    try {
        $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction Stop)
        if ($listeners.Count -gt 0) { return $true }
    } catch {
        # Fall back to netstat where the NetTCPIP cmdlet is unavailable.
    }
    $netstatPath = Join-Path $env:SystemRoot 'System32\netstat.exe'
    if (Test-Path -LiteralPath $netstatPath -PathType Leaf) {
        $pattern = "^\s*TCP\s+\S+:$Port\s+\S+\s+LISTENING\s+\d+\s*$"
        $listeners = @(& $netstatPath -ano -p tcp 2>$null | Where-Object { $_ -match $pattern })
        if ($listeners.Count -gt 0) { return $true }
    }

    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $pending = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne(350)) { return $false }
        try {
            $client.EndConnect($pending)
            return $client.Connected
        } catch {
            return $false
        }
    } finally {
        $client.Dispose()
    }
}

function Resolve-PythonCandidates {
    $candidates = [System.Collections.Generic.List[string]]::new()
    if ($env:RESQAI_PYTHON) {
        $configured = Get-Command -Name $env:RESQAI_PYTHON -ErrorAction SilentlyContinue
        if ($configured -and $configured.Source) { $candidates.Add($configured.Source) }
        elseif (Test-Path -LiteralPath $env:RESQAI_PYTHON -PathType Leaf) { $candidates.Add((Resolve-Path -LiteralPath $env:RESQAI_PYTHON).Path) }
        else { throw "RESQAI_PYTHON does not resolve to a Python executable: $env:RESQAI_PYTHON" }
    }
    if ($env:VIRTUAL_ENV) {
        $activePython = Join-Path $env:VIRTUAL_ENV 'Scripts\python.exe'
        if (Test-Path -LiteralPath $activePython -PathType Leaf) { $candidates.Add($activePython) }
    }
    foreach ($environmentRoot in @((Join-Path $projectRoot '.venv'), (Join-Path $projectRoot 'venv'), (Join-Path $classifierRoot '.venv'), (Join-Path $classifierRoot 'venv'))) {
        $environmentPython = Join-Path $environmentRoot 'Scripts\python.exe'
        if (Test-Path -LiteralPath $environmentPython -PathType Leaf) { $candidates.Add($environmentPython) }
    }
    $pathPython = Get-Command -Name 'python' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($pathPython -and $pathPython.Source) { $candidates.Add($pathPython.Source) }
    return $candidates | Select-Object -Unique
}

$dependencyProbe = 'import fastapi, uvicorn, torch, torchvision, PIL, numpy, pandas, sklearn, streamlit, multipart, httpx; from src.classification.inference import get_model'
$pythonExe = $null
$pythonVersion = $null
Push-Location $classifierRoot
try {
    foreach ($candidate in (Resolve-PythonCandidates)) {
        & $candidate -c $dependencyProbe *> $null
        if ($LASTEXITCODE -eq 0) {
            $pythonExe = $candidate
            $pythonVersion = (& $candidate --version 2>&1 | Out-String).Trim()
            break
        }
    }
} finally {
    Pop-Location
}
if (-not $pythonExe) {
    throw 'No available Python environment passed the classifier dependency check. Install requirements only after reviewing disaster_classification_model/requirements.txt, then rerun this launcher. No packages were installed.'
}

foreach ($port in @(5500, 8000)) {
    if (Test-LocalPortInUse $port) {
        $service = if ($port -eq 5500) { 'frontend' } else { 'classifier API' }
        throw "Port $port is already in use; the $service cannot start. Stop the process using that port, then rerun this launcher. No existing process was stopped."
    }
}

$processes = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()
$caughtError = $null
$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) 'resqai-launcher'
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
$runId = [guid]::NewGuid().ToString('N')
$frontendOut = Join-Path $tempRoot "frontend-$runId.out.log"
$frontendErr = Join-Path $tempRoot "frontend-$runId.err.log"
$apiOut = Join-Path $tempRoot "api-$runId.out.log"
$apiErr = Join-Path $tempRoot "api-$runId.err.log"

function Start-ResQAIProcess([string]$Name, [string]$WorkingDirectory, [string[]]$Arguments, [string]$Stdout, [string]$Stderr) {
    $child = Start-Process -FilePath $pythonExe -ArgumentList $Arguments -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -RedirectStandardOutput $Stdout -RedirectStandardError $Stderr -PassThru
    $processes.Add($child)
    Write-Host "Started $Name (PID $($child.Id))."
}

function Get-HttpStatus([string]$Url) {
    try {
        $response = Invoke-WebRequest -Uri $Url -Method Get -TimeoutSec 1 -UseBasicParsing
        return [int]$response.StatusCode
    } catch {
        if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
            return [int]$_.Exception.Response.StatusCode
        }
        return 0
    }
}

function Show-ServiceLog([string]$Name, [string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        $lines = Get-Content -LiteralPath $Path -Tail 30 -ErrorAction SilentlyContinue
        if ($lines) {
            Write-Host "--- $Name log ---"
            $lines | ForEach-Object { Write-Host $_ }
        }
    }
}

try {
    Write-Host "Using $pythonExe ($pythonVersion); classifier dependencies were verified in $classifierRoot."
    Start-ResQAIProcess 'frontend' $frontendRoot @('-m', 'http.server', '5500', '--bind', '127.0.0.1') $frontendOut $frontendErr
    Start-ResQAIProcess 'classifier API' $classifierRoot @('-m', 'uvicorn', 'api.main:app', '--host', '127.0.0.1', '--port', '8000') $apiOut $apiErr

    $frontendStatus = 0
    $healthStatus = 0
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        foreach ($child in $processes) {
            $child.Refresh()
            if ($child.HasExited) {
                throw "A service process exited during startup (PID $($child.Id), exit code $($child.ExitCode))."
            }
        }
        $frontendStatus = Get-HttpStatus 'http://127.0.0.1:5500/'
        $healthStatus = Get-HttpStatus 'http://127.0.0.1:8000/health'
        if ($frontendStatus -ge 200 -and $frontendStatus -lt 400 -and $healthStatus -ge 200 -and $healthStatus -lt 400) { break }
        Start-Sleep -Milliseconds 500
    }
    if ($frontendStatus -lt 200 -or $frontendStatus -ge 400) { throw "Frontend failed to respond during startup (HTTP $frontendStatus)." }
    if ($healthStatus -lt 200 -or $healthStatus -ge 400) { throw "Classifier API failed to respond at /health during startup (HTTP $healthStatus)." }

    Write-Host ''
    Write-Host 'ResQAI services are running:'
    Write-Host '  Frontend:  http://127.0.0.1:5500/'
    Write-Host '  API health: http://127.0.0.1:8000/health'
    Write-Host '  API ready:  http://127.0.0.1:8000/ready'
    Write-Host 'Checking classifier model readiness (up to 30 seconds)...'

    $readyStatus = 0
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        foreach ($child in $processes) {
            $child.Refresh()
            if ($child.HasExited) { throw "A service process stopped (PID $($child.Id), exit code $($child.ExitCode))." }
        }
        $readyStatus = Get-HttpStatus 'http://127.0.0.1:8000/ready'
        if ($readyStatus -eq 200) { break }
        if ($readyStatus -eq 503) { break }
        Start-Sleep -Seconds 1
    }
    if ($readyStatus -eq 200) { Write-Host 'Classifier readiness: ready (HTTP 200).' }
    elseif ($readyStatus -eq 503) { Write-Warning 'Classifier readiness: model not ready (HTTP 503). The API is running, but classification is unavailable. See API logs below.' }
    else { Write-Warning "Classifier readiness: no successful response within 30 seconds (last HTTP status: $readyStatus). The server may still be loading the model." }
    if ($readyStatus -ne 200) { Show-ServiceLog 'classifier API stderr' $apiErr }

    Write-Host 'Press Ctrl+C to stop both services started by this launcher.'
    while ($true) {
        Start-Sleep -Seconds 1
        foreach ($child in $processes) {
            $child.Refresh()
            if ($child.HasExited) {
                $name = if ($child.Id -eq $processes[0].Id) { 'frontend' } else { 'classifier API' }
                throw "$name stopped unexpectedly (exit code $($child.ExitCode))."
            }
        }
    }
} catch {
    $caughtError = $_.Exception.Message
} finally {
    foreach ($child in $processes) {
        try {
            $child.Refresh()
            if (-not $child.HasExited) {
                Stop-Process -InputObject $child -Force -ErrorAction SilentlyContinue
                $child.WaitForExit(5000) | Out-Null
            }
        } catch {
            Write-Warning "Could not stop launcher-owned process $($child.Id): $($_.Exception.Message)"
        }
    }
    if ($processes.Count -gt 0) { Write-Host 'Stopped the services started by this launcher.' }
    if ($caughtError) {
        Show-ServiceLog 'frontend stdout' $frontendOut
        Show-ServiceLog 'frontend stderr' $frontendErr
        Show-ServiceLog 'classifier API stdout' $apiOut
        Show-ServiceLog 'classifier API stderr' $apiErr
    }
    Write-Host "Service logs are in $tempRoot"
}
if ($caughtError) { Write-Error $caughtError }

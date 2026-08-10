$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$allProcesses = Get-CimInstance Win32_Process
$processesById = @{}
foreach ($process in $allProcesses) {
    $processesById[[int]$process.ProcessId] = $process
}
$candidateIds = @()

foreach ($port in 8000, 5173) {
    $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($listener in $listeners) {
        $candidateIds += $listener.OwningProcess
    }
}

$workerProcesses = $allProcesses | Where-Object {
    $_.Name -match "^(python|cmd)(\.exe)?$" -and
    $_.CommandLine -and
    $_.CommandLine.Contains("app.workers.jobs")
}
$candidateIds += $workerProcesses.ProcessId

function Test-ProcessBelongsToProject($processInfo) {
    $visited = @{}
    while ($processInfo -and -not $visited.ContainsKey([int]$processInfo.ProcessId)) {
        $visited[[int]$processInfo.ProcessId] = $true
        $commandLine = [string]$processInfo.CommandLine
        if ($commandLine.IndexOf($root, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
            return $true
        }
        $processInfo = $processesById[[int]$processInfo.ParentProcessId]
    }
    return $false
}

$candidateIds | Sort-Object -Unique | ForEach-Object {
    $processInfo = $processesById[[int]$_]
    if (-not $processInfo) {
        return
    }
    if (-not (Test-ProcessBelongsToProject $processInfo)) {
        Write-Warning "Skip PID $_ because it is outside $root"
        return
    }
    Write-Host ("Stopping PID {0}: {1}" -f $_, $processInfo.Name)
    Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue
}

Write-Host "Listen Book development services stopped."

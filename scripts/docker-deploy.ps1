param(
    [string]$RestoreArchive = "",
    [string]$SourceStorageRoot = ""
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$envFile = Join-Path $root ".env.docker"
$composeFile = Join-Path $root "compose.yaml"

function New-HexSecret([int]$byteCount) {
    $buffer = [byte[]]::new($byteCount)
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $generator.GetBytes($buffer)
    }
    finally {
        $generator.Dispose()
    }
    return ([BitConverter]::ToString($buffer) -replace "-", "").ToLowerInvariant()
}

function Invoke-Compose([string[]]$Arguments) {
    $previousDisableEnvFile = $env:COMPOSE_DISABLE_ENV_FILE
    $env:COMPOSE_DISABLE_ENV_FILE = "true"
    try {
        & docker compose --env-file $envFile -f $composeFile @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "Docker Compose command failed: $($Arguments -join ' ')"
        }
    }
    finally {
        $env:COMPOSE_DISABLE_ENV_FILE = $previousDisableEnvFile
    }
}

if (-not (Test-Path -LiteralPath $envFile)) {
    $content = @(
        "LISTEN_BOOK_POSTGRES_DB=listen_book"
        "LISTEN_BOOK_POSTGRES_USER=listen_book_app"
        "LISTEN_BOOK_POSTGRES_PASSWORD=$(New-HexSecret 24)"
        "LISTEN_BOOK_SECRET_KEY=$(New-HexSecret 32)"
        "LISTEN_BOOK_BIND_ADDRESS=127.0.0.1"
        "LISTEN_BOOK_PORT=8090"
        "LISTEN_BOOK_AUDIO_CACHE_RETENTION_DAYS=30"
        "LISTEN_BOOK_AUDIO_CACHE_CLEANUP_INTERVAL_SECONDS=3600"
    )
    [IO.File]::WriteAllLines($envFile, $content, [Text.UTF8Encoding]::new($false))
    Write-Host "Created local Docker environment file."
}

$activeDevPorts = Get-NetTCPConnection -State Listen -LocalPort 8000, 5173 -ErrorAction SilentlyContinue
if ($activeDevPorts) {
    throw "Development services are still running. Run scripts\stop-dev.bat first."
}

Push-Location (Join-Path $root "frontend")
try {
    & npm run build
    if ($LASTEXITCODE -ne 0) {
        throw "Frontend production build failed."
    }
}
finally {
    Pop-Location
}

Invoke-Compose @("build")

if ($RestoreArchive) {
    $archive = (Resolve-Path -LiteralPath $RestoreArchive).Path
    $importsRoot = (Resolve-Path -LiteralPath (Join-Path $root "backups")).Path
    if (-not $archive.StartsWith($importsRoot + [IO.Path]::DirectorySeparatorChar)) {
        throw "Restore archive must be inside $importsRoot"
    }
    Invoke-Compose @("stop", "web", "api", "worker")
    Invoke-Compose @("up", "-d", "--wait", "--wait-timeout", "120", "db")
    $archiveInContainer = "/imports/$([IO.Path]::GetFileName($archive))"
    Invoke-Compose @(
        "run", "--rm", "--no-deps", "api",
        "python", "/app/scripts/restore_backup.py", $archiveInContainer,
        "--confirm", "RESTORE"
    )
    if ($SourceStorageRoot) {
        Invoke-Compose @(
            "run", "--rm", "--no-deps", "api",
            "python", "/app/scripts/rebase_storage_paths.py",
            "--from-root", $SourceStorageRoot,
            "--to-root", "/data/storage",
            "--apply", "--require-files"
        )
    }
}

Invoke-Compose @("up", "-d")
Invoke-Compose @("ps")
$dockerSettings = @{}
foreach ($line in [IO.File]::ReadAllLines($envFile)) {
    if ($line -match "^([^#=]+)=(.*)$") {
        $dockerSettings[$Matches[1]] = $Matches[2]
    }
}
$bindAddress = $dockerSettings["LISTEN_BOOK_BIND_ADDRESS"]
$port = $dockerSettings["LISTEN_BOOK_PORT"]
$displayAddress = if ($bindAddress -eq "0.0.0.0") { "127.0.0.1" } else { $bindAddress }
Write-Host "Listen Book is available at http://${displayAddress}:${port}/"

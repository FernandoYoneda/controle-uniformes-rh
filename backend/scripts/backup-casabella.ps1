# CASABELLA - Backup PostgreSQL via Docker Desktop
# Windows PowerShell 5.1 compatible. Run locally or via Task Scheduler.
param(
    [int]$RetentionDays = 30,
    [string]$ContainerName = 'controle-uniformes-postgres',
    [string]$DockerExe = 'C:\Program Files\Docker\Docker\resources\bin\docker.exe'
)

$ErrorActionPreference = 'Stop'
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptRoot
$backupDir = Join-Path $projectRoot 'backups'
$logDir = Join-Path $backupDir 'logs'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupName = 'uniformes-backup-' + $stamp + '.dump'
$destination = Join-Path $backupDir $backupName
$partial = $destination + '.partial'
$inside = '/tmp/casabella-' + $stamp + '.dump'
$insideCheck = '/tmp/casabella-verify-' + $stamp + '.dump'
$logPath = Join-Path $logDir ('backup-' + (Get-Date -Format 'yyyyMMdd') + '.log')

New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

function Write-Log([string]$message) {
    $line = '[' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '] ' + $message
    Add-Content -LiteralPath $logPath -Value $line -Encoding UTF8
    Write-Host $line
}

function Invoke-Docker([string[]]$DockerArgs) {
    # PowerShell 5.1 invokes native executables correctly for these simple argv values.
    & $DockerExe @DockerArgs
    if ($LASTEXITCODE -ne 0) {
        throw ('Docker failed (exit ' + $LASTEXITCODE + '): ' + ($DockerArgs -join ' '))
    }
}

$completed = $false
try {
    if (-not (Test-Path -LiteralPath $DockerExe -PathType Leaf)) {
        throw ('Docker executable not found: ' + $DockerExe)
    }
    if ($RetentionDays -lt 1) {
        throw 'RetentionDays must be at least 1.'
    }
    Write-Log ('START backup ' + $backupName)

    $status = & $DockerExe inspect --format '{{.State.Running}}' $ContainerName 2>&1
    if ($LASTEXITCODE -ne 0 -or ($status | Out-String).Trim() -ne 'true') {
        throw ('PostgreSQL container not running: ' + $ContainerName)
    }

    # Generate binary dump inside the container; never pipe dump bytes through PowerShell.
    Invoke-Docker -DockerArgs @('exec', $ContainerName, 'sh', '-c', 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-acl -f "$1"', 'sh', $inside)
    Invoke-Docker -DockerArgs @('cp', ($ContainerName + ':' + $inside), $partial)
    if (-not (Test-Path -LiteralPath $partial -PathType Leaf)) {
        throw 'No copied backup file found.'
    }
    $length = (Get-Item -LiteralPath $partial).Length
    if ($length -lt 100) {
        throw ('Backup file is too small: ' + $length + ' bytes.')
    }

    # Verify the actual Windows copy from inside the PostgreSQL container.
    Invoke-Docker -DockerArgs @('cp', $partial, ($ContainerName + ':' + $insideCheck))
    Invoke-Docker -DockerArgs @('exec', $ContainerName, 'pg_restore', '--file=/dev/null', $insideCheck)

    Move-Item -LiteralPath $partial -Destination $destination -ErrorAction Stop
    $completed = $true
    Write-Log ('OK backup=' + $destination + ' size_bytes=' + $length + ' pg_restore=0')

    # Remove only verified CASABELLA dumps older than retention period.
    $cutoff = (Get-Date).AddDays(-$RetentionDays)
    Get-ChildItem -LiteralPath $backupDir -File -Filter 'uniformes-backup-*.dump' |
        Where-Object { $_.LastWriteTime -lt $cutoff } |
        ForEach-Object {
            # Avoid removal of unrelated or unexpected file names.
            if ($_.Name -match '^uniformes-backup-\d{8}-\d{6}\.dump$') {
                Write-Log ('RETENTION delete=' + $_.FullName)
                Remove-Item -LiteralPath $_.FullName -ErrorAction Stop
            }
        }
}
catch {
    Write-Log ('ERROR ' + $_.Exception.Message)
    exit 1
}
finally {
    # Temporary files are never a replacement for the verified Windows backup.
    if (Test-Path -LiteralPath $partial) {
        Remove-Item -LiteralPath $partial -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path -LiteralPath $DockerExe -PathType Leaf) {
        & $DockerExe exec $ContainerName rm -f $inside $insideCheck 2>$null | Out-Null
    }
}
if ($completed) { exit 0 }
exit 1

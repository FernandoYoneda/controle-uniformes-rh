
$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectRoot 'backend'
$logDir = Join-Path $projectRoot 'logs'

$node = 'C:\Program Files\nodejs\node.exe'
$docker = 'C:\Program Files\Docker\Docker\resources\bin\docker.exe'
$container = 'controle-uniformes-postgres'

New-Item -ItemType Directory -Path $logDir -Force | Out-Null

$log = Join-Path $logDir 'backend.log'

try {
    "[$(Get-Date)] Iniciando backend CASABELLA." |
        Out-File $log -Append -Encoding UTF8

    $ready = $false

    for ($i = 1; $i -le 120; $i++) {
        $health = $null
        $dockerExitCode = -1

        try {
            $ErrorActionPreference = 'Continue'

            $health = & $docker inspect --format '{{.State.Health.Status}}' $container 2>$null

            $dockerExitCode = $LASTEXITCODE
        }
        catch {
            $health = $null
        }
        finally {
            $ErrorActionPreference = 'Stop'
        }

        if ($dockerExitCode -eq 0 -and $health -eq 'healthy') {
            $ready = $true
            break
        }

        "[$(Get-Date)] Aguardando Docker/PostgreSQL. Tentativa $i de 120." |
            Out-File $log -Append -Encoding UTF8

        Start-Sleep -Seconds 5
    }

    if (-not $ready) {
        throw 'PostgreSQL indisponivel apos 120 tentativas.'
    }

    "[$(Get-Date)] PostgreSQL disponivel." |
        Out-File $log -Append -Encoding UTF8

    Set-Location $backendDir

    $env:PORT = '3102'
    $env:NODE_ENV = 'production'

    & $node '.\dist\src\main.js' *>> $log

    exit $LASTEXITCODE
}
catch {
    "[$(Get-Date)] ERRO: $($_.Exception.Message)" |
        Out-File $log -Append -Encoding UTF8

    exit 1
}


$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $projectRoot 'frontend'
$logDir = Join-Path $projectRoot 'logs'

$node = 'C:\Program Files\nodejs\node.exe'

New-Item -ItemType Directory -Path $logDir -Force | Out-Null

$log = Join-Path $logDir 'frontend.log'

try {
    "[$(Get-Date)] Iniciando frontend CASABELLA." |
        Out-File $log -Append -Encoding UTF8

    $ready = $false

    for ($i = 1; $i -le 180; $i++) {
        try {
            $response = Invoke-WebRequest `
                -Uri 'http://127.0.0.1:3102/' `
                -UseBasicParsing `
                -TimeoutSec 3

            if ($response.StatusCode -eq 200) {
                $ready = $true
            }
        }
        catch {
            if ($_.Exception.Response -and
                [int]$_.Exception.Response.StatusCode -eq 401) {
                $ready = $true
            }
        }

        if ($ready) {
            break
        }

        "[$(Get-Date)] Aguardando backend. Tentativa $i de 180." |
            Out-File $log -Append -Encoding UTF8

        Start-Sleep -Seconds 5
    }

    if (-not $ready) {
        throw 'Backend indisponivel apos 180 tentativas.'
    }

    "[$(Get-Date)] Backend disponivel." |
        Out-File $log -Append -Encoding UTF8

    Set-Location $frontendDir

    $env:NODE_ENV = 'production'

    & $node '.\node_modules\next\dist\bin\next' start --hostname 127.0.0.1 --port 3101 *>> $log

    exit $LASTEXITCODE
}
catch {
    "[$(Get-Date)] ERRO: $($_.Exception.Message)" |
        Out-File $log -Append -Encoding UTF8

    exit 1
}


$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $projectRoot 'logs'
$log = Join-Path $logDir 'restart.log'

New-Item -ItemType Directory -Path $logDir -Force | Out-Null

function Write-Log {
    param([string]$Message)

    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"

    Write-Host $line
    $line | Out-File $log -Append -Encoding UTF8
}

function Stop-CasabellaService {
    param(
        [string]$TaskName,
        [int]$Port,
        [string]$Pattern,
        [string]$ScriptName
    )

    Write-Log "Verificando $TaskName."

    $scriptPath = Join-Path $PSScriptRoot $ScriptName

    $connections = @(
        Get-NetTCPConnection `
            -LocalPort $Port `
            -State Listen `
            -ErrorAction SilentlyContinue
    )

    $processes = @()

    foreach ($processId in ($connections.OwningProcess | Select-Object -Unique)) {
        $process = Get-CimInstance Win32_Process `
            -Filter "ProcessId = $processId"

        if (-not $process) {
            continue
        }

        $parent = Get-CimInstance Win32_Process `
            -Filter "ProcessId = $($process.ParentProcessId)"

        if (
            $process.Name -ne 'node.exe' -or
            $process.CommandLine -notmatch $Pattern -or
            -not $parent -or
            $parent.Name -ne 'powershell.exe' -or
            $parent.CommandLine -notmatch [regex]::Escape($scriptPath)
        ) {
            throw "Processo nao identificado com seguranca na porta $Port. PID: $processId."
        }

        $processes += $process
    }

    Write-Log "Encerrando tarefa $TaskName."

    Stop-ScheduledTask -TaskName $TaskName

    Start-Sleep -Seconds 3

    foreach ($process in $processes) {
        $current = Get-CimInstance Win32_Process `
            -Filter "ProcessId = $($process.ProcessId)"

        if (
            $current -and
            $current.CreationDate -eq $process.CreationDate -and
            $current.CommandLine -eq $process.CommandLine
        ) {
            Write-Log "Encerrando processo residual PID $($process.ProcessId)."

            Stop-Process -Id $process.ProcessId -Force
        }
    }

    Start-Sleep -Seconds 2

    $remaining = Get-NetTCPConnection `
        -LocalPort $Port `
        -State Listen `
        -ErrorAction SilentlyContinue

    if ($remaining) {
        throw "A porta $Port permanece ocupada. Nenhum processo adicional sera encerrado."
    }

    Write-Log "Porta $Port liberada."
}

function Wait-CasabellaService {
    param(
        [string]$TaskName,
        [int]$Port,
        [string]$Uri,
        [int]$Attempts = 180
    )

    for ($i = 1; $i -le $Attempts; $i++) {
        $task = Get-ScheduledTask -TaskName $TaskName

        $listener = Get-NetTCPConnection `
            -LocalAddress '127.0.0.1' `
            -LocalPort $Port `
            -State Listen `
            -ErrorAction SilentlyContinue

        if ($task.State -eq 'Running' -and $listener) {
            try {
                $response = Invoke-WebRequest `
                    -Uri $Uri `
                    -UseBasicParsing `
                    -TimeoutSec 3

                if ($response.StatusCode -eq 200) {
                    Write-Log "$TaskName disponivel na porta $Port."
                    return
                }
            }
            catch {
                if (
                    $Port -eq 3102 -and
                    $_.Exception.Response -and
                    [int]$_.Exception.Response.StatusCode -eq 401
                ) {
                    Write-Log "$TaskName disponivel na porta $Port."
                    return
                }
            }
        }

        Write-Log "Aguardando $TaskName. Tentativa $i de $Attempts."

        Start-Sleep -Seconds 5
    }

    throw "$TaskName nao ficou disponivel."
}

try {
    Write-Log "========================================"
    Write-Log "Iniciando reinicializacao da CASABELLA."

    Stop-CasabellaService `
        -TaskName 'CASABELLA - Frontend' `
        -Port 3101 `
        -Pattern 'next.*start.*3101' `
        -ScriptName 'start-frontend.ps1'

    Stop-CasabellaService `
        -TaskName 'CASABELLA - Backend' `
        -Port 3102 `
        -Pattern 'dist[\\/]src[\\/]main\.js' `
        -ScriptName 'start-backend.ps1'

    Write-Log "Iniciando backend."

    Start-ScheduledTask -TaskName 'CASABELLA - Backend'

    Wait-CasabellaService `
        -TaskName 'CASABELLA - Backend' `
        -Port 3102 `
        -Uri 'http://127.0.0.1:3102/'

    Write-Log "Iniciando frontend."

    Start-ScheduledTask -TaskName 'CASABELLA - Frontend'

    Wait-CasabellaService `
        -TaskName 'CASABELLA - Frontend' `
        -Port 3101 `
        -Uri 'http://127.0.0.1:3101/login'

    Write-Log "SUCESSO: CASABELLA reiniciada corretamente."
    Write-Log "Acesso: https://192.168.1.157"
    Write-Log "========================================"

    exit 0
}
catch {
    Write-Log "ERRO: $($_.Exception.Message)"
    exit 1
}

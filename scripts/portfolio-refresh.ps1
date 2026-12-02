param(
    [switch]$Install,
    [Parameter(Mandatory = $true)][string]$OutputDirectory,
    [string]$At = '09:00',
    [string]$NodeExecutable,
    [string]$GhExecutable
)
$ErrorActionPreference = 'Stop'
$taskName = 'DTF Portfolio Backlog Refresh'
$scriptPath = $PSCommandPath
$controlRoot = Split-Path -Parent $PSScriptRoot
$outputRoot = [IO.Path]::GetFullPath($OutputDirectory)
if (-not $NodeExecutable) { $NodeExecutable = (Get-Command node.exe -ErrorAction Stop).Source }
if (-not $GhExecutable) { $GhExecutable = (Get-Command gh.exe -ErrorAction Stop).Source }
foreach ($location in @($scriptPath, $outputRoot, $NodeExecutable, $GhExecutable)) {
    if ($location.Contains('"')) { throw 'Paths cannot contain a quote character.' }
}
if (-not (Test-Path -LiteralPath $NodeExecutable -PathType Leaf) -or -not (Test-Path -LiteralPath $GhExecutable -PathType Leaf)) {
    throw 'Node and GitHub CLI executable paths must exist.'
}

if ($Install) {
    $parsedTime = [datetime]::ParseExact($At, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
    $modernShell = Get-Command pwsh.exe -ErrorAction SilentlyContinue
    $powershellPath = if ($modernShell) { $modernShell.Source } else { Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe' }
    $arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -OutputDirectory "{1}" -NodeExecutable "{2}" -GhExecutable "{3}"' -f $scriptPath, $outputRoot, $NodeExecutable, $GhExecutable
    $existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($existing -and ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Arguments -notlike ('*"' + $scriptPath + '"*'))) {
        throw 'A different task already uses this name; it was preserved.'
    }
    $action = New-ScheduledTaskAction -Execute $powershellPath -Argument $arguments -WorkingDirectory $controlRoot
    $trigger = New-ScheduledTaskTrigger -Daily -At $parsedTime
    $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    $registration = @{ TaskName = $taskName; Action = $action; Trigger = $trigger; Principal = $principal; Settings = $settings; Description = 'Refresh private local DTF repository backlog observations. No coding, job claims, publication or deployment.' }
    if ($existing) { $registration.Force = $true }
    Register-ScheduledTask @registration | Select-Object TaskName, State
    return
}

New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
$env:PATH = (Split-Path -Parent $GhExecutable) + [IO.Path]::PathSeparator + $env:PATH
$snapshot = Join-Path $outputRoot 'portfolio.json'
$logPath = Join-Path $outputRoot 'refresh.log'
@("Refresh running: $([datetime]::UtcNow.ToString('o'))", 'Previous snapshot, if present, remains historical until this run completes.') | Set-Content -LiteralPath (Join-Path $outputRoot 'STATUS.txt') -Encoding UTF8
try {
    & $NodeExecutable (Join-Path $PSScriptRoot 'collect-portfolio-backlog.mjs') '--owner=dtfgenetics' ("--output=" + $snapshot) *> $logPath
    $resultCode = $LASTEXITCODE
    if ($resultCode -ne 0) { throw "Portfolio collection exited $resultCode. Inspect refresh.log and coverage evidence." }
    @("Refreshed: $([datetime]::UtcNow.ToString('o'))", "Snapshot: $snapshot", 'Read START_HERE.md and existing issue/job state before implementation.') | Set-Content -LiteralPath (Join-Path $outputRoot 'STATUS.txt') -Encoding UTF8
} catch {
    @("Refresh failed: $([datetime]::UtcNow.ToString('o'))", $_.Exception.Message, 'Previous snapshot may be stale; inspect refresh.log.') | Set-Content -LiteralPath (Join-Path $outputRoot 'STATUS.txt') -Encoding UTF8
    throw
}

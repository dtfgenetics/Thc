param(
    [switch]$Install,
    [ValidateSet('codex-cli', 'ollama')][string]$Provider = 'codex-cli',
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}
    [string]$At = '09:15',
    [ValidateRange(3, 180)][int]$TimeoutMinutes = 45,
    [string]$WorkRoot = (Join-Path $env:USERPROFILE '.codex\orchestrator-worktrees'),
    [Parameter(Mandatory = $true)][string]$StatusFile
)
$ErrorActionPreference = 'Stop'
$taskName = 'DTF Accepted Job Executor'
$controlRoot = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $PSScriptRoot 'run-ready-orchestrator-job.mjs'
$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
if ($Provider -eq 'ollama' -and -not $Model) { throw 'Ollama requires an explicit installed model.' }
$runtimeCommands = @('git.exe', 'gh.exe', 'codex.exe', 'node.exe')
if ($Provider -eq 'ollama') { $runtimeCommands += 'ollama.exe' }
$runtimeDirectories = $runtimeCommands | ForEach-Object {
    Split-Path -Parent (Get-Command $_ -ErrorAction Stop).Source
} | Select-Object -Unique
$runtimePath = $runtimeDirectories -join [IO.Path]::PathSeparator
$statusPath = [IO.Path]::GetFullPath($StatusFile)
$checkoutRoot = [IO.Path]::GetFullPath($WorkRoot)
foreach ($value in @($launcher, $nodePath, $runtimePath, $statusPath, $checkoutRoot)) {
    if ($value.Contains('"')) { throw 'Runtime paths must not contain quote characters.' }
}
if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) { throw 'Install requires the checked-out one-job launcher.' }
$time = [datetime]::ParseExact($At, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
$nextRun = [datetime]::Today.Add($time.TimeOfDay)
if ($nextRun -le [datetime]::Now) { $nextRun = $nextRun.AddDays(1) }
$arguments = '"{0}" --execute --timeout-minutes={1} "--work-root={2}" "--runtime-path={3}" "--status-file={4}"' -f $launcher, $TimeoutMinutes, $checkoutRoot, $runtimePath, $statusPath
$arguments += ' --provider=' + $Provider
if ($Model) { $arguments += ' --model=' + $Model }
if (-not $Install) {
    [pscustomobject]@{ TaskName = $taskName; Execute = $nodePath; Arguments = $arguments; NextRun = $nextRun; Mode = 'preview-only'; Scope = 'One scheduler-eligible accepted job; no merge or deployment' }
    return
}
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing) {
    if ($existing.State -eq 'Running') { throw 'The existing worker is running; preserve it and wait for its bounded run before updating the task.' }
    if ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Arguments -notlike ('*"' + $launcher + '"*')) { throw 'A different task already uses this name; it was preserved.' }
}
New-Item -ItemType Directory -Path (Split-Path -Parent $statusPath) -Force | Out-Null
$action = New-ScheduledTaskAction -Execute $nodePath -Argument $arguments -WorkingDirectory $controlRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $nextRun
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes ($TimeoutMinutes + 15))
$registration = @{ TaskName = $taskName; Action = $action; Trigger = $trigger; Principal = $principal; Settings = $settings; Description = 'Execute at most one accepted scheduler-eligible DTF coding job per run, with bounded checks and PR publication. No automatic merge, deployment or new backlog creation.' }
if ($existing) { $registration.Force = $true }
Register-ScheduledTask @registration | Select-Object TaskName, State
)][string]$Model,
    [string]$At = '09:15',
    [ValidateRange(3, 180)][int]$TimeoutMinutes = 45,
    [string]$WorkRoot = (Join-Path $env:USERPROFILE '.codex\orchestrator-worktrees'),
    [Parameter(Mandatory = $true)][string]$StatusFile
)
$ErrorActionPreference = 'Stop'
$taskName = 'DTF Accepted Job Executor'
$controlRoot = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $PSScriptRoot 'run-ready-orchestrator-job.mjs'
$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
$runtimeDirectories = @('git.exe', 'gh.exe', 'codex.exe', 'node.exe') | ForEach-Object {
    Split-Path -Parent (Get-Command $_ -ErrorAction Stop).Source
} | Select-Object -Unique
$runtimePath = $runtimeDirectories -join [IO.Path]::PathSeparator
$statusPath = [IO.Path]::GetFullPath($StatusFile)
$checkoutRoot = [IO.Path]::GetFullPath($WorkRoot)
foreach ($value in @($launcher, $nodePath, $runtimePath, $statusPath, $checkoutRoot)) {
    if ($value.Contains('"')) { throw 'Runtime paths must not contain quote characters.' }
}
if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) { throw 'Install requires the checked-out one-job launcher.' }
$time = [datetime]::ParseExact($At, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
$nextRun = [datetime]::Today.Add($time.TimeOfDay)
if ($nextRun -le [datetime]::Now) { $nextRun = $nextRun.AddDays(1) }
$arguments = '"{0}" --execute --timeout-minutes={1} "--work-root={2}" "--runtime-path={3}" "--status-file={4}"' -f $launcher, $TimeoutMinutes, $checkoutRoot, $runtimePath, $statusPath
if (-not $Install) {
    [pscustomobject]@{ TaskName = $taskName; Execute = $nodePath; Arguments = $arguments; NextRun = $nextRun; Mode = 'preview-only'; Scope = 'One scheduler-eligible accepted job; no merge or deployment' }
    return
}
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing) {
    if ($existing.State -eq 'Running') { throw 'The existing worker is running; preserve it and wait for its bounded run before updating the task.' }
    if ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Arguments -notlike ('*"' + $launcher + '"*')) { throw 'A different task already uses this name; it was preserved.' }
}
New-Item -ItemType Directory -Path (Split-Path -Parent $statusPath) -Force | Out-Null
$action = New-ScheduledTaskAction -Execute $nodePath -Argument $arguments -WorkingDirectory $controlRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $nextRun
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes ($TimeoutMinutes + 15))
$registration = @{ TaskName = $taskName; Action = $action; Trigger = $trigger; Principal = $principal; Settings = $settings; Description = 'Execute at most one accepted scheduler-eligible DTF coding job per run, with bounded checks and PR publication. No automatic merge, deployment or new backlog creation.' }
if ($existing) { $registration.Force = $true }
Register-ScheduledTask @registration | Select-Object TaskName, State

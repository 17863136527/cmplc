[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

if ($env:CI -ne "true") {
    throw "Portable smoke testing is CI-only to protect local application data."
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$executablePath = [IO.Path]::GetFullPath((Join-Path $repoRoot "src-tauri/target/release/agri-compliance.exe"))
$localAppData = [IO.Path]::GetFullPath($env:LOCALAPPDATA)
$appDataPath = [IO.Path]::GetFullPath((Join-Path $localAppData "com.tractor.compliance.manager"))
$databasePath = Join-Path $appDataPath "fagui.db"
$attachmentsPath = Join-Path $appDataPath "attachments"
$firstProcess = $null
$secondProcess = $null

function Assert-ScopedAppDataPath {
    $expectedPrefix = $localAppData.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if (-not $appDataPath.StartsWith($expectedPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Smoke data path escaped LocalAppData: $appDataPath"
    }
}

function Get-ExecutableProcesses {
    return @(Get-Process | Where-Object {
        try {
            $_.Path -and [StringComparer]::OrdinalIgnoreCase.Equals(
                [IO.Path]::GetFullPath($_.Path),
                $executablePath
            )
        } catch {
            $false
        }
    })
}

function Wait-ForStartup {
    param(
        [Parameter(Mandatory = $true)]
        [Diagnostics.Process]$Process,
        [int]$TimeoutSeconds = 25
    )

    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    while ([DateTime]::UtcNow -lt $deadline) {
        $Process.Refresh()
        if ($Process.HasExited) {
            throw "Portable executable exited during startup with code $($Process.ExitCode)."
        }
        if ((Test-Path -LiteralPath $databasePath -PathType Leaf) -and
            (Test-Path -LiteralPath $attachmentsPath -PathType Container) -and
            (Get-ExecutableProcesses).Count -eq 1) {
            return
        }
        Start-Sleep -Milliseconds 250
    }
    throw "Portable executable did not initialize within $TimeoutSeconds seconds."
}

function Remove-SmokeAppData {
    param([int]$TimeoutSeconds = 20)

    Assert-ScopedAppDataPath
    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    do {
        try {
            Remove-Item -LiteralPath $appDataPath -Recurse -Force -ErrorAction Stop
            return
        } catch {
            if ([DateTime]::UtcNow -ge $deadline) {
                throw
            }
            Start-Sleep -Milliseconds 500
        }
    } while (Test-Path -LiteralPath $appDataPath)
}

Assert-ScopedAppDataPath
if (-not (Test-Path -LiteralPath $executablePath -PathType Leaf)) {
    throw "Portable executable was not found: $executablePath"
}
if (Test-Path -LiteralPath $appDataPath) {
    throw "CI smoke data directory must not already exist: $appDataPath"
}
if ((Get-ExecutableProcesses).Count -ne 0) {
    throw "Portable executable is already running before smoke testing."
}

try {
    $firstProcess = Start-Process -FilePath $executablePath -WindowStyle Hidden -PassThru
    Wait-ForStartup -Process $firstProcess

    $secondProcess = Start-Process -FilePath $executablePath -WindowStyle Hidden -PassThru
    if (-not $secondProcess.WaitForExit(10000)) {
        throw "The second portable process did not exit after single-instance handoff."
    }
    Start-Sleep -Milliseconds 500

    $runningProcesses = Get-ExecutableProcesses
    if ($runningProcesses.Count -ne 1 -or $runningProcesses[0].Id -ne $firstProcess.Id) {
        throw "Single-instance verification failed; running process count: $($runningProcesses.Count)."
    }

    Write-Output "Portable smoke test passed: startup, AppData initialization, and single-instance handoff."
} finally {
    foreach ($process in @($secondProcess, $firstProcess)) {
        if ($null -eq $process) {
            continue
        }
        $process.Refresh()
        if (-not $process.HasExited) {
            $null = $process.CloseMainWindow()
            if (-not $process.WaitForExit(5000)) {
                Stop-Process -Id $process.Id -Force
                $process.WaitForExit()
            }
        }
        $process.Dispose()
    }

    Assert-ScopedAppDataPath
    if (Test-Path -LiteralPath $appDataPath) {
        Remove-SmokeAppData
    }
}

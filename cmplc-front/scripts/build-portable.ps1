[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

$repoRoot = Split-Path -Parent $PSScriptRoot
$sourceExe = Join-Path $repoRoot "src-tauri/target/release/agri-compliance.exe"
$targetExe = Join-Path $repoRoot "AgriCompliance-portable.exe"
$temporaryExe = Join-Path $repoRoot ".AgriCompliance-portable.tmp.exe"
$previousExe = Join-Path $repoRoot ".AgriCompliance-portable.previous.exe"

function Invoke-CheckedCommand {
    param(
        [Parameter(Mandatory = $true)]
        [string]$FilePath,
        [Parameter(ValueFromRemainingArguments = $true)]
        [string[]]$Arguments
    )

    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed with exit code ${LASTEXITCODE}: $FilePath $($Arguments -join ' ')"
    }
}

function Remove-GeneratedFile {
    param([string]$Path)

    if (Test-Path -LiteralPath $Path) {
        Remove-Item -Force -LiteralPath $Path
    }
}

function Get-Sha256 {
    param([string]$Path)

    $stream = [IO.File]::OpenRead($Path)
    try {
        $sha256 = [Security.Cryptography.SHA256]::Create()
        try {
            return ([BitConverter]::ToString($sha256.ComputeHash($stream))).Replace("-", "")
        } finally {
            $sha256.Dispose()
        }
    } finally {
        $stream.Dispose()
    }
}

function Assert-TargetNotRunning {
    if (-not (Test-Path -LiteralPath $targetExe)) {
        return
    }

    $targetFullPath = [IO.Path]::GetFullPath($targetExe)
    $runningTarget = Get-Process | Where-Object {
        try {
            $_.Path -and [StringComparer]::OrdinalIgnoreCase.Equals([IO.Path]::GetFullPath($_.Path), $targetFullPath)
        } catch {
            $false
        }
    } | Select-Object -First 1
    if ($runningTarget) {
        throw "Close the running portable executable before replacement: $targetExe"
    }
}

Push-Location $repoRoot
try {
    Remove-GeneratedFile $temporaryExe
    Remove-GeneratedFile $previousExe

    $packageVersion = (Get-Content -Raw -Encoding utf8 "package.json" | ConvertFrom-Json).version
    $tauriVersion = (Get-Content -Raw -Encoding utf8 "src-tauri/tauri.conf.json" | ConvertFrom-Json).version
    $cargoMetadata = Invoke-CheckedCommand cargo metadata --manifest-path "src-tauri/Cargo.toml" --no-deps --format-version 1 | ConvertFrom-Json
    $cargoVersion = ($cargoMetadata.packages | Where-Object { $_.name -eq "agri-compliance" }).version
    if ($packageVersion -ne $tauriVersion -or $packageVersion -ne $cargoVersion) {
        throw "Version mismatch: package.json=$packageVersion, tauri.conf.json=$tauriVersion, Cargo.toml=$cargoVersion"
    }

    Assert-TargetNotRunning
    Invoke-CheckedCommand npm run check:size
    Invoke-CheckedCommand npm test
    Invoke-CheckedCommand cargo fmt --manifest-path "src-tauri/Cargo.toml" -- --check
    Invoke-CheckedCommand cargo check --manifest-path "src-tauri/Cargo.toml"
    Invoke-CheckedCommand cargo test --manifest-path "src-tauri/Cargo.toml"
    Invoke-CheckedCommand cargo clippy --manifest-path "src-tauri/Cargo.toml" --all-targets "--" "-D" warnings
    $tauriCommand = Join-Path $repoRoot "node_modules/.bin/tauri.cmd"
    if (-not (Test-Path -LiteralPath $tauriCommand -PathType Leaf)) {
        throw "Tauri CLI was not found. Run npm install first."
    }
    Invoke-CheckedCommand $tauriCommand build --no-bundle --ci

    if (-not (Test-Path -LiteralPath $sourceExe -PathType Leaf)) {
        throw "Portable source executable was not generated: $sourceExe"
    }

    Assert-TargetNotRunning
    Copy-Item -LiteralPath $sourceExe -Destination $temporaryExe
    $sourceHash = Get-Sha256 $sourceExe
    $temporaryHash = Get-Sha256 $temporaryExe
    if ($sourceHash -ne $temporaryHash) {
        throw "Portable executable hash mismatch after staging."
    }

    $versionInfo = (Get-Item -LiteralPath $temporaryExe).VersionInfo
    if ($versionInfo.ProductName -ne "AgriCompliance" -or $versionInfo.FileVersion -ne $packageVersion) {
        throw "Unexpected executable metadata: ProductName=$($versionInfo.ProductName), FileVersion=$($versionInfo.FileVersion)"
    }

    if (Test-Path -LiteralPath $targetExe) {
        [IO.File]::Replace($temporaryExe, $targetExe, $previousExe, $true)
    } else {
        [IO.File]::Move($temporaryExe, $targetExe)
    }

    $targetHash = Get-Sha256 $targetExe
    if ($targetHash -ne $sourceHash) {
        if (Test-Path -LiteralPath $previousExe) {
            [IO.File]::Replace($previousExe, $targetExe, $null, $true)
        }
        throw "Final portable executable hash verification failed; the previous executable was restored."
    }

    Remove-GeneratedFile $previousExe
    $artifact = Get-Item -LiteralPath $targetExe
    Write-Output "Portable executable ready: $($artifact.FullName)"
    Write-Output "Version: $packageVersion"
    Write-Output "Size: $($artifact.Length) bytes"
    Write-Output "SHA256: $targetHash"
} finally {
    Remove-GeneratedFile $temporaryExe
    Pop-Location
}

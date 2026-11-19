[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

$repoRoot = Split-Path -Parent $PSScriptRoot
$lineLimit = 600
$sourceRoots = @(
    (Join-Path $repoRoot "src"),
    (Join-Path $repoRoot "src-tauri/src")
)
$extensions = @(".ts", ".tsx", ".rs", ".css")

$existingSourceRoots = @($sourceRoots | Where-Object { Test-Path -LiteralPath $_ -PathType Container })
if ($existingSourceRoots.Count -eq 0) {
    throw "No source directory found."
}

$oversizedFiles = Get-ChildItem -LiteralPath $existingSourceRoots -Recurse -File |
    Where-Object { $extensions -contains $_.Extension } |
    ForEach-Object {
        $lineCount = (Get-Content -LiteralPath $_.FullName -Encoding utf8).Count
        if ($lineCount -gt $lineLimit) {
            [PSCustomObject]@{
                Lines = $lineCount
                File = [IO.Path]::GetRelativePath($repoRoot, $_.FullName)
            }
        }
    } |
    Sort-Object -Property @(
        @{ Expression = "Lines"; Descending = $true },
        @{ Expression = "File"; Descending = $false }
    )

if ($oversizedFiles) {
    $details = ($oversizedFiles | ForEach-Object { "$($_.Lines) lines: $($_.File)" }) -join [Environment]::NewLine
    throw "Source files must not exceed $lineLimit lines:$([Environment]::NewLine)$details"
}

Write-Output "Source size check passed: all TypeScript, CSS, and Rust files are within $lineLimit lines."

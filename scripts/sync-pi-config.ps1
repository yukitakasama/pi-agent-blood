#requires -Version 5.1
<#
.SYNOPSIS
Sync the user's original Pi configuration and plugins into the separate
pi-blood data directory.

.DESCRIPTION
pi-blood keeps its own data in %USERPROFILE%\.pi-blood\agent so it never
shares sessions, cache or credentials cache state with pi. This script copies
the user-level Pi agent directory (~/.pi/agent) into that data directory so
pi-blood can load the same settings, models, auth, extensions (plugins),
skills, prompt templates, themes and installed Pi packages.

Sessions, cache, sandbox and missions are NOT copied: those stay independent.

.EXAMPLE
pwsh -NoProfile -File scripts/sync-pi-config.ps1
pwsh -NoProfile -File scripts/sync-pi-config.ps1 -Source C:\Users\me\.pi\agent -Target D:\pi-blood\agent
#>
param(
    [string]$Source = (Join-Path $env:USERPROFILE ".pi\agent"),
    [string]$Target = (Join-Path $env:USERPROFILE ".pi-blood\agent"),
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $Source)) {
    Write-Host "pi-blood: pi config directory not found at $Source; nothing to sync."
    Write-Host "pi-blood: creating empty data directory at $Target"
    if (-not $DryRun) { New-Item -ItemType Directory -Force -Path $Target | Out-Null }
    exit 0
}

if (-not $DryRun) {
    New-Item -ItemType Directory -Force -Path $Target | Out-Null
}

# robocopy exit codes 0-7 are success (bit flags for copied/extra/skipped files).
# This is additive (no /MIR): data created by pi-blood itself is preserved.
# /XD excludes per-user runtime state; /XF excludes logs and editor backups.
$excludeDirs = @("sessions", "cache", "sandbox", "missions")
$excludeFiles = @("*.log", "*.log.*", "*.bak", "*.bak.*")
$argsList = @(
    $Source, $Target,
    "/E",
    "/R:1", "/W:1",
    "/NFL", "/NDL", "/NJH", "/NJS", "/NP",
    "/XF"
) + $excludeFiles
foreach ($d in $excludeDirs) { $argsList += "/XD"; $argsList += $d }
if ($DryRun) { $argsList += "/L" }

Write-Host "pi-blood: syncing $Source -> $Target"
Write-Host "pi-blood: excluding $($excludeDirs -join ', ') and $($excludeFiles -join ', ')"
& robocopy @argsList | Out-Null
$code = $LASTEXITCODE
if ($code -ge 8) {
    throw "sync-pi-config: robocopy failed with exit code $code"
}

Write-Host "pi-blood: synced Pi config and plugins into $Target"
# robocopy bit flags (1-7) are success; clear the exit code seen by callers.
exit 0

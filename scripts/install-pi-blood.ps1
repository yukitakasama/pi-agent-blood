#requires -Version 5.1
<#
.SYNOPSIS
Check the Blood build environment, build pi-blood when an entry point exists,
install the pi-blood launcher and sync Pi's config/plugins into pi-blood's
separate data directory.

.DESCRIPTION
Steps:
  1. Verify the Blood compiler (and Clang for AOT checks when present).
  2. Run blood check, blood lint and blood test --engine vm (and AOT tests
     when clang is available) from the repository root.
  3. If a Blood CLI entry exists, build it with blood build --release and
     install it as pi-blood.exe. No entry point exists until the coding-agent
     CLI is ported, so this step reports and continues.
  4. Install scripts\pi-blood.cmd (sets PI_CODING_AGENT_DIR to the separate
     data directory) into the install dir and ensure it is on the user PATH.
  5. Sync the original Pi config and plugins (~/.pi/agent) into
     ~/.pi-blood/agent via scripts/sync-pi-config.ps1.

.EXAMPLE
pwsh -NoProfile -File scripts/install-pi-blood.ps1
pwsh -NoProfile -File scripts/install-pi-blood.ps1 -SkipSync
#>
param(
    [string]$Entry = "",
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA "pi-blood"),
    [switch]$SkipChecks,
    [switch]$SkipSync,
    [switch]$NoPath
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Push-Location $repoRoot
try {
    # 1. Toolchain
    $blood = Get-Command blood -ErrorAction SilentlyContinue
    if (-not $blood) { throw "blood not found on PATH; install Blood 0.0.25 first." }
    $bloodVersion = (& blood --version 2>&1 | Select-Object -First 1 | Out-String).Trim()
    Write-Host "pi-blood: compiler: $bloodVersion"
    $clang = Get-Command clang -ErrorAction SilentlyContinue
    if ($clang) {
        Write-Host "pi-blood: clang: $(& clang --version 2>&1 | Select-Object -First 1)"
    } else {
        Write-Host "pi-blood: clang not found; AOT/release tests will be skipped locally (CI runs them)."
    }
    $node = Get-Command node -ErrorAction SilentlyContinue
    if ($node) { Write-Host "pi-blood: node: $(& node --version)" }

    # 2. Checks
    if (-not $SkipChecks) {
        Write-Host "pi-blood: running blood check / lint / test --engine vm"
        & blood check;  if ($LASTEXITCODE -ne 0) { throw "blood check failed ($LASTEXITCODE)" }
        & blood lint;   if ($LASTEXITCODE -ne 0) { throw "blood lint failed ($LASTEXITCODE)" }
        & blood test --engine vm; if ($LASTEXITCODE -ne 0) { throw "blood test --engine vm failed ($LASTEXITCODE)" }
        if ($clang) {
            & blood test; if ($LASTEXITCODE -ne 0) { throw "blood test (AOT) failed ($LASTEXITCODE)" }
            & blood test --release; if ($LASTEXITCODE -ne 0) { throw "blood test --release failed ($LASTEXITCODE)" }
        }
    }

    # 3. Build + install binary when an entry point exists
    $binDir = Join-Path $InstallDir "bin"
    New-Item -ItemType Directory -Force -Path $binDir | Out-Null
    if (-not $Entry) {
        $defaultEntry = "packages/coding-agent/src/cli/main.blood"
        if (Test-Path -LiteralPath (Join-Path $repoRoot $defaultEntry)) { $Entry = $defaultEntry }
    }
    if ($Entry) {
        $entryPath = if (Test-Path -LiteralPath $Entry) { $Entry } else { Join-Path $repoRoot $Entry }
        if (-not (Test-Path -LiteralPath $entryPath)) { throw "entry not found: $Entry" }
        $outExe = Join-Path $binDir "pi-blood.exe"
        Write-Host "pi-blood: building $Entry -> $outExe"
        & blood build $entryPath --release -o $outExe
        if ($LASTEXITCODE -ne 0) { throw "blood build failed ($LASTEXITCODE)" }
        Write-Host "pi-blood: installed $outExe"
    } else {
        Write-Host "pi-blood: no Blood CLI entry yet (packages/coding-agent/src/cli/main.blood); skipping binary build."
    }

    # 4. Launcher
    $launcherSrc = Join-Path $PSScriptRoot "pi-blood.cmd"
    $launcherDst = Join-Path $binDir "pi-blood.cmd"
    Copy-Item -LiteralPath $launcherSrc -Destination $launcherDst -Force
    # The launcher expects pi-blood.exe next to it; also install a copy in a
    # repo build output location when present.
    Write-Host "pi-blood: launcher installed at $launcherDst"
    if (-not $NoPath) {
        $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
        if (-not $userPath) { $userPath = "" }
        $parts = $userPath -split ";"
        if ($parts -notcontains $binDir) {
            $newPath = if ($userPath) { ($userPath.TrimEnd(';')) + ";" + $binDir } else { $binDir }
            [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
            $env:Path = $env:Path + ";" + $binDir
            Write-Host "pi-blood: added $binDir to user PATH (open a new terminal to use 'pi-blood')"
        } else {
            Write-Host "pi-blood: $binDir is already on user PATH"
        }
    }

    # 5. Sync Pi config and plugins
    if (-not $SkipSync) {
        & (Join-Path $PSScriptRoot "sync-pi-config.ps1")
        if ($LASTEXITCODE -ne 0) { throw "sync-pi-config failed ($LASTEXITCODE)" }
    }

    $dataDir = Join-Path $env:USERPROFILE ".pi-blood\agent"
    Write-Host ""
    Write-Host "pi-blood: ready"
    Write-Host "  launcher:   pi-blood (or $launcherDst)"
    Write-Host "  data dir:   $dataDir  (PI_CODING_AGENT_DIR)"
    Write-Host "  pi config:  $(Join-Path $env:USERPROFILE '.pi\agent')  (read-only source for sync)"
    Write-Host "  checks:     pwsh -NoProfile -File scripts\install-pi-blood.ps1 -SkipSync"
} finally {
    Pop-Location
}

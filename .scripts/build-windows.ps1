[CmdletBinding()]
param(
    [switch]$SkipDependencyInstall
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-RequiredCommand {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Name
    )

    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if (-not $command) {
        throw "Required command '$Name' was not found. Install it and ensure it is available on PATH."
    }

    return $command.Source
}

function Invoke-CommandChecked {
    param(
        [Parameter(Mandatory = $true)]
        [string]$FilePath,
        [Parameter(Mandatory = $true)]
        [string[]]$Arguments
    )

    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "'$FilePath $($Arguments -join ' ')' failed with exit code $LASTEXITCODE."
    }
}

$npm = Get-RequiredCommand 'npm.cmd'
[void](Get-RequiredCommand 'cargo.exe')
[void](Get-RequiredCommand 'rustc.exe')

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location $repoRoot
try {
    if (-not $SkipDependencyInstall) {
        Write-Host 'Installing npm dependencies...'
        Invoke-CommandChecked $npm @('ci')
    }

    Write-Host 'Building the Windows NSIS and MSI installers...'
    Invoke-CommandChecked $npm @('run', 'build:windows')

    $nsisDirectory = Join-Path $repoRoot 'src-tauri\target\release\bundle\nsis'
    $msiDirectory = Join-Path $repoRoot 'src-tauri\target\release\bundle\msi'
    $nsisInstallers = @(Get-ChildItem $nsisDirectory -Filter '*.exe' -File -ErrorAction SilentlyContinue)
    $msiInstallers = @(Get-ChildItem $msiDirectory -Filter '*.msi' -File -ErrorAction SilentlyContinue)

    if ($nsisInstallers.Count -eq 0 -or $msiInstallers.Count -eq 0) {
        throw 'The build completed without producing both the NSIS and MSI installers.'
    }

    Write-Host ''
    Write-Host 'Windows installers:'
    @($nsisInstallers + $msiInstallers) | ForEach-Object {
        Write-Host "  $($_.FullName)"
    }
}
finally {
    Pop-Location
}

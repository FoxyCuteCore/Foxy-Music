[CmdletBinding()]
param(
    [switch]$SkipDependencyInstall,
    [switch]$StopDevServers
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

    Write-Host "> $([IO.Path]::GetFileName($FilePath)) $($Arguments -join ' ')" -ForegroundColor DarkGray

    # Windows PowerShell 5.1 turns native stderr output into terminating errors under 'Stop'
    # when the output is redirected. Only the exit code decides success here.
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $FilePath @Arguments
    }
    finally {
        $ErrorActionPreference = $previousPreference
    }

    if ($LASTEXITCODE -ne 0) {
        throw "'$FilePath $($Arguments -join ' ')' failed with exit code $LASTEXITCODE."
    }
}

function Write-Step {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Message
    )

    Write-Host ''
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Format-Duration {
    param(
        [Parameter(Mandatory = $true)]
        [TimeSpan]$Duration
    )

    return '{0}m {1:00}s' -f [int][math]::Floor($Duration.TotalMinutes), $Duration.Seconds
}

function Format-FileSize {
    param(
        [Parameter(Mandatory = $true)]
        [long]$Bytes
    )

    if ($Bytes -ge 1MB) {
        return '{0:N1} MB' -f ($Bytes / 1MB)
    }

    return '{0:N0} KB' -f ($Bytes / 1KB)
}

function Get-ProcessesUsingPath {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path
    )

    $prefix = $Path.TrimEnd('\') + '\'
    foreach ($process in Get-Process) {
        try {
            if ($process.Id -eq $PID) {
                continue
            }

            $loadedFromPath = @($process.Modules | Where-Object {
                    $_.FileName.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
                })
            if ($loadedFromPath.Count -gt 0) {
                [pscustomobject]@{ Id = $process.Id; Name = $process.ProcessName }
            }
        }
        catch {
            # Protected, exiting and architecture-mismatched processes cannot be inspected.
            continue
        }
        finally {
            # Open handles would keep a process we stop later listed as running.
            $process.Dispose()
        }
    }
}

function Test-ProcessRunning {
    param(
        [Parameter(Mandatory = $true)]
        [int]$Id
    )

    $process = Get-Process -Id $Id -ErrorAction SilentlyContinue
    if (-not $process) {
        return $false
    }

    try {
        return -not $process.HasExited
    }
    catch {
        return $true
    }
    finally {
        $process.Dispose()
    }
}

function Assert-PathNotInUse {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path,
        [Parameter(Mandatory = $true)]
        [string]$Message,
        [switch]$AutoStop
    )

    $holders = @(Get-ProcessesUsingPath $Path)
    if ($holders.Count -eq 0) {
        return
    }

    Write-Host $Message -ForegroundColor Yellow
    foreach ($holder in $holders) {
        Write-Host ('  PID {0,-7} {1}' -f $holder.Id, $holder.Name)
    }

    if (-not $AutoStop) {
        $canPrompt = [Environment]::UserInteractive -and -not [Console]::IsInputRedirected
        if (-not $canPrompt) {
            throw 'Close those processes (for example a running dev or preview server) and run the script again, or pass -StopDevServers to stop them automatically.'
        }

        $answer = Read-Host 'Stop them and continue? [y/N]'
        if ($answer -notmatch '^\s*y(es)?\s*$') {
            throw 'Close those processes and run the script again.'
        }
    }

    foreach ($holder in $holders) {
        Write-Host "Stopping PID $($holder.Id) ($($holder.Name))..."
        try {
            Stop-Process -Id $holder.Id -ErrorAction Stop
        }
        catch {
            if (Test-ProcessRunning $holder.Id) {
                throw "Could not stop PID $($holder.Id) ($($holder.Name)): $($_.Exception.Message) Try again from an elevated prompt."
            }
        }

        Wait-Process -Id $holder.Id -Timeout 15 -ErrorAction SilentlyContinue
        if (Test-ProcessRunning $holder.Id) {
            throw "PID $($holder.Id) ($($holder.Name)) is still running after being stopped."
        }
    }
}

function Test-NpmDependenciesCurrent {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Npm
    )

    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = @(& $Npm 'install' '--dry-run' '--no-save' '--no-audit' '--no-fund' '--include=dev' '--json' 2>$null)
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousPreference
    }

    if ($exitCode -ne 0) {
        return $false
    }

    try {
        # --dry-run prints a human readable change list before the JSON summary.
        $lines = @($output | ForEach-Object { "$_" })
        $jsonStart = [Array]::IndexOf($lines, '{')
        if ($jsonStart -lt 0) {
            return $false
        }

        $summary = ($lines[$jsonStart..($lines.Count - 1)] -join "`n") | ConvertFrom-Json
        return (($summary.added + $summary.removed + $summary.changed) -eq 0)
    }
    catch {
        return $false
    }
}

function Get-NewArtifacts {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Directory,
        [Parameter(Mandatory = $true)]
        [string]$Filter,
        [Parameter(Mandatory = $true)]
        [datetime]$Since
    )

    # Ignore installers left over from earlier builds.
    Get-ChildItem -LiteralPath $Directory -Filter $Filter -File -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -ge $Since }
}

function Get-SignatureStatus {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path
    )

    # Only informational: a missing Security module must not fail a finished build.
    try {
        return [string](Get-AuthenticodeSignature -LiteralPath $Path -ErrorAction Stop).Status
    }
    catch {
        return 'Unknown'
    }
}

function Write-Installer {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Label,
        [Parameter(Mandatory = $true)]
        [IO.FileInfo]$File
    )

    $signature = Get-SignatureStatus $File.FullName
    Write-Host ('  {0}: {1}' -f $Label, $File.FullName)
    Write-Host ('      {0}, signature: {1}' -f (Format-FileSize $File.Length), $signature)
    return ($signature -eq 'Valid')
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$releaseDirectory = Join-Path $repoRoot 'src-tauri\target\release'
$bundleDirectory = Join-Path $releaseDirectory 'bundle'
$storeConfig = 'src-tauri\tauri.microsoftstore.conf.json'
$timer = [Diagnostics.Stopwatch]::StartNew()
$originalCi = $env:CI
$exitCode = 0

Push-Location $repoRoot
try {
    if ([Environment]::OSVersion.Platform -ne 'Win32NT') {
        throw 'This script builds the Windows installers and must be run on Windows.'
    }

    # The Tauri CLI reads CI as a boolean and rejects other values such as CI=1.
    if ($env:CI -and $env:CI -cne 'true' -and $env:CI -cne 'false') {
        $env:CI = 'true'
    }

    Write-Step '[1/5] Checking prerequisites'
    $npm = Get-RequiredCommand 'npm.cmd'
    [void](Get-RequiredCommand 'cargo.exe')
    [void](Get-RequiredCommand 'rustc.exe')

    # WiX (light.exe) runs VBScript while building the MSI.
    if (-not (Test-Path -LiteralPath (Join-Path $env:windir 'System32\vbscript.dll'))) {
        throw 'The optional Windows feature VBSCRIPT is missing, but the WiX toolset that builds the MSI needs it. Enable it under Settings > Apps > Optional features > More Windows features > VBSCRIPT, or run this from an elevated prompt: DISM /Online /Add-Capability /CapabilityName:VBSCRIPT~~~~'
    }
    Write-Host 'npm, cargo, rustc and VBSCRIPT are available.'

    Write-Step '[2/5] Preparing npm dependencies'
    if ($SkipDependencyInstall) {
        if (-not (Test-Path -LiteralPath (Join-Path $repoRoot 'node_modules\.bin\tauri.cmd'))) {
            throw 'npm dependencies are not installed (node_modules\.bin\tauri.cmd is missing). Run the script without -SkipDependencyInstall.'
        }

        Write-Host 'Skipped (-SkipDependencyInstall).'
    }
    elseif (Test-NpmDependenciesCurrent $npm) {
        Write-Host 'node_modules already matches package-lock.json; skipping npm ci.'
    }
    else {
        Assert-PathNotInUse -AutoStop:$StopDevServers `
            -Path (Join-Path $repoRoot 'node_modules') `
            -Message 'These processes have files in node_modules open, which makes npm ci fail with EPERM and leaves node_modules half deleted:'

        try {
            Invoke-CommandChecked $npm @('ci', '--include=dev')
        }
        catch {
            throw "$($_.Exception.Message) If the output above mentions EPERM or EBUSY, a running process (such as a dev server) is locking files in node_modules; close it and run the script again."
        }
    }

    Write-Step '[3/5] Compiling the release app (tauri build --no-bundle)'
    Assert-PathNotInUse -AutoStop:$StopDevServers `
        -Path $releaseDirectory `
        -Message 'These processes are running from src-tauri\target\release, which blocks the final link step:'
    Invoke-CommandChecked $npm @('run', 'tauri', '--', 'build', '--no-bundle')

    Write-Step '[4/5] Bundling the MSI installer'
    $startedAt = Get-Date
    Invoke-CommandChecked $npm @('run', 'tauri', '--', 'bundle', '--bundles', 'msi')
    $msiInstallers = @(Get-NewArtifacts (Join-Path $bundleDirectory 'msi') '*.msi' $startedAt)
    if ($msiInstallers.Count -eq 0) {
        throw 'The MSI bundle step finished without producing an .msi file.'
    }

    Write-Step '[5/5] Bundling the Microsoft Store installer (offline WebView2 runtime)'
    $startedAt = Get-Date
    Invoke-CommandChecked $npm @('run', 'tauri', '--', 'bundle', '--bundles', 'nsis', '--config', $storeConfig)
    $nsisInstallers = @(Get-NewArtifacts (Join-Path $bundleDirectory 'nsis') '*-setup.exe' $startedAt)
    if ($nsisInstallers.Count -eq 0) {
        throw 'The Microsoft Store bundle step finished without producing a -setup.exe installer.'
    }

    # The online NSIS installer from 'npm run build:windows' has the same file name, so keep the Store one apart.
    $storeDirectory = Join-Path $bundleDirectory 'microsoft-store'
    [void](New-Item -ItemType Directory -Path $storeDirectory -Force)
    $storeInstallers = @(foreach ($installer in $nsisInstallers) {
            $destination = Join-Path $storeDirectory ($installer.Name -replace '-setup\.exe$', '-store-setup.exe')
            Move-Item -LiteralPath $installer.FullName -Destination $destination -Force
            Get-Item -LiteralPath $destination
        })

    $timer.Stop()
    Write-Host ''
    Write-Host "Build finished in $(Format-Duration $timer.Elapsed)." -ForegroundColor Green
    Write-Host ''
    Write-Host 'Windows installers:'
    $allSigned = $true
    foreach ($installer in $msiInstallers) {
        $allSigned = (Write-Installer 'MSI' $installer) -and $allSigned
    }
    foreach ($installer in $storeInstallers) {
        $allSigned = (Write-Installer 'Microsoft Store' $installer) -and $allSigned
    }

    Write-Host ''
    Write-Host 'Silent install switches for the Store listing: /S for the .exe, /quiet for the .msi.'
    if (-not $allSigned) {
        Write-Host 'Warning: the installers are not code signed. The Microsoft Store only accepts signed installers; see "Building installers" in README.md.' -ForegroundColor Yellow
    }
}
catch {
    Write-Host ''
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Verbose $_.ScriptStackTrace
    $exitCode = 1
}
finally {
    $env:CI = $originalCi
    Pop-Location
}

if ($exitCode -ne 0) {
    exit $exitCode
}

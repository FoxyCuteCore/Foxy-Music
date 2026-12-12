[CmdletBinding()]
param(
    [ValidateSet('aarch64', 'armv7', 'i686', 'x86_64')]
    [string]$Target,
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
$rustup = Get-RequiredCommand 'rustup.exe'
[void](Get-RequiredCommand 'cargo.exe')

if (-not $env:ANDROID_HOME -and $env:ANDROID_SDK_ROOT) {
    $env:ANDROID_HOME = $env:ANDROID_SDK_ROOT
}
if (-not $env:ANDROID_HOME -or -not (Test-Path $env:ANDROID_HOME -PathType Container)) {
    throw 'ANDROID_HOME is not set to a valid Android SDK directory. Install the Android SDK and set ANDROID_HOME.'
}
if (-not $env:NDK_HOME -or -not (Test-Path $env:NDK_HOME -PathType Container)) {
    throw 'NDK_HOME is not set to a valid Android NDK directory. Set it to an installed NDK under ANDROID_HOME\ndk.'
}
if (-not $env:JAVA_HOME -and -not (Get-Command 'java.exe' -ErrorAction SilentlyContinue)) {
    throw 'Java was not found. Install JDK 17 and either add it to PATH or set JAVA_HOME.'
}
if ($env:JAVA_HOME -and -not (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe') -PathType Leaf)) {
    throw 'JAVA_HOME does not point to a valid JDK directory.'
}

$rustTargets = @{
    'aarch64' = 'aarch64-linux-android'
    'armv7'   = 'armv7-linux-androideabi'
    'i686'    = 'i686-linux-android'
    'x86_64'  = 'x86_64-linux-android'
}
$selectedTargets = if ($Target) {
    @($rustTargets[$Target])
}
else {
    @($rustTargets.Values)
}
$installedTargets = @(& $rustup 'target' 'list' '--installed')
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to list installed Rust targets.'
}
$missingTargets = @($selectedTargets | Where-Object { $_ -notin $installedTargets })
if ($missingTargets.Count -gt 0) {
    throw "Missing Rust Android targets: $($missingTargets -join ', '). Install them with: rustup target add $($missingTargets -join ' ')"
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location $repoRoot
try {
    if (-not $SkipDependencyInstall) {
        Write-Host 'Installing npm dependencies...'
        Invoke-CommandChecked $npm @('ci')
    }

    $buildArguments = @('run', 'build:android')
    if ($Target) {
        $buildArguments += @('--', '--target', $Target)
    }

    Write-Host 'Building the Android release APK...'
    Invoke-CommandChecked $npm $buildArguments

    $apkDirectory = Join-Path $repoRoot 'src-tauri\gen\android\app\build\outputs\apk'
    $apkFiles = @(Get-ChildItem $apkDirectory -Filter '*.apk' -File -Recurse -ErrorAction SilentlyContinue)
    if ($apkFiles.Count -eq 0) {
        throw 'The build completed without producing an APK.'
    }

    $keystoreProperties = Join-Path $repoRoot 'src-tauri\gen\android\keystore.properties'
    if (-not (Test-Path $keystoreProperties -PathType Leaf)) {
        Write-Warning 'No keystore.properties was found; the release APK may be unsigned.'
    }

    Write-Host ''
    Write-Host 'Android APK files:'
    $apkFiles | ForEach-Object {
        Write-Host "  $($_.FullName)"
    }
}
finally {
    Pop-Location
}

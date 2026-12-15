[CmdletBinding()]
param(
    [ValidateSet('aarch64', 'armv7', 'i686', 'x86_64')]
    [string]$Target,
    [switch]$SkipDependencyInstall,
    [switch]$AppBundle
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
if (-not $env:ANDROID_HOME -and $env:LOCALAPPDATA) {
    $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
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
if ($AppBundle) {
    if ($Target -in @('armv7', 'i686')) {
        throw 'Play Store bundles require 64-bit support. Omit -Target to build all ABIs, or select aarch64 or x86_64.'
    }

    $projectSigningFile = Join-Path $repoRoot 'src-tauri\gen\android\keystore.properties'
    $userSigningFile = Join-Path $HOME '.android\foxy-music\keystore.properties'
    if (-not (Test-Path -LiteralPath $projectSigningFile -PathType Leaf) -and
        -not (Test-Path -LiteralPath $userSigningFile -PathType Leaf)) {
        throw 'Play Store bundles must be signed. Restore your signing files or run .\.scripts\setup-android-signing.ps1 for a new app only.'
    }

    $javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "$env:ProgramFiles\Android\Android Studio\jbr" }
    $jarsigner = Join-Path $javaHome 'bin\jarsigner.exe'
    if (-not (Test-Path -LiteralPath $jarsigner -PathType Leaf)) {
        $jarsigner = Get-RequiredCommand 'jarsigner.exe'
    }
}

$previousCI = $env:CI
Push-Location $repoRoot
try {
    # Tauri accepts only true/false, while CI environments commonly set CI=1.
    if ($env:CI -and $env:CI -cnotin @('true', 'false')) {
        $env:CI = 'true'
    }

    if (-not $SkipDependencyInstall) {
        Write-Host 'Installing npm dependencies...'
        Invoke-CommandChecked $npm @('install', '--include=dev', '--no-save')
    }

    $buildArguments = if ($AppBundle) {
        @('run', 'tauri', '--', 'android', 'build', '--aab')
    }
    else {
        @('run', 'build:android')
    }
    if ($Target) {
        if (-not $AppBundle) {
            $buildArguments += '--'
        }
        $buildArguments += @('--target', $Target)
    }

    $format = if ($AppBundle) { 'AAB' } else { 'APK' }
    Write-Host "Building the Android release $format..."
    Invoke-CommandChecked $npm $buildArguments

    if ($AppBundle) {
        $bundleDirectory = Join-Path $repoRoot 'src-tauri\gen\android\app\build\outputs\bundle\universalRelease'
        $bundleFiles = @(Get-ChildItem $bundleDirectory -Filter '*.aab' -File)
        if ($bundleFiles.Count -eq 0) {
            throw 'The build completed without producing an AAB.'
        }

        foreach ($bundle in $bundleFiles) {
            # Android upload certificates are normally self-signed, so do not require a trusted CA.
            $verification = @(& $jarsigner '-J-Duser.language=en' '-J-Duser.country=US' '-verify' '-strict' $bundle.FullName)
            $verificationExit = $LASTEXITCODE
            $verification | ForEach-Object { Write-Host $_ }
            if ($verificationExit -notin @(0, 4) -or
                -not ($verification -match '^jar verified[.,]')) {
                throw "AAB signature verification failed: $($bundle.FullName)"
            }
        }

        Write-Host ''
        Write-Host 'Signed Android app bundles for Play Console:'
        $bundleFiles | ForEach-Object { Write-Host "  $($_.FullName)" }
        return
    }

    $apkDirectory = Join-Path $repoRoot 'src-tauri\gen\android\app\build\outputs\apk\universal\release'
    $apkFiles = @(Get-ChildItem $apkDirectory -Filter '*.apk' -File)
    if ($apkFiles.Count -eq 0) {
        throw 'The build completed without producing an APK.'
    }

    if ($apkFiles.Name -like '*-unsigned.apk') {
        Write-Warning 'Unsigned APK. Restore your signing files or run .\.scripts\setup-android-signing.ps1 for a new app.'
    }

    Write-Host ''
    Write-Host 'Android APK files:'
    $apkFiles | ForEach-Object {
        Write-Host "  $($_.FullName)"
    }
}
finally {
    $env:CI = $previousCI
    Pop-Location
}

[CmdletBinding()]
param(
    # Signing properties to upload. Defaults to the file Gradle signs release builds with.
    [string]$PropertiesFile,
    # GitHub repository as owner/name. Defaults to the repository of this checkout.
    [string]$Repository
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)]
        [string]$FilePath,
        [Parameter(Mandatory = $true)]
        [string[]]$Arguments,
        [string]$InputText
    )

    # Native stderr must not become a terminating error in Windows PowerShell.
    $ErrorActionPreference = 'Continue'
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $output = if ($PSBoundParameters.ContainsKey('InputText')) {
        $InputText | & $FilePath @Arguments 2>&1
    }
    else {
        & $FilePath @Arguments 2>&1
    }
    [pscustomobject]@{
        ExitCode = $LASTEXITCODE
        Output   = @($output | ForEach-Object { "$_" })
    }
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$androidDir = Join-Path $repoRoot 'src-tauri\gen\android'
$projectConfig = Join-Path $androidDir 'keystore.properties'

if (-not $PropertiesFile) {
    $PropertiesFile = if (Test-Path -LiteralPath $projectConfig -PathType Leaf) {
        $projectConfig
    }
    else {
        Join-Path $HOME '.android\foxy-music\keystore.properties'
    }
}
if (-not (Test-Path -LiteralPath $PropertiesFile -PathType Leaf)) {
    throw "Signing properties not found at $PropertiesFile. Restore your signing files, fill in a copy of src-tauri\gen\android\keystore.properties.example, or run .\.scripts\setup-android-signing.ps1 for a new app."
}
$PropertiesFile = (Resolve-Path -LiteralPath $PropertiesFile).Path

$properties = @{}
foreach ($line in Get-Content -LiteralPath $PropertiesFile) {
    $line = $line.TrimStart()
    if ($line -eq '' -or $line.StartsWith('#') -or $line.StartsWith('!')) {
        continue
    }
    if ($line -match '^([^=:\s]+)\s*[=:]?\s*(.*)$') {
        $properties[$Matches[1]] = $Matches[2]
    }
}

function Get-SigningValue {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Name
    )

    $value = $properties[$Name]
    if ([string]::IsNullOrWhiteSpace($value)) {
        throw "Missing $Name in $PropertiesFile."
    }
    # Java properties treat backslashes as escapes, so Gradle would read a different value.
    if ($value.Contains('\')) {
        throw "$Name in $PropertiesFile contains a backslash. Use forward slashes in paths."
    }
    return $value
}

$storeFile = Get-SigningValue 'storeFile'
$storePassword = Get-SigningValue 'storePassword'
$keyAlias = Get-SigningValue 'keyAlias'
$keyPassword = Get-SigningValue 'keyPassword'

# Match app/build.gradle.kts: the project override resolves storeFile from the app module.
$storeBase = if ($PropertiesFile -eq $projectConfig) { Join-Path $androidDir 'app' } else { Split-Path -Parent $PropertiesFile }
if (-not [System.IO.Path]::IsPathRooted($storeFile)) {
    $storeFile = Join-Path $storeBase $storeFile
}
if (-not (Test-Path -LiteralPath $storeFile -PathType Leaf)) {
    throw "Keystore not found at $storeFile (storeFile in $PropertiesFile)."
}

$javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "$env:ProgramFiles\Android\Android Studio\jbr" }
$keytool = Join-Path $javaHome 'bin\keytool.exe'
if (-not (Test-Path -LiteralPath $keytool -PathType Leaf)) {
    $keytool = (Get-Command keytool.exe).Source
}

# Check the values against the keystore so CI doesn't fail later at the Gradle signing step.
$previousStorePassword = $env:FOXY_STORE_PASSWORD
$previousKeyPassword = $env:FOXY_KEY_PASSWORD
try {
    $env:FOXY_STORE_PASSWORD = $storePassword
    $env:FOXY_KEY_PASSWORD = $keyPassword
    $listing = Invoke-Native $keytool @('-list', '-v', '-keystore', $storeFile, '-storepass:env', 'FOXY_STORE_PASSWORD', '-alias', $keyAlias)
    if ($listing.ExitCode -ne 0) {
        throw "keytool could not open alias '$keyAlias' in $storeFile with storePassword:`n$($listing.Output -join "`n")"
    }
    # keytool ignores -keypass for PKCS12 keystores, so unlock the key by signing a throwaway JAR as Gradle would.
    $jarsigner = Join-Path (Split-Path -Parent $keytool) 'jarsigner.exe'
    if (-not (Test-Path -LiteralPath $jarsigner -PathType Leaf)) {
        throw "jarsigner.exe not found next to $keytool. Set JAVA_HOME to a JDK."
    }
    $checkJar = Join-Path ([System.IO.Path]::GetTempPath()) "foxy-signing-check-$([guid]::NewGuid()).jar"
    try {
        Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
        $zip = [System.IO.Compression.ZipFile]::Open($checkJar, 'Create')
        try {
            [void]$zip.CreateEntry('check.txt')
        }
        finally {
            $zip.Dispose()
        }
        $keyCheck = Invoke-Native $jarsigner @('-keystore', $storeFile, '-storepass:env', 'FOXY_STORE_PASSWORD', '-keypass:env', 'FOXY_KEY_PASSWORD', $checkJar, $keyAlias)
        if ($keyCheck.ExitCode -ne 0) {
            throw "keyPassword does not unlock alias '$keyAlias' in ${storeFile}:`n$($keyCheck.Output -join "`n")"
        }
    }
    finally {
        Remove-Item -LiteralPath $checkJar -Force -ErrorAction SilentlyContinue
    }
}
finally {
    $env:FOXY_STORE_PASSWORD = $previousStorePassword
    $env:FOXY_KEY_PASSWORD = $previousKeyPassword
}
$fingerprint = $listing.Output | Where-Object { $_ -match '^\s*SHA256:\s*(\S+)' } | Select-Object -First 1
$fingerprint = if ($fingerprint -match '^\s*SHA256:\s*(\S+)') { $Matches[1] } else { 'unknown' }

$gh = Get-Command gh.exe -ErrorAction SilentlyContinue
$gh = if ($gh) { $gh.Source } else { Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe' }
if (-not (Test-Path -LiteralPath $gh -PathType Leaf)) {
    throw 'GitHub CLI not found. Install it with: winget install --id GitHub.cli -e'
}
if ((Invoke-Native $gh @('auth', 'status', '--hostname', 'github.com')).ExitCode -ne 0) {
    throw 'GitHub CLI is not logged in. Run: gh auth login --web'
}

Push-Location $repoRoot
try {
    if (-not $Repository) {
        $repoView = Invoke-Native $gh @('repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner')
        if ($repoView.ExitCode -ne 0) {
            throw "Unable to determine the GitHub repository. Pass -Repository owner/name.`n$($repoView.Output -join "`n")"
        }
        $Repository = ($repoView.Output -join '').Trim()
    }

    $secrets = [ordered]@{
        ANDROID_KEYSTORE_BASE64   = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($storeFile))
        ANDROID_KEYSTORE_PASSWORD = $storePassword
        ANDROID_KEY_ALIAS         = $keyAlias
        ANDROID_KEY_PASSWORD      = $keyPassword
    }
    Write-Host "Uploading Android signing secrets from $PropertiesFile to $Repository..."
    foreach ($name in $secrets.Keys) {
        # Pass values on stdin so they never appear on a command line.
        $result = Invoke-Native $gh @('secret', 'set', $name, '--repo', $Repository, '--app', 'actions') -InputText $secrets[$name]
        if ($result.ExitCode -ne 0) {
            throw "Failed to set ${name}:`n$($result.Output -join "`n")"
        }
        Write-Host "  Set $name"
    }
}
finally {
    Pop-Location
}

Write-Host "Done. CI release APKs will be signed with the certificate SHA-256 $fingerprint."

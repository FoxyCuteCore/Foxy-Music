[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$projectConfig = Join-Path $PSScriptRoot '..\src-tauri\gen\android\keystore.properties'
$signingDir = Join-Path $HOME '.android\foxy-music'
if (Test-Path -LiteralPath $projectConfig) {
    throw "Project signing is already configured in $projectConfig. Reuse the existing key."
}
if (Test-Path -LiteralPath $signingDir) {
    throw "Refusing to replace $signingDir. Reuse or restore the original signing files."
}

$javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "$env:ProgramFiles\Android\Android Studio\jbr" }
$keytool = Join-Path $javaHome 'bin\keytool.exe'
if (-not (Test-Path -LiteralPath $keytool -PathType Leaf)) {
    $keytool = (Get-Command keytool.exe).Source
}

# Restrict the directory before creating either the key or its passwords.
$directory = New-Item -ItemType Directory -Path $signingDir
$acl = Get-Acl -LiteralPath $directory.FullName
$acl.SetAccessRuleProtection($true, $false)
$acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new(
    [System.Security.Principal.WindowsIdentity]::GetCurrent().User,
    'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow'
))
Set-Acl -LiteralPath $directory.FullName -AclObject $acl

$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$previousPassword = $env:FOXY_NEW_KEY_PASSWORD
try {
    $rng.GetBytes($bytes)
    $env:FOXY_NEW_KEY_PASSWORD = [Convert]::ToBase64String($bytes)
    & $keytool -genkeypair -keystore (Join-Path $signingDir 'release.keystore') `
        -storetype PKCS12 -storepass:env FOXY_NEW_KEY_PASSWORD -alias foxymusic `
        -keyalg RSA -keysize 4096 -validity 10000 -dname 'CN=Foxy Music, O=FoxyCuteCore'
    if ($LASTEXITCODE -ne 0) {
        throw "keytool failed with exit code $LASTEXITCODE. Inspect $signingDir before retrying."
    }

    @(
        'storeFile=release.keystore'
        "storePassword=$env:FOXY_NEW_KEY_PASSWORD"
        'keyAlias=foxymusic'
        "keyPassword=$env:FOXY_NEW_KEY_PASSWORD"
    ) | Set-Content -LiteralPath (Join-Path $signingDir 'keystore.properties') -Encoding Ascii
}
finally {
    $env:FOXY_NEW_KEY_PASSWORD = $previousPassword
    $rng.Dispose()
}

Write-Host "Android release signing configured. Back up both files in $signingDir securely."

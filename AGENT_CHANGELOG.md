# Agent Changelog

Updated: 2026-12-13

## Current State Summary

React owns queue editing and settings; Rust owns the local library. On Android a Media3
service plays the queue independently of Tauri. Windows uses the WebView audio player.

## Stale Information Detected

No conflicting playback instructions remain in the README.

## Timeline

### 2026-12-13 - Windows installer build script (working tree)

**What changed:** `.scripts/build-windows.ps1` compiles once (`tauri build --no-bundle`), then
runs `tauri bundle` for the MSI and for a Microsoft Store NSIS installer. The Store installer
uses `src-tauri/tauri.microsoftstore.conf.json` (offline WebView2, about 290 MB) and ends up in
`bundle/microsoft-store/` as `*-store-setup.exe`. `.scripts/build-windows.bat` launches the
script. It skips `npm ci` when `node_modules` already matches the lockfile and stops or reports
processes that hold files under `node_modules` or `src-tauri/target/release`.

**Why:** A leftover `vite preview` process locked a native `.node` file, so `npm ci` failed
with EPERM and left `node_modules` half deleted. The Store needs an offline, silent and signed
installer, and Tauri 2 cannot produce MSIX.

**Agent impact:** CI still runs `npm run build:windows` (`tauri build`). The Tauri CLI accepts
only `CI=true` or `CI=false`; the script rewrites other values such as `CI=1` while it runs.
The installers are unsigned until `bundle.windows` signing is configured. Windows PowerShell
5.1 started from a PowerShell 7 parent inherits its `PSModulePath` and cannot load
`Microsoft.PowerShell.Security`, so the `.bat` clears `PSModulePath` first.

### 2026-12-13 - CI Android signing (working tree)

**What changed:** CI uses `android-actions/setup-android@v4`. v3 requested the removed SDK
`tools` package, so every Android job failed before signing. `.scripts/set-android-ci-secrets.ps1`
uploads the four `ANDROID_*` secrets from the signing file Gradle uses.

**Agent impact:** `src-tauri/gen/android/keystore.properties.example` is the only tracked
signing file. Keep `keystore.properties`, keystores and Base64 copies out of Git and logs.

### 2026-12-12 - Android playback service (working tree)

**What changed:** `AndroidPlayer` connects through `PlaybackBridge` to a Media3 session.
The service and home screen widget share the `:playback` process, not the activity.

**Why:** Activity destruction must not stop playback or prevent track advancement.

**Agent impact:** Reconnect to the live queue before restoring saved state. Android owns
battery restrictions; read them from the system rather than persisting a toggle.

### 2026-12-12 - Shared queue generation (17b1b7c)

Auto Flow appends tracks in React. Preserve the active item and position when editing
the native playlist so adding upcoming songs does not interrupt playback.

### 2026-12-06 - Tauri desktop and Android app (1ce03cf, 4a7815d)

The React UI and Rust library are shared. Android-specific integration lives in
`src-tauri/gen/android`; avoid editing generated Wry and Tauri activity classes.

## Deprecated Patterns

Since 2026-12-12, do not use WebView timers or HTML audio events to advance the Android
queue. Let Media3 handle transitions and use its events to update the UI.

## Trajectory

Keep library and queue policy shared; isolate platform playback lifecycles.
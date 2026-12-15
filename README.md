# Foxy Music

[Website](https://foxymusic.app/) · [Help](https://foxymusic.app/#help) · [About](https://foxymusic.app/#about) · [Downloads](https://github.com/FoxyCuteCore/Foxy-Music/releases)

A modern, Material 3 music player for **Windows 11** and **Android**, built with
[Tauri 2](https://tauri.app), React and Rust. The same codebase runs on both platforms: the UI is
fully responsive (navigation rail on desktop, bottom navigation bar + drawer on phones) and all
library, tagging, playlist and file-writing logic lives in a shared Rust core.

## Features

- **Local library** – pick your music folder in Settings; Foxy Music scans it, reads the tags
  (ID3v1/v2, Vorbis comments, MP4 atoms, APE, RIFF INFO…) and stores the song info, cover art and
  file path in a SQLite database that powers every page.
  Supported formats: `mp3, flac, m4a, m4b, mp4, aac, alac, ogg, oga, opus, wav, aif(f), wma, ape, wv, mpc, spx, webm, dsf`
  (playback depends on the platform's codecs).
- **Rescan** button in the top bar (incremental) plus a full rescan in Settings; optional scan on startup.
- **Home** with suggested songs, recently added, recently played, most played and albums to explore.
- **Songs**, **Albums**, **Genres** pages with filtering and sorting. Album and genre names are
  stored and shown in Title Case: `indie rock` and `INDIE ROCK` appear as one **Indie Rock**
  genre. Existing libraries update automatically without rescanning or rewriting audio files.
- **Playlists** stored as `.m3u8`/`.m3u` files in the root of the music folder – existing files are
  discovered automatically and can be created, renamed, reordered, edited and deleted from the app.
- **Search** YouTube Music and download songs straight into your library as
  `Music/<Album Artist>/<Album>/<Song>.m4a`, with tags and cover art written automatically.
  Search and audio-stream resolution use [YouTube.js](https://ytjs.dev/); searching the local
  library is available on the same page. Downloads look up the track on Deezer and save its
  album genre in the M4A tags and SQLite. A missing match or an unavailable Deezer API does
  not prevent the download. Completed downloads are added to SQLite automatically;
  songs already in the library show an **Already in library** checkmark instead of a download
  button (click the checkmark to play the local song).
- **Tag editor** – edit title, artist, album artist, album, year, genre, composer, track/disc numbers,
  comment, lyrics and cover art for any format that supports tags. The lookup icon beside
  **Genre** searches Deezer using the current title and artist. A match replaces the genre in
  the editor; choose **Save** to write it to the file and library.
- **Player** – queue, shuffle, repeat, gapless pre-loading, resume on launch, media keys/lock-screen
  controls (Media Session), full-screen Now Playing view. The artist and album shown in the bottom
  player and in Now Playing are links: the artist opens a page listing their songs (tracks credited
  to them plus tracks on their albums) and the album opens its album page. On desktop, the queue
  button at the bottom right of the player opens a right-hand pane that stays docked as you
  browse; press it again to close it. On mobile, open the Queue page from Now Playing or the
  navigation drawer.
- **Android background playback** – music and queued tracks continue in a Media3 foreground
  service when you switch apps, lock the screen or dismiss the player from Recents. Use the
  notification, lock screen or widget to control playback. Reopening Foxy Music reconnects
  to the active session even if **Resume playback** is off.
- **Android home screen widget** – long-press the home screen, open **Widgets** and add
  **Foxy Music player**. Resize it horizontally or vertically. It shows the song, artist and
  album over the cover art, with previous, play/pause and next controls. Tap the artwork to
  open Foxy Music. When no song is selected, tap the widget to choose one.
- **Auto Flow** – choose genres, albums and artists, then select **Start Auto Flow** to replace
  the entire queue and begin playing a matching song. It keeps 10 upcoming songs by default,
  topping up after playback advances or you jump ahead. Artist Spacing defaults
  to 5 intervening songs; Album and Genre Spacing default to 0 (unrestricted). If no song fits
  every rule, the queue stays shorter rather than repeating too soon. Filters and settings
  are saved; **Stop Auto Flow** stops future additions without clearing the queue.
- **Equalizer** – 10-band graphic EQ with presets, a live response curve, preamp and bass boost.
  Android maps the controls to the audio effects and bands available on the device.
- **Appearance** – in **Settings → Appearance**, choose Light, Dark or System. The **Dark theme**
  dropdown offers Blackout, Blueprint, Velvet, Canopy, Ember, Deep Current, Phosphor and Moonstone
  alongside the original Material look. Your preset is used whenever dark mode is active; your
  preset or custom accent colour is saved separately and still colours the controls in every theme.

## Project layout

```
src/                  React + TypeScript UI (shared by desktop and mobile)
  api.ts              typed wrappers around the Rust commands
  audio/              Web Audio equalizer engine and presets
  components/         Material 3 components (player, layout, dialogs, lists…)
  context/            app settings/library state and the audio player
  pages/              Home, Search, Songs, Albums, Genres, Playlists, Auto Flow, Settings
  youtube.ts          YouTube.js Music search and stream resolution
src-tauri/            Rust core
  src/db.rs           SQLite schema and queries
  src/scanner.rs      music folder scanner
  src/tags.rs         tag reading/writing (lofty)
  src/playlists.rs    .m3u/.m3u8 playlist files
  src/youtube.rs      download, tagging and library import
  src/settings.rs     persisted settings
  gen/android/        Android (Gradle) project
.github/workflows/    CI that builds the Windows installers and the Android APK
```

## Website (GitHub Pages)

The public [Foxy Music site](https://foxymusic.app/) lives in [docs](./docs), separate from the
Tauri frontend. Open [docs/index.html](./docs/index.html) locally to preview it; no build is needed.

1. Once the site files are on `main`, open **Settings → Pages → Build and deployment** on GitHub.
   Choose **Deploy from a branch**, select `main` and `/docs`, and save.
2. Set **Custom domain** to `foxymusic.app` (matching [docs/CNAME](./docs/CNAME)).
   At your DNS provider, point the apex domain to GitHub Pages using
   [GitHub's apex-domain DNS instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site#configuring-an-apex-domain).
3. When GitHub's DNS check passes and the certificate is ready, enable **Enforce HTTPS**.
   Future changes to `docs` publish when they reach `main`.

## Development

Requirements: [Node.js 20+](https://nodejs.org), [Rust (stable)](https://rustup.rs) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
npm install
npm run desktop:dev      # run the desktop app
npm test                 # frontend unit tests (Vitest)
cd src-tauri && cargo test  # Rust unit tests
```

Both `npm run desktop:dev` and `npm run android:dev` start Vite on port 1420;
run only one at a time and don't start `npm run dev` first. If Vite reports
**Found another Vite dev process for this project**, stop the previous dev
session with `Ctrl+C` in its terminal. If you used **Windows: Debug Tauri** in
VS Code, use **Tasks: Terminate Task** to stop **Windows: Start frontend**.
Then rerun the desired command. No `--bypass-lock` or cache deletion is needed.

### Android

Install Android Studio (SDK + NDK) and the Rust Android targets. On Windows, Tauri
can use Android Studio's bundled JDK and installed NDK. Set `ANDROID_HOME` if
your SDK is outside `%LOCALAPPDATA%\Android\Sdk`. Connect a USB debugging device
and authorize it, or enable Windows Hypervisor Platform and reboot for emulator use.

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
npm run android:dev      # run on a device/emulator
```

Keep the dev command running while using the debug app. On Windows, with one
device online, it forwards Vite and hot reload through ADB (ports 1420 and 1421).
Use `npm run android:dev -- --host <LAN-IP>` to use Wi-Fi instead.

On first launch Android asks for **All files access** – it's needed to scan, tag and write music,
downloads and playlists in your music folder (default `/storage/emulated/0/Music`).

If playback stops in the background, go to **Settings → Playback → Check battery usage**.
The button checks Android's current restrictions and opens Foxy Music's battery settings if
usage is not unrestricted. Choose **Unrestricted** or allow background usage. On devices without
a direct battery-settings page, it opens **App info** instead; select **Battery** there.
When unrestricted usage is confirmed, the button shows a checked box and **Battery usage
unrestricted** without opening settings. The status also refreshes when you return from Android
Settings. **Open battery settings** remains available to change it manually. This is optional,
can use more battery and does not override a force-stop or device-specific restrictions.

## Building installers

### Windows installers (`.msi` + Microsoft Store `.exe`)

On Windows 10/11 with Node.js, Rust (MSVC) and the VBSCRIPT optional feature (the MSI toolchain
needs it), run the script from PowerShell, or double-click `.scripts\build-windows.bat`:

```powershell
.\.scripts\build-windows.ps1
```

It compiles the app once and bundles two installers in `src-tauri/target/release/bundle/`:

- `msi/Foxy Music_<version>_x64_en-US.msi` is the regular installer. It downloads the WebView2
  runtime if it is missing.
- `microsoft-store/Foxy Music_<version>_x64-store-setup.exe` is the Microsoft Store installer
  (NSIS). It embeds the WebView2 runtime, which makes it about 290 MB, because the Store
  requires an offline installer. Its settings are in `src-tauri/tauri.microsoftstore.conf.json`.

The script skips `npm ci` when `node_modules` already matches `package-lock.json`; pass
`-SkipDependencyInstall` to never reinstall. Windows cannot delete files that a running process
has open, so a dev or preview server using `node_modules` makes `npm ci` fail with `EPERM`. The
script lists those processes and asks before stopping them; pass `-StopDevServers` to stop them
without asking. The `.bat` forwards its arguments to the script and waits for a key press at the
end so a double-clicked window stays open (set `CI=true` to skip the wait, for example when
starting it from PowerShell).

To list the Store installer as an "EXE or MSI app", enter `/S` as its silent install argument
(`/quiet` for the `.msi`). The Store only accepts code-signed installers, so set
`certificateThumbprint`, `digestAlgorithm` and `timestampUrl` (or `signCommand`) under
`bundle.windows` in `src-tauri/tauri.conf.json` before building. The script prints the signature
status of both files. Tauri 2 cannot produce MSIX packages. `npm run build:windows`, which CI
uses, builds the regular NSIS `.exe` and the `.msi` instead.

### Android APK

The Android package name is `com.foxycutecore.music.app`. Android installs it as a
separate app from builds with the previous package name; their private settings and
library database do not carry over. The Windows app identity is unchanged.

If this checkout built the old package, delete its ignored
`src-tauri/gen/android/app/src/main/java/com/foxycutecore/foxymusic/generated/`
directory before rebuilding. Tauri generates the Kotlin bridge under the new package.

**For a new app only**, create a release key once in Windows PowerShell:

```powershell
.\.scripts\setup-android-signing.ps1
```

This creates `release.keystore` and `keystore.properties` in
`%USERPROFILE%\.android\foxy-music`, accessible only to your Windows account.
Back up **both files** securely outside the repository. Gradle reuses them for release
APKs and app bundles, including after a fresh checkout. Debug builds keep the Android
debug key. If the app has already shipped, restore the original key instead: Android
won't accept an update signed with a different key.

To use an existing key, copy `src-tauri/gen/android/keystore.properties.example` to
`src-tauri/gen/android/keystore.properties` (ignored by Git) and fill it in. This overrides
the per-user configuration. Use an absolute path with forward slashes on Windows:

```properties
storeFile=C:/private/release.keystore
storePassword=...
keyAlias=...
keyPassword=...
```

Build the APK from PowerShell after the Android setup above:

```powershell
.\.scripts\build-android.ps1             # all ABIs
.\.scripts\build-android.ps1 -Target aarch64  # just arm64 phones
```

The APK is written to `src-tauri/gen/android/app/build/outputs/apk/universal/release/`.
Without either signing configuration, the APK is unsigned and cannot be installed as-is.
`build-android.ps1` runs `npm install --include=dev --no-save` before building; pass
`-SkipDependencyInstall` to reuse the current `node_modules` installation.

### Android Play Store app bundle (`.aab`)

After the Android and release-signing setup above, double-click
`.scripts\build-android-aab.bat`, or run it from any working directory:

```powershell
.\.scripts\build-android-aab.bat
.\.scripts\build-android-aab.bat -SkipDependencyInstall
```

The launcher reuses `build-android.ps1 -AppBundle` to build a release AAB (not an APK)
with all four ABIs and verify its JAR signature. Signing configuration is required;
it will not report an unsigned bundle as successful. The output is in
`src-tauri/gen/android/app/build/outputs/bundle/universalRelease/`.
Arguments are forwarded to PowerShell; `-Target aarch64` builds only for arm64 phones.
32-bit-only bundles are rejected. Set `CI=true` to skip the launcher's final key press.

Upload the `.aab` to Google Play Console using Play App Signing. For an existing Play
listing, use its registered upload key and keep the same application ID. Increase
`version` in `src-tauri/tauri.conf.json` before each update (Tauri derives Android's
version code from it), or set a higher `bundle.android.versionCode` explicitly.
A signed build does not guarantee Play approval: complete the store listing and
any required permission/policy declarations in Play Console.

### CI

`.github/workflows/build.yml` runs the tests and builds the Windows installers and the Android APK
on every push/PR and uploads them as workflow artifacts. Pushing a `v*` tag also publishes a GitHub
release. For matching local and CI signatures, configure these **GitHub Actions repository secrets**:
`ANDROID_KEYSTORE_BASE64` (Base64 of the binary keystore), `ANDROID_KEYSTORE_PASSWORD`
(`storePassword`), `ANDROID_KEY_ALIAS` (`keyAlias`) and `ANDROID_KEY_PASSWORD` (`keyPassword`).
Tagged releases require all four. Pull requests and unconfigured non-tag builds use a
temporary key, so those APKs cannot update a release installation.

To upload all four from your local signing configuration, install and log in to the
[GitHub CLI](https://cli.github.com/) once, then run the script:

```powershell
winget install --id GitHub.cli -e
gh auth login --web
.\.scripts\set-android-ci-secrets.ps1
```

The script uses the same `keystore.properties` as Gradle (or `-PropertiesFile <path>`), checks
the passwords and alias with `keytool`, and passes the values to `gh` on standard input. Run it
again after replacing the key.

## YouTube downloads

Foxy Music uses [YouTube.js](https://ytjs.dev/) on Windows and Android for YouTube Music search and
audio-stream resolution. The Tauri HTTP plugin routes its allowlisted `youtube.com` requests through
the native backend. Resolved M4A audio is streamed through that same native HTTP transport so the
media request retains YouTube's client identity. Search uses the Music API; audio resolution uses
YouTube.js's supported `VISIONOS` player client with its matching user agent, rather than the
Music client's preview-restricted streams. Audio requests use bounded byte ranges, as in
YouTube.js's downloader; incomplete transfers are rejected before import. If the CDN rejects an
audio URL with HTTP 403, the app discards the partial download, refreshes the YouTube session and
player, and retries once with a newly resolved URL. A second rejection is reported as an error.
The shared Rust core writes the chunks, adds tags and cover art, and imports the song into the SQLite library. No
external downloader executable is required.

YouTube may change its internal APIs, so stream availability can occasionally change. Only download
music you have the right to download.

## License

[GPL-3.0](LICENSE)

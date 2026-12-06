# Foxy Music

A modern, Material 3 music player for **Windows 11** and **Android**, built with
[Tauri 2](https://tauri.app), React and Rust. The same codebase runs on both platforms: the UI is
fully responsive (navigation rail on desktop, bottom navigation bar + drawer on phones) and all
library, tagging, playlist and download logic lives in a shared Rust core.

## Features

- **Local library** – pick your music folder in Settings; Foxy Music scans it, reads the tags
  (ID3v1/v2, Vorbis comments, MP4 atoms, APE, RIFF INFO…) and stores the song info, cover art and
  file path in a SQLite database that powers every page.
  Supported formats: `mp3, flac, m4a, m4b, mp4, aac, alac, ogg, oga, opus, wav, aif(f), wma, ape, wv, mpc, spx, webm, dsf`
  (playback depends on the platform webview's codecs).
- **Rescan** button in the top bar (incremental) plus a full rescan in Settings; optional scan on startup.
- **Home** with suggested songs, recently added, recently played, most played and albums to explore.
- **Songs**, **Albums**, **Genres** pages with filtering and sorting.
- **Playlists** stored as `.m3u8`/`.m3u` files in the root of the music folder – existing files are
  discovered automatically and can be created, renamed, reordered, edited and deleted from the app.
- **Search** YouTube Music and download songs straight into your library as
  `Music/<Album Artist>/<Album>/<Song>.m4a`, with tags and cover art written automatically.
  Searching the local library is available on the same page.
- **Tag editor** – edit title, artist, album artist, album, year, genre, composer, track/disc numbers,
  comment, lyrics and cover art
  for any format that supports tags.
- **Player** – queue, shuffle, repeat, gapless pre-loading, resume on launch, media keys/lock-screen
  controls (Media Session), full-screen Now Playing view.
- **Equalizer** – 10-band graphic EQ with presets, a live response curve, preamp and bass boost.
- **Material 3** dynamic colour theme (light/dark/system + accent colour) with Material icons (rounded/outlined).

## Project layout

```
src/                  React + TypeScript UI (shared by desktop and mobile)
  api.ts              typed wrappers around the Rust commands
  audio/              Web Audio equalizer engine and presets
  components/         Material 3 components (player, layout, dialogs, lists…)
  context/            app settings/library state and the audio player
  pages/              Home, Search, Songs, Albums, Genres, Playlists, Settings
src-tauri/            Rust core
  src/db.rs           SQLite schema and queries
  src/scanner.rs      music folder scanner
  src/tags.rs         tag reading/writing (lofty)
  src/playlists.rs    .m3u/.m3u8 playlist files
  src/youtube.rs      YouTube Music search and downloads
  src/settings.rs     persisted settings
  gen/android/        Android (Gradle) project
.github/workflows/    CI that builds the Windows installers and the Android APK
```

## Development

Requirements: [Node.js 20+](https://nodejs.org), [Rust (stable)](https://rustup.rs) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
npm install
npm run desktop:dev      # run the desktop app
npm test                 # frontend unit tests (Vitest)
cd src-tauri && cargo test  # Rust unit tests
```

### Android

Install Android Studio (SDK + NDK), JDK 17 and the Rust Android targets:

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
export ANDROID_HOME=$HOME/Android/Sdk
export NDK_HOME=$ANDROID_HOME/ndk/<version>
npm run android:dev      # run on a device/emulator
```

On first launch Android asks for **All files access** – it's needed to scan, tag and write music,
downloads and playlists in your music folder (default `/storage/emulated/0/Music`).

## Building installers

### Windows installer (NSIS `.exe` + `.msi`)

On Windows 10/11:

```powershell
npm ci
npm run build:windows
```

Installers are written to `src-tauri/target/release/bundle/nsis/` and `.../bundle/msi/`.
The installer downloads the WebView2 runtime if it is missing.

### Android APK

```bash
npm ci
npm run build:android                 # all ABIs
npm run build:android -- --target aarch64   # just arm64 phones
```

The APK is written to `src-tauri/gen/android/app/build/outputs/apk/`. To sign release builds,
create `src-tauri/gen/android/keystore.properties` (ignored by git):

```properties
storeFile=/absolute/path/to/release.jks
storePassword=...
keyAlias=...
keyPassword=...
```

Without it, the release APK is unsigned and must be signed with `apksigner` before installing.

### CI

`.github/workflows/build.yml` runs the tests and builds the Windows installers and the Android APK
on every push/PR and uploads them as workflow artifacts. Pushing a `v*` tag also publishes a GitHub
release. To sign the APK with your own key, add the repository secrets `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`; otherwise CI signs it
with a throwaway key.

## YouTube downloads

Downloads use [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) when it is installed (on `PATH` or set in
Settings → Downloads), which is the most reliable option on desktop. Otherwise a built-in downloader
is used (always on Android). YouTube changes its internal APIs often, so the built-in downloader may
occasionally break. Only download music you have the right to download.

## License

[GPL-3.0](LICENSE)

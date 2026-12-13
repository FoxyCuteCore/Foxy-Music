# Agent Changelog

Updated: 2026-12-12

## Current State Summary

React owns queue editing and settings; Rust owns the local library. On Android a Media3
service plays the queue independently of Tauri. Windows uses the WebView audio player.

## Stale Information Detected

No conflicting playback instructions remain in the README.

## Timeline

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
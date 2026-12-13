//! Tauri commands exposed to the (shared desktop + mobile) frontend.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::{self, Album, Genre, HomeData, Song, SongQuery};
use crate::deezer;
use crate::error::{AppError, AppResult};
use crate::playlists::{self, PlaylistInfo, PlaylistTrack};
use crate::scanner::{self, ScanSummary};
use crate::settings::{self, Settings};
use crate::tags::{self, CoverUpdate, EditableTags, TagInfo};
use crate::youtube::{self, AudioStream, PendingDownload, YtTrack};

pub struct AppState {
    pub db: Mutex<Connection>,
    pub db_path: PathBuf,
    pub settings: Mutex<Settings>,
    pub settings_path: PathBuf,
    pub covers_dir: PathBuf,
    pub http: reqwest::Client,
    pub scanning: AtomicBool,
    pub youtube_downloads: Mutex<HashMap<String, PendingDownload>>,
    pub youtube_download_sequence: AtomicU64,
}

impl AppState {
    fn settings(&self) -> Settings {
        self.settings.lock().map(|s| s.clone()).unwrap_or_default()
    }

    fn with_db<T>(&self, f: impl FnOnce(&Connection) -> AppResult<T>) -> AppResult<T> {
        let conn = self
            .db
            .lock()
            .map_err(|_| AppError::msg("Database is unavailable"))?;
        f(&conn)
    }

    fn music_root(&self) -> AppResult<PathBuf> {
        self.settings()
            .music_folder_path()
            .filter(|p| p.is_dir())
            .ok_or_else(|| AppError::msg("Select a music folder in Settings first"))
    }
}

/// Allows the webview to load audio and artwork from the music folder through the asset protocol.
pub fn allow_asset_dir(app: &AppHandle, dir: &Path) {
    if let Err(e) = app.asset_protocol_scope().allow_directory(dir, true) {
        log::warn!("Unable to allow asset access to {}: {e}", dir.display());
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub platform: String,
    pub is_mobile: bool,
    pub default_music_folder: Option<String>,
}

#[tauri::command]
pub async fn get_app_info(app: AppHandle) -> AppResult<AppInfo> {
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS.to_string(),
        is_mobile: cfg!(mobile),
        default_music_folder: if cfg!(target_os = "android") {
            Some("/storage/emulated/0/Music".into())
        } else {
            app.path()
                .audio_dir()
                .ok()
                .map(|p| p.to_string_lossy().into_owned())
        },
    })
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> AppResult<Settings> {
    Ok(state.settings())
}

fn store_settings(app: &AppHandle, state: &AppState, new: Settings) -> AppResult<Settings> {
    let new = new.sanitized();
    settings::save(&state.settings_path, &new)?;
    if let Some(folder) = new.music_folder_path() {
        allow_asset_dir(app, &folder);
    }
    *state
        .settings
        .lock()
        .map_err(|_| AppError::msg("Settings are unavailable"))? = new.clone();
    Ok(new)
}

#[tauri::command]
pub async fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: Settings,
) -> AppResult<Settings> {
    store_settings(&app, &state, settings)
}

#[tauri::command]
pub async fn set_music_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> AppResult<Settings> {
    let folder = settings::normalize_folder(&path);
    let folder_path = PathBuf::from(&folder);
    if !folder_path.is_dir() {
        return Err(AppError::msg(format!(
            "'{folder}' is not an accessible folder. Check storage permissions."
        )));
    }
    let mut s = state.settings();
    s.music_folder = Some(folder);
    store_settings(&app, &state, s)
}

#[tauri::command]
pub async fn scan_library(
    app: AppHandle,
    state: State<'_, AppState>,
    full: Option<bool>,
) -> AppResult<ScanSummary> {
    let root = state.music_root()?;
    if state.scanning.swap(true, Ordering::SeqCst) {
        return Err(AppError::msg("A scan is already running"));
    }
    let db_path = state.db_path.clone();
    let covers = state.covers_dir.clone();
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut conn = db::open(&db_path)?;
        scanner::scan(&mut conn, &root, &covers, full.unwrap_or(false), |p| {
            let _ = handle.emit("scan-progress", p);
        })
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))
    .and_then(|r| r);
    state.scanning.store(false, Ordering::SeqCst);
    if let Ok(summary) = &result {
        let _ = app.emit("library-changed", summary);
    }
    result
}

#[tauri::command]
pub async fn get_songs(state: State<'_, AppState>, query: Option<SongQuery>) -> AppResult<Vec<Song>> {
    state.with_db(|c| db::get_songs(c, &query.unwrap_or_default()))
}

#[tauri::command]
pub async fn get_song(state: State<'_, AppState>, id: i64) -> AppResult<Option<Song>> {
    state.with_db(|c| db::get_song(c, id))
}

#[tauri::command]
pub async fn get_albums(state: State<'_, AppState>, search: Option<String>) -> AppResult<Vec<Album>> {
    state.with_db(|c| db::get_albums(c, search.as_deref()))
}

#[tauri::command]
pub async fn get_album_songs(
    state: State<'_, AppState>,
    album: String,
    album_artist: String,
) -> AppResult<Vec<Song>> {
    state.with_db(|c| db::get_album_songs(c, &album, &album_artist))
}

#[tauri::command]
pub async fn get_genres(state: State<'_, AppState>) -> AppResult<Vec<Genre>> {
    state.with_db(db::get_genres)
}

#[tauri::command]
pub async fn get_genre_songs(state: State<'_, AppState>, genre: String) -> AppResult<Vec<Song>> {
    state.with_db(|c| db::get_genre_songs(c, &genre))
}

#[tauri::command]
pub async fn get_artist_songs(state: State<'_, AppState>, artist: String) -> AppResult<Vec<Song>> {
    state.with_db(|c| db::get_artist_songs(c, &artist))
}

#[tauri::command]
pub async fn get_home(state: State<'_, AppState>) -> AppResult<HomeData> {
    state.with_db(db::get_home)
}

#[tauri::command]
pub async fn record_play(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    state.with_db(|c| db::record_play(c, id))
}

fn song_path(state: &AppState, id: i64) -> AppResult<PathBuf> {
    state
        .with_db(|c| db::get_song(c, id))?
        .map(|s| PathBuf::from(s.meta.path))
        .ok_or_else(|| AppError::msg("Song not found"))
}

#[tauri::command]
pub async fn get_song_tags(state: State<'_, AppState>, id: i64) -> AppResult<TagInfo> {
    let path = song_path(&state, id)?;
    tauri::async_runtime::spawn_blocking(move || tags::read_tags(&path))
        .await
        .map_err(|e| AppError::msg(e.to_string()))?
}

#[tauri::command]
pub async fn lookup_genre(
    state: State<'_, AppState>,
    title: String,
    artist: String,
    album: String,
) -> AppResult<String> {
    deezer::lookup_genre(&state.http, &title, &artist, &album).await
}

#[tauri::command]
pub async fn update_song_tags(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    tags: EditableTags,
    cover: Option<CoverUpdate>,
) -> AppResult<Song> {
    let path = song_path(&state, id)?;
    let p = path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        tags::write_tags(&p, &tags, cover.unwrap_or_default())
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))??;
    let song = state.with_db(|c| {
        scanner::rescan_file(c, &path, &state.covers_dir)?;
        db::get_song_by_path(c, &path.to_string_lossy())?
            .ok_or_else(|| AppError::msg("Song not found"))
    })?;
    let _ = app.emit("library-changed", ());
    Ok(song)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistEntry {
    pub path: String,
    pub song: Option<Song>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDetail {
    pub name: String,
    pub path: String,
    pub entries: Vec<PlaylistEntry>,
}

fn playlist_info(path: &Path) -> PlaylistInfo {
    PlaylistInfo {
        name: playlists::playlist_name(path),
        path: path.to_string_lossy().into_owned(),
        track_count: playlists::read_playlist(path).map(|e| e.len()).unwrap_or(0),
    }
}

#[tauri::command]
pub async fn list_playlists(state: State<'_, AppState>) -> AppResult<Vec<PlaylistInfo>> {
    match state.settings().music_folder_path() {
        Some(root) => playlists::list_playlists(&root),
        None => Ok(Vec::new()),
    }
}

#[tauri::command]
pub async fn get_playlist(state: State<'_, AppState>, path: String) -> AppResult<PlaylistDetail> {
    let root = state.music_root()?;
    let path = PathBuf::from(path);
    playlists::ensure_in_root(&root, &path)?;
    let entries = playlists::read_playlist(&path)?;
    let entries = state.with_db(|c| {
        entries
            .into_iter()
            .map(|p| {
                Ok(PlaylistEntry {
                    song: db::get_song_by_path(c, &p)?,
                    path: p,
                })
            })
            .collect::<AppResult<Vec<_>>>()
    })?;
    Ok(PlaylistDetail {
        name: playlists::playlist_name(&path),
        path: path.to_string_lossy().into_owned(),
        entries,
    })
}

#[tauri::command]
pub async fn create_playlist(state: State<'_, AppState>, name: String) -> AppResult<PlaylistInfo> {
    let root = state.music_root()?;
    let path = playlists::create_playlist(&root, &name)?;
    Ok(playlist_info(&path))
}

fn write_entries(state: &AppState, path: &Path, entries: &[String]) -> AppResult<()> {
    let tracks = state.with_db(|c| {
        entries
            .iter()
            .map(|p| {
                let song = db::get_song_by_path(c, p)?;
                Ok(PlaylistTrack {
                    path: p.clone(),
                    duration: song.as_ref().map(|s| s.meta.duration.round() as i64).unwrap_or(-1),
                    display: song
                        .map(|s| format!("{} - {}", s.meta.artist, s.meta.title))
                        .unwrap_or_else(|| {
                            Path::new(p)
                                .file_stem()
                                .map(|s| s.to_string_lossy().into_owned())
                                .unwrap_or_default()
                        }),
                })
            })
            .collect::<AppResult<Vec<_>>>()
    })?;
    playlists::write_playlist(path, &tracks)
}

#[tauri::command]
pub async fn save_playlist(
    state: State<'_, AppState>,
    path: String,
    entries: Vec<String>,
) -> AppResult<PlaylistInfo> {
    let root = state.music_root()?;
    let path = PathBuf::from(path);
    playlists::ensure_in_root(&root, &path)?;
    write_entries(&state, &path, &entries)?;
    Ok(playlist_info(&path))
}

#[tauri::command]
pub async fn add_to_playlist(
    state: State<'_, AppState>,
    path: String,
    song_ids: Vec<i64>,
) -> AppResult<PlaylistInfo> {
    let root = state.music_root()?;
    let path = PathBuf::from(path);
    playlists::ensure_in_root(&root, &path)?;
    let mut entries = playlists::read_playlist(&path)?;
    let songs = state.with_db(|c| db::get_songs_by_ids(c, &song_ids))?;
    entries.extend(songs.into_iter().map(|s| s.meta.path));
    write_entries(&state, &path, &entries)?;
    Ok(playlist_info(&path))
}

#[tauri::command]
pub async fn rename_playlist(
    state: State<'_, AppState>,
    path: String,
    name: String,
) -> AppResult<PlaylistInfo> {
    let root = state.music_root()?;
    let new_path = playlists::rename_playlist(&root, Path::new(&path), &name)?;
    Ok(playlist_info(&new_path))
}

#[tauri::command]
pub async fn delete_playlist(state: State<'_, AppState>, path: String) -> AppResult<()> {
    let root = state.music_root()?;
    playlists::delete_playlist(&root, Path::new(&path))
}

fn download_progress(app: &AppHandle, video_id: &str, stage: &str, downloaded: u64, total: u64) {
    let _ = app.emit(
        "download-progress",
        youtube::DownloadProgress {
            video_id: video_id.into(),
            stage: stage.into(),
            downloaded,
            total,
            message: None,
        },
    );
}

#[tauri::command]
pub async fn youtube_library_tracks(
    state: State<'_, AppState>,
    tracks: Vec<YtTrack>,
) -> AppResult<HashMap<String, Song>> {
    let root = state.music_root()?;
    state.with_db(|conn| youtube::library_tracks(conn, &root, &tracks))
}

#[tauri::command]
pub async fn youtube_download_begin(
    app: AppHandle,
    state: State<'_, AppState>,
    track: YtTrack,
    stream: AudioStream,
) -> AppResult<String> {
    let root = state.music_root()?;
    let pending = youtube::prepare_download(&root, &track, &stream).await?;
    let sequence = state.youtube_download_sequence.fetch_add(1, Ordering::Relaxed);
    let session_id = format!("{}-{sequence}", track.video_id);
    state
        .youtube_downloads
        .lock()
        .map_err(|_| AppError::msg("YouTube download state is unavailable"))?
        .insert(session_id.clone(), pending);
    download_progress(
        &app,
        &track.video_id,
        "downloading",
        0,
        stream.content_length.unwrap_or(0),
    );
    Ok(session_id)
}

#[tauri::command]
pub async fn youtube_download_chunk(
    app: AppHandle,
    state: State<'_, AppState>,
    request: Request<'_>,
) -> AppResult<u64> {
    let session_id = request
        .headers()
        .get("x-youtube-download-session")
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| AppError::msg("Missing YouTube download session"))?;
    let bytes = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(value) => serde_json::from_value::<Vec<u8>>(value.clone())?,
    };
    let pending = state
        .youtube_downloads
        .lock()
        .map_err(|_| AppError::msg("YouTube download state is unavailable"))?
        .get(session_id)
        .cloned()
        .ok_or_else(|| AppError::msg("YouTube download session not found"))?;
    let downloaded = youtube::append_download(&pending, &bytes).await?;
    download_progress(
        &app,
        &pending.track.video_id,
        "downloading",
        downloaded,
        pending.total,
    );
    Ok(downloaded)
}

#[tauri::command]
pub async fn youtube_download_finish(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: String,
) -> AppResult<Song> {
    let pending = state
        .youtube_downloads
        .lock()
        .map_err(|_| AppError::msg("YouTube download state is unavailable"))?
        .remove(&session_id)
        .ok_or_else(|| AppError::msg("YouTube download session not found"))?;
    let video_id = pending.track.video_id.clone();
    download_progress(&app, &pending.track.video_id, "tagging", 0, pending.total);
    let track = &pending.track;
    let genre = deezer::lookup_genre(
        &state.http,
        &track.title,
        track.artists.first().map_or("", String::as_str),
        track.album.as_deref().unwrap_or_default(),
    )
    .await
    .unwrap_or_else(|error| {
        log::warn!("Downloading without a Deezer genre: {error}");
        String::new()
    });
    let path = match youtube::finalize_download(&state.http, &pending, &genre).await {
        Ok(path) => path,
        Err(error) => {
            let _ = youtube::cancel_download(pending).await;
            let _ = app.emit(
                "download-progress",
                youtube::DownloadProgress {
                    video_id: video_id.clone(),
                    stage: "error".into(),
                    downloaded: 0,
                    total: 0,
                    message: Some(error.to_string()),
                },
            );
            return Err(error);
        }
    };
    let song = state.with_db(|conn| {
        youtube::import_download(conn, &path, &state.covers_dir, track, &genre)
    })?;
    download_progress(&app, &video_id, "done", 0, 0);
    let _ = app.emit("library-changed", ());
    Ok(song)
}

#[tauri::command]
pub async fn youtube_download_cancel(
    state: State<'_, AppState>,
    session_id: String,
) -> AppResult<()> {
    let pending = state
        .youtube_downloads
        .lock()
        .map_err(|_| AppError::msg("YouTube download state is unavailable"))?
        .remove(&session_id);
    if let Some(pending) = pending {
        youtube::cancel_download(pending).await?;
    }
    Ok(())
}

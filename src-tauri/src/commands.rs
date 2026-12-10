//! Tauri commands exposed to the (shared desktop + mobile) frontend.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::{self, Album, Genre, HomeData, Song, SongQuery};
use crate::error::{AppError, AppResult};
use crate::playlists::{self, PlaylistInfo, PlaylistTrack};
use crate::scanner::{self, ScanSummary};
use crate::settings::{self, Settings};
use crate::tags::{self, CoverUpdate, EditableTags, TagInfo};
use crate::youtube::{self, YtTrack};

pub struct AppState {
    pub db: Mutex<Connection>,
    pub db_path: PathBuf,
    pub settings: Mutex<Settings>,
    pub settings_path: PathBuf,
    pub covers_dir: PathBuf,
    pub http: reqwest::Client,
    pub scanning: AtomicBool,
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
    pub ytdlp_available: bool,
    pub default_music_folder: Option<String>,
}

#[tauri::command]
pub async fn get_app_info(app: AppHandle, state: State<'_, AppState>) -> AppResult<AppInfo> {
    let s = state.settings();
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS.to_string(),
        is_mobile: cfg!(mobile),
        ytdlp_available: youtube::find_ytdlp(s.ytdlp_path.as_deref()).is_some(),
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

#[tauri::command]
pub async fn youtube_search(state: State<'_, AppState>, query: String) -> AppResult<Vec<YtTrack>> {
    youtube::search(&state.http, &query).await
}

#[tauri::command]
pub async fn youtube_download(
    app: AppHandle,
    state: State<'_, AppState>,
    track: YtTrack,
) -> AppResult<Song> {
    let root = state.music_root()?;
    let ytdlp = youtube::find_ytdlp(state.settings().ytdlp_path.as_deref());
    let handle = app.clone();
    let progress = move |p: youtube::DownloadProgress| {
        let _ = handle.emit("download-progress", p);
    };
    let result = youtube::download(&state.http, &root, &track, ytdlp, &progress).await;
    let path = match result {
        Ok(p) => p,
        Err(e) => {
            progress(youtube::DownloadProgress {
                video_id: track.video_id.clone(),
                stage: "error".into(),
                downloaded: 0,
                total: 0,
                message: Some(e.to_string()),
            });
            return Err(e);
        }
    };
    let song = state.with_db(|c| {
        scanner::rescan_file(c, &path, &state.covers_dir)?;
        db::get_song_by_path(c, &path.to_string_lossy())?
            .ok_or_else(|| AppError::msg("Downloaded song could not be added to the library"))
    })?;
    progress(youtube::DownloadProgress {
        video_id: track.video_id.clone(),
        stage: "done".into(),
        downloaded: 0,
        total: 0,
        message: None,
    });
    let _ = app.emit("library-changed", ());
    Ok(song)
}

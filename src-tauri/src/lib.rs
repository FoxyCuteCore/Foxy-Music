//! Foxy Music – shared Rust core for the Windows desktop and Android builds.

mod collection;
mod commands;
mod db;
mod deezer;
mod error;
mod playlists;
mod scanner;
mod settings;
mod tags;
mod youtube;

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64};

use tauri::Manager;

use commands::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let config_dir = app.path().app_config_dir()?;
            let cache_dir = app.path().app_cache_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let covers_dir = cache_dir.join("covers");
            std::fs::create_dir_all(&covers_dir)?;

            let db_path = data_dir.join("library.db");
            let conn = db::open(&db_path).map_err(|e| e.to_string())?;
            let settings_path = config_dir.join("settings.json");
            let settings = settings::load(&settings_path);

            let handle = app.handle();
            commands::allow_asset_dir(handle, &covers_dir);
            if let Some(folder) = settings.music_folder_path() {
                commands::allow_asset_dir(handle, &folder);
            }

            app.manage(AppState {
                db: Mutex::new(conn),
                db_path,
                settings: Mutex::new(settings),
                settings_path,
                covers_dir,
                http: youtube::http_client(),
                scanning: AtomicBool::new(false),
                youtube_downloads: Default::default(),
                youtube_download_sequence: AtomicU64::new(0),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            commands::get_settings,
            commands::save_settings,
            commands::set_music_folder,
            commands::scan_library,
            commands::get_songs,
            commands::get_song,
            commands::get_albums,
            commands::get_album_songs,
            commands::get_genres,
            commands::get_genre_songs,
            commands::get_artist_songs,
            commands::get_home,
            commands::record_play,
            commands::get_song_tags,
            commands::lookup_genre,
            commands::update_song_tags,
            commands::list_playlists,
            commands::get_playlist,
            commands::create_playlist,
            commands::save_playlist,
            commands::add_to_playlist,
            commands::rename_playlist,
            commands::delete_playlist,
            commands::youtube_library_tracks,
            commands::youtube_download_begin,
            commands::youtube_download_chunk,
            commands::youtube_download_finish,
            commands::youtube_download_cancel,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

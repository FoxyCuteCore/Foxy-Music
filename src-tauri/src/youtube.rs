//! YouTube Music audio downloads resolved by the frontend's YouTube.js client.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use tokio::io::AsyncWriteExt;

use crate::db::{self, Song};
use crate::error::{AppError, AppResult};
use crate::playlists::sanitize_file_name;

const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtTrack {
    pub video_id: String,
    pub title: String,
    pub artists: Vec<String>,
    pub album: Option<String>,
    pub duration: Option<String>,
    pub duration_seconds: Option<u32>,
    pub thumbnail: Option<String>,
}

impl YtTrack {
    pub fn artist_display(&self) -> String {
        if self.artists.is_empty() {
            crate::tags::UNKNOWN_ARTIST.to_string()
        } else {
            self.artists.join(", ")
        }
    }

    pub fn album_artist(&self) -> String {
        self.artists
            .first()
            .cloned()
            .unwrap_or_else(|| crate::tags::UNKNOWN_ARTIST.to_string())
    }

    pub fn album_name(&self) -> String {
        self.album
            .clone()
            .filter(|album| !album.trim().is_empty())
            .unwrap_or_else(|| self.title.clone())
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStream {
    pub url: String,
    pub content_length: Option<u64>,
}

#[derive(Debug, Clone)]
pub struct PendingDownload {
    pub track: YtTrack,
    pub temp: PathBuf,
    pub target: PathBuf,
    pub total: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub video_id: String,
    pub stage: String,
    pub downloaded: u64,
    pub total: u64,
    pub message: Option<String>,
}

pub fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(BROWSER_UA)
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .unwrap_or_default()
}

fn validate_stream_url(url: &str) -> AppResult<()> {
    let parsed = reqwest::Url::parse(url)
        .map_err(|_| AppError::msg("Invalid YouTube.js audio stream URL"))?;
    let host = parsed
        .host_str()
        .ok_or_else(|| AppError::msg("Invalid YouTube.js audio stream host"))?;
    if parsed.scheme() != "https"
        || !(host == "googlevideo.com" || host.ends_with(".googlevideo.com"))
    {
        return Err(AppError::msg(
            "YouTube.js returned an unsupported audio stream URL",
        ));
    }
    Ok(())
}

/// `<music>/<Album Artist>/<Album>/<Title>.m4a`
pub fn target_path(root: &Path, track: &YtTrack) -> PathBuf {
    root.join(sanitize_file_name(&track.album_artist()))
        .join(sanitize_file_name(&track.album_name()))
        .join(format!("{}.m4a", sanitize_file_name(&track.title)))
}

pub fn library_tracks(
    conn: &Connection,
    root: &Path,
    tracks: &[YtTrack],
) -> AppResult<HashMap<String, Song>> {
    let mut songs = HashMap::new();
    for track in tracks {
        let mut song = db::get_song_by_youtube_id(conn, &track.video_id)?;
        if song.is_none() {
            song = db::get_song_by_path(conn, &target_path(root, track).to_string_lossy())?;
        }
        if song.is_none() && !track.artists.is_empty() {
            song = db::get_song_by_metadata(
                conn,
                &track.title,
                &track.artist_display(),
                &track.album_artist(),
                track.album.as_deref(),
            )?;
        }
        if let Some(song) = song.filter(|song| Path::new(&song.meta.path).is_file()) {
            songs.insert(track.video_id.clone(), song);
        }
    }
    Ok(songs)
}

pub fn import_download(
    conn: &Connection,
    path: &Path,
    covers_dir: &Path,
    track: &YtTrack,
    genre: &str,
) -> AppResult<Song> {
    let folder_cover = path.parent().and_then(crate::tags::find_folder_cover);
    let mut meta = crate::tags::read_song_meta(path, covers_dir, folder_cover);
    meta.title = track.title.clone();
    meta.artist = track.artist_display();
    meta.album_artist = track.album_artist();
    meta.album = track.album_name();
    if !genre.is_empty() {
        meta.genre = genre.to_owned();
    }
    if meta.duration == 0.0 {
        meta.duration = track.duration_seconds.map(f64::from).unwrap_or(0.0);
    }
    let transaction = conn.unchecked_transaction()?;
    let id = db::upsert_song(&transaction, &meta)?;
    db::set_youtube_source(&transaction, &track.video_id, id)?;
    let song = db::get_song(&transaction, id)?
        .ok_or_else(|| AppError::msg("Downloaded song could not be added to the library"))?;
    transaction.commit()?;
    Ok(song)
}

pub async fn prepare_download(
    root: &Path,
    track: &YtTrack,
    stream: &AudioStream,
) -> AppResult<PendingDownload> {
    validate_stream_url(&stream.url)?;
    if track.video_id.is_empty()
        || !track.video_id.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        })
    {
        return Err(AppError::msg("Invalid YouTube video id"));
    }

    let target = target_path(root, track);
    if target.exists() {
        return Err(AppError::msg(format!(
            "'{}' is already in your library",
            track.title
        )));
    }

    let dir = target.parent().unwrap_or(root).to_path_buf();
    tokio::fs::create_dir_all(&dir).await?;
    let temp = dir.join(format!(".{}.part.m4a", track.video_id));
    tokio::fs::File::create(&temp).await?;

    Ok(PendingDownload {
        track: track.clone(),
        temp,
        target,
        total: stream.content_length.unwrap_or(0),
    })
}

pub async fn append_download(download: &PendingDownload, bytes: &[u8]) -> AppResult<u64> {
    let mut options = tokio::fs::OpenOptions::new();
    let mut file = options.append(true).open(&download.temp).await?;
    file.write_all(bytes).await?;
    file.flush().await?;
    Ok(file.metadata().await?.len())
}

pub async fn finalize_download(
    client: &reqwest::Client,
    download: &PendingDownload,
    genre: &str,
) -> AppResult<PathBuf> {
    let downloaded = tokio::fs::metadata(&download.temp).await?.len();
    if downloaded == 0 {
        let _ = tokio::fs::remove_file(&download.temp).await;
        return Err(AppError::msg("Download failed: no data received"));
    }

    let cover = match &download.track.thumbnail {
        Some(url) => match client
            .get(url)
            .send()
            .await
            .and_then(|response| response.error_for_status())
        {
            Ok(response) => response.bytes().await.ok().map(|bytes| bytes.to_vec()),
            Err(_) => None,
        },
        None => None,
    };
    let track = &download.track;
    let tags = crate::tags::EditableTags {
        title: track.title.clone(),
        artist: track.artist_display(),
        album: track.album_name(),
        album_artist: track.album_artist(),
        genre: genre.to_owned(),
        comment: format!("https://music.youtube.com/watch?v={}", track.video_id),
        ..Default::default()
    };
    let tag_result = match cover {
        Some(bytes) => crate::tags::write_tags(
            &download.temp,
            &tags,
            crate::tags::CoverUpdate::Bytes(bytes),
        )
        .or_else(|_| {
            crate::tags::write_tags(&download.temp, &tags, crate::tags::CoverUpdate::Keep)
        }),
        None => crate::tags::write_tags(&download.temp, &tags, crate::tags::CoverUpdate::Keep),
    };
    if let Err(error) = tag_result {
        log::warn!("Unable to tag downloaded file: {error}");
    }
    tokio::fs::rename(&download.temp, &download.target).await?;
    Ok(download.target.clone())
}

pub async fn cancel_download(download: PendingDownload) -> AppResult<()> {
    match tokio::fs::remove_file(&download.temp).await {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downloaded_genre_round_trips_through_m4a_into_sqlite() {
        // Minimal M4A container with an audio track and no initial metadata.
        fn atom(name: &[u8; 4], body: &[u8]) -> Vec<u8> {
            [&((body.len() + 8) as u32).to_be_bytes()[..], name, body].concat()
        }
        let header = atom(b"ftyp", b"M4A \0\0\0\0M4A ");
        let media = [
            atom(b"mdhd", &[0; 24]),
            atom(b"hdlr", b"\0\0\0\0\0\0\0\0soun"),
        ]
        .concat();
        let movie = atom(b"moov", &atom(b"trak", &atom(b"mdia", &media)));
        let dir = tempfile::tempdir().unwrap();
        let pending = PendingDownload {
            track: YtTrack {
                video_id: "download-id".into(),
                title: "Test Track".into(),
                artists: vec!["Test Artist".into()],
                ..Default::default()
            },
            temp: dir.path().join("track.part.m4a"),
            target: dir.path().join("download.m4a"),
            total: 0,
        };
        std::fs::write(&pending.temp, [header, movie].concat()).unwrap();
        let path =
            tauri::async_runtime::block_on(finalize_download(&http_client(), &pending, "Electro"))
                .unwrap();
        assert_eq!(crate::tags::read_tags(&path).unwrap().tags.genre, "Electro");
        let conn = db::open(&dir.path().join("library.db")).unwrap();
        let song = import_download(&conn, &path, dir.path(), &pending.track, "Electro").unwrap();
        assert_eq!(db::get_genre_songs(&conn, "Electro").unwrap(), vec![song]);
    }

    #[test]
    fn builds_target_path() {
        let track = YtTrack {
            video_id: "id".into(),
            title: "What? Song".into(),
            artists: vec!["AC/DC".into(), "Other".into()],
            album: Some("Live: 1991".into()),
            ..Default::default()
        };
        let path = target_path(Path::new("/music"), &track);
        assert_eq!(
            path,
            Path::new("/music")
                .join("AC_DC")
                .join("Live_ 1991")
                .join("What_ Song.m4a")
        );
    }

    #[test]
    fn only_accepts_googlevideo_streams() {
        assert!(validate_stream_url(
            "https://rr1---sn.example.googlevideo.com/videoplayback?id=test"
        )
        .is_ok());
        assert!(validate_stream_url("https://googlevideo.com/videoplayback?id=test").is_ok());
        assert!(validate_stream_url("http://rr1.googlevideo.com/videoplayback").is_err());
        assert!(validate_stream_url("https://example.com/videoplayback").is_err());
        assert!(validate_stream_url("not a URL").is_err());
    }

    #[test]
    fn imports_download_into_searchable_persistent_library() {
        let dir = tempfile::tempdir().unwrap();
        let database = dir.path().join("library.db");
        let path = dir.path().join("download.m4a");
        std::fs::write(&path, b"untagged audio").unwrap();
        let track = YtTrack {
            video_id: "downloaded-id".into(),
            title: "Fox Dance?".into(),
            artists: vec!["Foxy".into(), "Kit".into()],
            album: Some("Den Album".into()),
            duration_seconds: Some(225),
            ..Default::default()
        };
        let conn = db::open(&database).unwrap();
        let song = import_download(&conn, &path, dir.path(), &track, "Jazz").unwrap();
        assert_eq!(song.meta.genre, "Jazz");
        for search in ["Fox Dance?", "Foxy", "Kit", "Den Album"] {
            let results = db::get_songs(
                &conn,
                &db::SongQuery {
                    search: Some(search.into()),
                    sort: Some("artist".into()),
                    ..Default::default()
                },
            )
            .unwrap();
            assert_eq!(results, vec![song.clone()]);
        }
        assert_eq!(song.meta.duration, 225.0);
        drop(conn);

        let conn = db::open(&database).unwrap();
        let mut edited = song.meta.clone();
        edited.title = "Edited local title".into();
        db::upsert_song(&conn, &edited).unwrap();
        let found = library_tracks(&conn, dir.path(), &[track.clone()]).unwrap();
        assert_eq!(found[&track.video_id].id, song.id);
        assert_eq!(found[&track.video_id].meta.title, "Edited local title");
        db::delete_by_path(&conn, &song.meta.path).unwrap();
        assert!(db::get_song_by_youtube_id(&conn, &track.video_id)
            .unwrap()
            .is_none());
    }

    #[test]
    fn recognizes_existing_library_songs_without_matching_title_alone() {
        let dir = tempfile::tempdir().unwrap();
        let conn = db::open(&dir.path().join("library.db")).unwrap();
        let path = dir.path().join("existing.mp3");
        std::fs::write(&path, b"audio").unwrap();
        let meta = db::SongMeta {
            path: path.to_string_lossy().into_owned(),
            title: "Fox Dance".into(),
            artist: "Foxy".into(),
            album_artist: "Foxy".into(),
            album: "Den Album".into(),
            ..Default::default()
        };
        let id = db::upsert_song(&conn, &meta).unwrap();
        let track = YtTrack {
            video_id: "existing-id".into(),
            title: "fox dance".into(),
            artists: vec!["FOXY".into()],
            album: Some("Den Album".into()),
            ..Default::default()
        };
        let other_artist = YtTrack {
            video_id: "other-artist".into(),
            artists: vec!["Other".into()],
            ..track.clone()
        };
        let other_album = YtTrack {
            video_id: "other-album".into(),
            album: Some("Other Album".into()),
            ..track.clone()
        };
        let found = library_tracks(
            &conn,
            dir.path(),
            &[track.clone(), other_artist, other_album],
        )
        .unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[&track.video_id].id, id);
        std::fs::remove_file(&path).unwrap();
        assert!(library_tracks(&conn, dir.path(), &[track])
            .unwrap()
            .is_empty());
    }

    #[test]
    fn recognizes_older_downloads_by_their_library_path() {
        let dir = tempfile::tempdir().unwrap();
        let conn = db::open(&dir.path().join("library.db")).unwrap();
        let track = YtTrack {
            video_id: "legacy-id".into(),
            title: "Fox Dance".into(),
            artists: vec!["Foxy".into()],
            ..Default::default()
        };
        let path = target_path(dir.path(), &track);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, b"audio").unwrap();
        let id = crate::scanner::rescan_file(&conn, &path, dir.path()).unwrap();
        let found = library_tracks(&conn, dir.path(), &[track.clone()]).unwrap();
        assert_eq!(found[&track.video_id].id, id);
    }
}

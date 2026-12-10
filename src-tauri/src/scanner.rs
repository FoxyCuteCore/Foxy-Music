//! Music folder scanner: walks the music folder, reads tags of new/changed files and keeps the
//! SQLite library in sync (removing songs whose files disappeared).

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::Connection;
use serde::Serialize;
use walkdir::WalkDir;

use crate::db;
use crate::error::{AppError, AppResult};
use crate::tags;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub processed: usize,
    pub total: usize,
    pub current: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSummary {
    pub total: usize,
    pub added: usize,
    pub updated: usize,
    pub removed: usize,
    pub unchanged: usize,
}

fn is_hidden(entry: &walkdir::DirEntry) -> bool {
    entry.depth() > 0
        && entry
            .file_name()
            .to_str()
            .map(|s| s.starts_with('.'))
            .unwrap_or(false)
}

/// Lists all audio files below `root` (hidden files and folders are skipped).
pub fn find_audio_files(root: &Path) -> Vec<PathBuf> {
    WalkDir::new(root)
        .follow_links(true)
        .into_iter()
        .filter_entry(|e| !is_hidden(e))
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file() && tags::is_audio_file(e.path()))
        .map(|e| e.into_path())
        .collect()
}

fn file_stamp(path: &Path) -> (i64, i64) {
    std::fs::metadata(path)
        .map(|m| {
            let modified = m
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            (modified, m.len() as i64)
        })
        .unwrap_or((0, 0))
}

/// Synchronises the database with the contents of `root`.
///
/// When `full` is false only new or modified files (by mtime/size) are re-read.
pub fn scan(
    conn: &mut Connection,
    root: &Path,
    covers_dir: &Path,
    full: bool,
    mut on_progress: impl FnMut(&ScanProgress),
) -> AppResult<ScanSummary> {
    if !root.is_dir() {
        return Err(AppError::msg(format!(
            "Music folder '{}' does not exist or is not accessible",
            root.display()
        )));
    }
    let files = find_audio_files(root);
    let known = db::file_index(conn)?;
    let mut summary = ScanSummary {
        total: files.len(),
        ..Default::default()
    };
    let mut folder_covers: HashMap<PathBuf, Option<String>> = HashMap::new();
    let mut seen: HashSet<String> = HashSet::with_capacity(files.len());
    let mut progress = ScanProgress {
        total: files.len(),
        ..Default::default()
    };

    // Tags are read outside of any transaction and written in small batches so the database
    // write lock is only held briefly; other commands (play counts, tag edits, downloads)
    // can write while a long scan is running.
    let mut pending: Vec<db::SongMeta> = Vec::with_capacity(WRITE_BATCH);
    for (i, file) in files.iter().enumerate() {
        let path_str = file.to_string_lossy().into_owned();
        seen.insert(path_str.clone());
        let existing = known.get(&path_str);
        if !full && existing == Some(&file_stamp(file)) {
            summary.unchanged += 1;
        } else {
            let dir = file.parent().map(Path::to_path_buf).unwrap_or_default();
            let folder_cover = folder_covers
                .entry(dir.clone())
                .or_insert_with(|| tags::find_folder_cover(&dir))
                .clone();
            pending.push(tags::read_song_meta(file, covers_dir, folder_cover));
            if existing.is_some() {
                summary.updated += 1;
            } else {
                summary.added += 1;
            }
            if pending.len() >= WRITE_BATCH {
                write_batch(conn, &mut pending)?;
            }
        }
        if i % 25 == 0 || i + 1 == files.len() {
            progress.processed = i + 1;
            progress.current = path_str;
            on_progress(&progress);
        }
    }
    write_batch(conn, &mut pending)?;

    let removed: Vec<&String> = known.keys().filter(|p| !seen.contains(*p)).collect();
    for chunk in removed.chunks(WRITE_BATCH) {
        let tx = conn.transaction()?;
        for path in chunk {
            db::delete_by_path(&tx, path)?;
        }
        tx.commit()?;
    }
    summary.removed = removed.len();
    Ok(summary)
}

/// Number of songs written per database transaction during a scan.
const WRITE_BATCH: usize = 100;

fn write_batch(conn: &mut Connection, pending: &mut Vec<db::SongMeta>) -> AppResult<()> {
    if pending.is_empty() {
        return Ok(());
    }
    let tx = conn.transaction()?;
    for meta in pending.iter() {
        db::upsert_song(&tx, meta)?;
    }
    tx.commit()?;
    pending.clear();
    Ok(())
}

/// Re-reads a single file and updates its database row.
pub fn rescan_file(conn: &Connection, path: &Path, covers_dir: &Path) -> AppResult<i64> {
    let folder_cover = path.parent().and_then(tags::find_folder_cover);
    let meta = tags::read_song_meta(path, covers_dir, folder_cover);
    db::upsert_song(conn, &meta)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scan_adds_updates_and_removes() {
        let music = tempfile::tempdir().unwrap();
        let covers = tempfile::tempdir().unwrap();
        let artist_dir = music.path().join("Artist").join("Album");
        std::fs::create_dir_all(&artist_dir).unwrap();
        std::fs::create_dir_all(music.path().join(".hidden")).unwrap();
        std::fs::write(artist_dir.join("01 - One.mp3"), b"a").unwrap();
        std::fs::write(artist_dir.join("02 - Two.flac"), b"b").unwrap();
        std::fs::write(artist_dir.join("cover.jpg"), b"img").unwrap();
        std::fs::write(artist_dir.join("notes.txt"), b"c").unwrap();
        std::fs::write(music.path().join(".hidden").join("x.mp3"), b"d").unwrap();

        let mut conn = Connection::open_in_memory().unwrap();
        db::init(&conn).unwrap();

        let mut calls = 0;
        let s = scan(&mut conn, music.path(), covers.path(), false, |_| calls += 1).unwrap();
        assert_eq!(s, ScanSummary { total: 2, added: 2, ..Default::default() });
        assert!(calls > 0);
        let songs = db::get_songs(&conn, &Default::default()).unwrap();
        assert_eq!(songs.len(), 2);
        assert!(songs[0].meta.cover_path.as_deref().unwrap().ends_with("cover.jpg"));

        // Nothing changed -> nothing re-read.
        let s = scan(&mut conn, music.path(), covers.path(), false, |_| {}).unwrap();
        assert_eq!(s.unchanged, 2);

        // Full rescan re-reads every file.
        let s = scan(&mut conn, music.path(), covers.path(), true, |_| {}).unwrap();
        assert_eq!(s.updated, 2);

        std::fs::remove_file(artist_dir.join("02 - Two.flac")).unwrap();
        let s = scan(&mut conn, music.path(), covers.path(), false, |_| {}).unwrap();
        assert_eq!(s.removed, 1);
        assert_eq!(db::get_songs(&conn, &Default::default()).unwrap().len(), 1);
    }

    #[test]
    fn scan_missing_folder_errors() {
        let mut conn = Connection::open_in_memory().unwrap();
        db::init(&conn).unwrap();
        let r = scan(&mut conn, Path::new("/definitely/not/here"), Path::new("/tmp"), false, |_| {});
        assert!(r.is_err());
    }
}

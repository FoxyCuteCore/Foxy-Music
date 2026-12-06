//! M3U / M3U8 playlist files stored in the root of the music folder.

use std::path::{Component, Path, PathBuf};

use serde::Serialize;

use crate::error::{AppError, AppResult};

pub const PLAYLIST_EXTENSIONS: &[&str] = &["m3u8", "m3u"];

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistInfo {
    pub name: String,
    pub path: String,
    pub track_count: usize,
}

fn is_playlist(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| PLAYLIST_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Removes characters that are not allowed in file names on Windows/Android.
pub fn sanitize_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches(['.', ' ']).trim();
    let reserved = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "LPT1", "LPT2", "LPT3",
    ];
    if trimmed.is_empty() || trimmed.chars().all(|c| c == '.') {
        "Untitled".to_string()
    } else if reserved.contains(&trimmed.to_ascii_uppercase().as_str()) {
        format!("_{trimmed}")
    } else {
        trimmed.chars().take(120).collect()
    }
}

/// Returns all playlist files located directly in the music folder.
pub fn list_playlists(root: &Path) -> AppResult<Vec<PlaylistInfo>> {
    let mut out = Vec::new();
    if !root.is_dir() {
        return Ok(out);
    }
    for entry in std::fs::read_dir(root)?.flatten() {
        let path = entry.path();
        if path.is_file() && is_playlist(&path) {
            let track_count = read_playlist(&path).map(|e| e.len()).unwrap_or(0);
            out.push(PlaylistInfo {
                name: playlist_name(&path),
                path: path.to_string_lossy().into_owned(),
                track_count,
            });
        }
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    Ok(out)
}

pub fn playlist_name(path: &Path) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Playlist")
        .to_string()
}

/// Lexically normalises a path (resolving `.` and `..`) without touching the filesystem.
fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Converts a playlist entry (absolute, relative, `file://` URL, any separator) to an absolute path.
pub fn resolve_entry(base_dir: &Path, entry: &str) -> PathBuf {
    let mut entry = entry.trim().to_string();
    if let Some(stripped) = entry.strip_prefix("file://") {
        entry = stripped.to_string();
        // file:///C:/Music -> C:/Music
        if entry.len() > 3 && entry.as_bytes()[0] == b'/' && entry.as_bytes()[2] == b':' {
            entry.remove(0);
        }
        entry = entry.replace("%20", " ");
    }
    let sep = std::path::MAIN_SEPARATOR;
    let entry = entry.replace(['/', '\\'], &sep.to_string());
    let path = PathBuf::from(&entry);
    let is_windows_abs = entry.len() > 2 && entry.as_bytes()[1] == b':';
    if path.is_absolute() || (cfg!(windows) && is_windows_abs) {
        normalize(&path)
    } else {
        normalize(&base_dir.join(path))
    }
}

/// Reads a playlist and returns the absolute paths of its entries.
pub fn read_playlist(path: &Path) -> AppResult<Vec<String>> {
    let bytes = std::fs::read(path)?;
    let text = String::from_utf8_lossy(&bytes);
    let base = path.parent().unwrap_or(Path::new(""));
    Ok(text
        .lines()
        .map(|l| l.trim_start_matches('\u{feff}').trim())
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .map(|l| resolve_entry(base, l).to_string_lossy().into_owned())
        .collect())
}

/// Builds the playlist entry for a track: relative to the playlist (using `/`) when possible.
fn entry_for(base_dir: &Path, track: &str) -> String {
    let track_path = Path::new(track);
    match track_path.strip_prefix(base_dir) {
        Ok(rel) => rel
            .components()
            .map(|c| c.as_os_str().to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join("/"),
        Err(_) => track.to_string(),
    }
}

/// Track information written as `#EXTINF` lines.
pub struct PlaylistTrack {
    pub path: String,
    pub duration: i64,
    pub display: String,
}

pub fn write_playlist(path: &Path, tracks: &[PlaylistTrack]) -> AppResult<()> {
    let base = path.parent().unwrap_or(Path::new(""));
    let mut out = String::from("#EXTM3U\n");
    for track in tracks {
        out.push_str(&format!("#EXTINF:{},{}\n", track.duration, track.display));
        out.push_str(&entry_for(base, &track.path));
        out.push('\n');
    }
    std::fs::write(path, out)?;
    Ok(())
}

/// Ensures `path` is a playlist file located directly inside `root`.
pub fn ensure_in_root(root: &Path, path: &Path) -> AppResult<()> {
    let ok = path.parent().map(|p| normalize(p) == normalize(root)).unwrap_or(false) && is_playlist(path);
    if ok {
        Ok(())
    } else {
        Err(AppError::msg("Playlist must be an .m3u/.m3u8 file in the music folder"))
    }
}

pub fn create_playlist(root: &Path, name: &str) -> AppResult<PathBuf> {
    if !root.is_dir() {
        return Err(AppError::msg("Select a music folder first"));
    }
    let path = root.join(format!("{}.m3u8", sanitize_file_name(name)));
    if path.exists() {
        return Err(AppError::msg("A playlist with that name already exists"));
    }
    write_playlist(&path, &[])?;
    Ok(path)
}

pub fn rename_playlist(root: &Path, path: &Path, new_name: &str) -> AppResult<PathBuf> {
    ensure_in_root(root, path)?;
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("m3u8");
    let target = root.join(format!("{}.{ext}", sanitize_file_name(new_name)));
    if target != path {
        if target.exists() {
            return Err(AppError::msg("A playlist with that name already exists"));
        }
        std::fs::rename(path, &target)?;
    }
    Ok(target)
}

pub fn delete_playlist(root: &Path, path: &Path) -> AppResult<()> {
    ensure_in_root(root, path)?;
    std::fs::remove_file(path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_names() {
        assert_eq!(sanitize_file_name("My: Mix/2024?"), "My_ Mix_2024_");
        assert_eq!(sanitize_file_name("  "), "Untitled");
        assert_eq!(sanitize_file_name("con"), "_con");
        assert_eq!(sanitize_file_name("Road trip..."), "Road trip");
        assert_eq!(sanitize_file_name(".."), "Untitled");
    }

    #[test]
    fn create_write_read_rename_delete() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let song = root.join("Artist").join("Album").join("Song.mp3");
        let outside = if cfg!(windows) { "D:\\Other\\x.mp3" } else { "/other/x.mp3" };

        let path = create_playlist(root, "Chill").unwrap();
        assert!(path.ends_with("Chill.m3u8"));
        assert!(create_playlist(root, "Chill").is_err());

        write_playlist(
            &path,
            &[
                PlaylistTrack { path: song.to_string_lossy().into(), duration: 61, display: "A - B".into() },
                PlaylistTrack { path: outside.into(), duration: 1, display: "X".into() },
            ],
        )
        .unwrap();
        let text = std::fs::read_to_string(&path).unwrap();
        assert!(text.starts_with("#EXTM3U\n#EXTINF:61,A - B\nArtist/Album/Song.mp3\n"));

        let entries = read_playlist(&path).unwrap();
        assert_eq!(entries, vec![song.to_string_lossy().into_owned(), outside.to_string()]);

        let lists = list_playlists(root).unwrap();
        assert_eq!(lists.len(), 1);
        assert_eq!(lists[0].name, "Chill");
        assert_eq!(lists[0].track_count, 2);

        let renamed = rename_playlist(root, &path, "Focus").unwrap();
        assert!(renamed.exists() && !path.exists());
        assert!(delete_playlist(root, &root.join("Artist").join("x.m3u8")).is_err());
        delete_playlist(root, &renamed).unwrap();
        assert!(list_playlists(root).unwrap().is_empty());
    }

    #[test]
    fn resolves_foreign_separators_and_urls() {
        let base = Path::new("/music");
        let sep = std::path::MAIN_SEPARATOR;
        let expected = format!("{sep}music{sep}A{sep}b.mp3");
        if cfg!(not(windows)) {
            assert_eq!(resolve_entry(base, "A\\b.mp3").to_string_lossy(), expected);
            assert_eq!(resolve_entry(base, "./A/../A/b.mp3").to_string_lossy(), expected);
            assert_eq!(resolve_entry(base, "file:///music/A/b.mp3").to_string_lossy(), expected);
        }
    }
}

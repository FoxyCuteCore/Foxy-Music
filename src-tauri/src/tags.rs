//! Reading and writing audio file tags (ID3v2, Vorbis comments, MP4 atoms, APE, ...).

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use lofty::config::WriteOptions;
use lofty::file::FileType;
use lofty::picture::{MimeType, Picture, PictureType};
use lofty::prelude::*;
use lofty::tag::Tag;
use lofty::tag::items::Timestamp;
use serde::{Deserialize, Serialize};

use crate::collection::collection_name;
use crate::db::SongMeta;
use crate::error::{AppError, AppResult};

/// File extensions recognised as music files.
pub const AUDIO_EXTENSIONS: &[&str] = &[
    "mp3", "flac", "m4a", "m4b", "mp4", "aac", "alac", "ogg", "oga", "opus", "wav", "wave", "aif",
    "aiff", "aifc", "wma", "ape", "wv", "mpc", "spx", "webm", "dsf",
];

/// Image file names (without extension) used as album art when a file has no embedded cover.
const FOLDER_COVER_NAMES: &[&str] = &["cover", "folder", "front", "album", "albumart"];

pub const UNKNOWN_ARTIST: &str = "Unknown Artist";
pub const UNKNOWN_ALBUM: &str = "Unknown Album";

pub fn is_audio_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn extension_of(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default()
}

fn non_empty(value: Option<std::borrow::Cow<'_, str>>) -> Option<String> {
    value
        .map(|v| v.trim().trim_matches('\0').to_string())
        .filter(|v| !v.is_empty())
}

/// Writes the picture to the cover cache (named after a hash of its content) and returns its path.
fn cache_picture(picture: &Picture, covers_dir: &Path) -> Option<String> {
    let data = picture.data();
    if data.is_empty() {
        return None;
    }
    let mut hasher = DefaultHasher::new();
    data.hash(&mut hasher);
    let ext = match picture.mime_type() {
        Some(MimeType::Png) => "png",
        Some(MimeType::Gif) => "gif",
        Some(MimeType::Bmp) => "bmp",
        Some(MimeType::Tiff) => "tiff",
        _ => "jpg",
    };
    let target = covers_dir.join(format!("{:016x}.{ext}", hasher.finish()));
    if !target.exists() {
        std::fs::create_dir_all(covers_dir).ok()?;
        std::fs::write(&target, data).ok()?;
    }
    Some(target.to_string_lossy().into_owned())
}

/// Looks for a `cover.jpg`/`folder.png`/... image next to the audio file.
pub fn find_folder_cover(dir: &Path) -> Option<String> {
    let entries = std::fs::read_dir(dir).ok()?;
    let mut best: Option<(usize, PathBuf)> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        let ext = extension_of(&path);
        if !matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
            continue;
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        if let Some(rank) = FOLDER_COVER_NAMES.iter().position(|n| *n == stem)
            && best.as_ref().is_none_or(|(r, _)| rank < *r)
        {
            best = Some((rank, path));
        }
    }
    best.map(|(_, p)| p.to_string_lossy().into_owned())
}

fn title_from_path(path: &Path) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unknown")
        .to_string()
}

/// Extracts all metadata needed by the library database from a single audio file.
///
/// Files that cannot be parsed (or have no tags) still produce an entry using the file name.
/// `folder_cover` is used when the file has no embedded artwork.
pub fn read_song_meta(path: &Path, covers_dir: &Path, folder_cover: Option<String>) -> SongMeta {
    let fs_meta = std::fs::metadata(path).ok();
    let modified = fs_meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let mut meta = SongMeta {
        path: path.to_string_lossy().into_owned(),
        title: title_from_path(path),
        artist: UNKNOWN_ARTIST.into(),
        album: UNKNOWN_ALBUM.into(),
        album_artist: UNKNOWN_ARTIST.into(),
        format: extension_of(path),
        file_size: fs_meta.map(|m| m.len() as i64).unwrap_or(0),
        modified,
        ..Default::default()
    };

    if let Ok(tagged) = lofty::read_from_path(path) {
        let props = tagged.properties();
        meta.duration = props.duration().as_secs_f64();
        meta.bitrate = props.audio_bitrate().or(props.overall_bitrate()).map(i64::from);
        meta.sample_rate = props.sample_rate().map(i64::from);

        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(t) = non_empty(tag.title()) {
                meta.title = t;
            }
            if let Some(a) = non_empty(tag.artist()) {
                meta.artist = a.clone();
                meta.album_artist = a;
            }
            if let Some(a) = non_empty(tag.album()) {
                meta.album = a;
            }
            if let Some(aa) = tag
                .get_string(ItemKey::AlbumArtist)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
            {
                meta.album_artist = aa;
            }
            if let Some(g) = non_empty(tag.genre()) {
                meta.genre = g;
            }
            meta.year = tag.date().map(|d| i64::from(d.year)).filter(|y| *y > 0);
            meta.track_number = tag.track().map(i64::from);
            meta.disc_number = tag.disk().map(i64::from);
            let picture = tag
                .get_picture_type(PictureType::CoverFront)
                .or_else(|| tag.pictures().first());
            meta.cover_path = picture.and_then(|p| cache_picture(p, covers_dir));
        }
    }
    if meta.cover_path.is_none() {
        meta.cover_path = folder_cover;
    }
    meta
}

/// Editable tag fields shown in the song editor.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditableTags {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub genre: String,
    pub year: Option<u16>,
    pub track_number: Option<u32>,
    pub track_total: Option<u32>,
    pub disc_number: Option<u32>,
    pub disc_total: Option<u32>,
    pub composer: String,
    pub comment: String,
    pub lyrics: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagInfo {
    pub tags: EditableTags,
    /// `true` when the file format supports writing tags.
    pub writable: bool,
    pub format: String,
    pub tag_type: Option<String>,
}

fn writable_file_type(path: &Path) -> Option<FileType> {
    let file_type = FileType::from_path(path)?;
    file_type
        .tag_support(file_type.primary_tag_type())
        .is_writable()
        .then_some(file_type)
}

pub fn read_tags(path: &Path) -> AppResult<TagInfo> {
    let format = extension_of(path);
    let Some(_) = writable_file_type(path) else {
        return Ok(TagInfo {
            tags: EditableTags {
                title: title_from_path(path),
                ..Default::default()
            },
            writable: false,
            format,
            tag_type: None,
        });
    };
    let tagged = lofty::read_from_path(path)?;
    let tag_type = tagged.primary_tag_type();
    let mut tags = EditableTags::default();
    if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
        let s = |v: Option<std::borrow::Cow<'_, str>>| non_empty(v).unwrap_or_default();
        let key = |k: ItemKey| tag.get_string(k).unwrap_or_default().to_string();
        tags = EditableTags {
            title: s(tag.title()),
            artist: s(tag.artist()),
            album: collection_name(&s(tag.album())),
            album_artist: key(ItemKey::AlbumArtist),
            genre: collection_name(&s(tag.genre())),
            year: tag.date().map(|d| d.year).filter(|y| *y > 0),
            track_number: tag.track(),
            track_total: tag.track_total(),
            disc_number: tag.disk(),
            disc_total: tag.disk_total(),
            composer: key(ItemKey::Composer),
            comment: s(tag.comment()),
            lyrics: tag
                .get_string(ItemKey::UnsyncLyrics)
                .or_else(|| tag.get_string(ItemKey::Lyrics))
                .unwrap_or_default()
                .to_string(),
        };
    }
    Ok(TagInfo {
        tags,
        writable: true,
        format,
        tag_type: Some(format!("{tag_type:?}")),
    })
}

/// What to do with the embedded cover art when saving tags.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", tag = "action", content = "value")]
pub enum CoverUpdate {
    #[default]
    Keep,
    Remove,
    /// Replace with the image at the given path.
    File(String),
    /// Replace with raw image bytes (e.g. downloaded thumbnails).
    #[serde(skip)]
    Bytes(Vec<u8>),
}

fn set_text(tag: &mut Tag, key: ItemKey, value: &str) {
    let value = value.trim();
    if value.is_empty() {
        tag.remove_key(key);
    } else {
        tag.insert_text(key, value.to_string());
    }
}

pub fn write_tags(path: &Path, tags: &EditableTags, cover: CoverUpdate) -> AppResult<()> {
    if writable_file_type(path).is_none() {
        return Err(AppError::Tag(format!(
            "Tag editing is not supported for .{} files",
            extension_of(path)
        )));
    }
    let mut tagged = lofty::read_from_path(path)?;
    let tag_type = tagged.primary_tag_type();
    if tagged.primary_tag().is_none() {
        tagged.insert_tag(Tag::new(tag_type));
    }
    let tag = tagged
        .primary_tag_mut()
        .ok_or_else(|| AppError::Tag("Unable to create tag".into()))?;

    set_text(tag, ItemKey::TrackTitle, &tags.title);
    set_text(tag, ItemKey::TrackArtist, &tags.artist);
    set_text(tag, ItemKey::AlbumTitle, &collection_name(&tags.album));
    set_text(tag, ItemKey::AlbumArtist, &tags.album_artist);
    set_text(tag, ItemKey::Genre, &collection_name(&tags.genre));
    set_text(tag, ItemKey::Composer, &tags.composer);
    set_text(tag, ItemKey::Comment, &tags.comment);
    tag.remove_key(ItemKey::Lyrics);
    set_text(tag, ItemKey::UnsyncLyrics, &tags.lyrics);

    match tags.year.filter(|y| *y > 0) {
        Some(year) => tag.set_date(Timestamp { year, ..Default::default() }),
        None => tag.remove_date(),
    }
    match tags.track_number.filter(|n| *n > 0) {
        Some(n) => tag.set_track(n),
        None => tag.remove_track(),
    }
    match tags.track_total.filter(|n| *n > 0) {
        Some(n) => tag.set_track_total(n),
        None => tag.remove_track_total(),
    }
    match tags.disc_number.filter(|n| *n > 0) {
        Some(n) => tag.set_disk(n),
        None => tag.remove_disk(),
    }
    match tags.disc_total.filter(|n| *n > 0) {
        Some(n) => tag.set_disk_total(n),
        None => tag.remove_disk_total(),
    }

    let new_picture = match cover {
        CoverUpdate::Keep => None,
        CoverUpdate::Remove => {
            while !tag.pictures().is_empty() {
                tag.remove_picture(0);
            }
            None
        }
        CoverUpdate::File(file) => Some(std::fs::read(file)?),
        CoverUpdate::Bytes(bytes) => Some(bytes),
    };
    if let Some(bytes) = new_picture {
        let mut picture = Picture::from_reader(&mut bytes.as_slice())
            .map_err(|e| AppError::Tag(format!("Unsupported image: {e}")))?;
        picture.set_pic_type(PictureType::CoverFront);
        while !tag.pictures().is_empty() {
            tag.remove_picture(0);
        }
        tag.push_picture(picture);
    }

    tagged.save_to_path(path, WriteOptions::default())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_audio_extensions() {
        assert!(is_audio_file(Path::new("/a/b/Song.MP3")));
        assert!(is_audio_file(Path::new("x.flac")));
        assert!(is_audio_file(Path::new("x.opus")));
        assert!(!is_audio_file(Path::new("cover.jpg")));
        assert!(!is_audio_file(Path::new("noext")));
    }

    #[test]
    fn unreadable_file_falls_back_to_file_name() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("My Song.mp3");
        std::fs::write(&file, b"not really an mp3").unwrap();
        let meta = read_song_meta(&file, dir.path(), Some("cover.jpg".into()));
        assert_eq!(meta.title, "My Song");
        assert_eq!(meta.artist, UNKNOWN_ARTIST);
        assert_eq!(meta.album, UNKNOWN_ALBUM);
        assert_eq!(meta.format, "mp3");
        assert_eq!(meta.file_size, 17);
        assert_eq!(meta.cover_path.as_deref(), Some("cover.jpg"));
    }

    #[test]
    fn folder_cover_priority() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("Folder.png"), b"x").unwrap();
        std::fs::write(dir.path().join("cover.jpg"), b"x").unwrap();
        std::fs::write(dir.path().join("random.jpg"), b"x").unwrap();
        let found = find_folder_cover(dir.path()).unwrap();
        assert!(found.ends_with("cover.jpg"));
    }

    /// Builds a tiny but valid 16-bit PCM WAV file (WAV supports RIFF INFO and ID3v2 tags).
    fn write_wav(path: &Path) {
        let samples = 800u32;
        let data_len = samples * 2;
        let mut buf = Vec::new();
        buf.extend_from_slice(b"RIFF");
        buf.extend_from_slice(&(36 + data_len).to_le_bytes());
        buf.extend_from_slice(b"WAVEfmt ");
        buf.extend_from_slice(&16u32.to_le_bytes());
        buf.extend_from_slice(&1u16.to_le_bytes()); // PCM
        buf.extend_from_slice(&1u16.to_le_bytes()); // mono
        buf.extend_from_slice(&8000u32.to_le_bytes());
        buf.extend_from_slice(&16000u32.to_le_bytes());
        buf.extend_from_slice(&2u16.to_le_bytes());
        buf.extend_from_slice(&16u16.to_le_bytes());
        buf.extend_from_slice(b"data");
        buf.extend_from_slice(&data_len.to_le_bytes());
        buf.resize(buf.len() + data_len as usize, 0);
        std::fs::write(path, buf).unwrap();
    }

    #[test]
    fn write_then_read_tags_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("track.wav");
        write_wav(&file);

        let tags = EditableTags {
            title: "Fox Song".into(),
            artist: "Foxy".into(),
            album: "THE dEn".into(),
            album_artist: "Foxy & Friends".into(),
            genre: "sYnTh WaVe".into(),
            year: Some(2024),
            track_number: Some(3),
            track_total: Some(10),
            disc_number: Some(1),
            ..Default::default()
        };
        write_tags(&file, &tags, CoverUpdate::Keep).unwrap();

        let info = read_tags(&file).unwrap();
        assert!(info.writable);
        assert_eq!(info.tags.title, "Fox Song");
        assert_eq!(info.tags.artist, "Foxy");
        assert_eq!(info.tags.album, "The Den");
        assert_eq!(info.tags.album_artist, "Foxy & Friends");
        assert_eq!(info.tags.genre, "Synth Wave");
        assert_eq!(info.tags.year, Some(2024));
        assert_eq!(info.tags.track_number, Some(3));

        let meta = read_song_meta(&file, dir.path(), None);
        assert_eq!(meta.title, "Fox Song");
        assert_eq!(meta.album, "The Den");
        assert_eq!(meta.genre, "Synth Wave");
        assert_eq!(meta.album_artist, "Foxy & Friends");
        assert_eq!(meta.year, Some(2024));
        assert!(meta.duration > 0.0);
    }

    #[test]
    fn unsupported_formats_are_read_only() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("track.wma");
        std::fs::write(&file, b"data").unwrap();
        let info = read_tags(&file).unwrap();
        assert!(!info.writable);
        assert!(write_tags(&file, &EditableTags::default(), CoverUpdate::Keep).is_err());
    }
}

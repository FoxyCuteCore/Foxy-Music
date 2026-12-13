//! SQLite persistence for the music library.
//!
//! Every scanned audio file is stored in the `songs` table together with the tag information
//! extracted from it. The rest of the app reads song information exclusively from this database.

use std::collections::HashMap;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, Row, params};
use rusqlite::functions::FunctionFlags;
use serde::{Deserialize, Serialize};

use crate::collection::{collection_key, collection_name};
use crate::error::AppResult;

/// Metadata extracted from an audio file (everything except library statistics).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SongMeta {
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub genre: String,
    pub year: Option<i64>,
    pub track_number: Option<i64>,
    pub disc_number: Option<i64>,
    pub duration: f64,
    pub bitrate: Option<i64>,
    pub sample_rate: Option<i64>,
    pub format: String,
    pub cover_path: Option<String>,
    pub file_size: i64,
    pub modified: i64,
}

/// A song as stored in the library database.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Song {
    pub id: i64,
    #[serde(flatten)]
    pub meta: SongMeta,
    pub added_at: i64,
    pub play_count: i64,
    pub last_played: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Album {
    pub name: String,
    pub album_artist: String,
    pub year: Option<i64>,
    pub song_count: i64,
    pub duration: f64,
    pub cover_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Genre {
    pub name: String,
    pub song_count: i64,
    pub album_count: i64,
    pub cover_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeData {
    pub suggested: Vec<Song>,
    pub recently_added: Vec<Song>,
    pub most_played: Vec<Song>,
    pub recently_played: Vec<Song>,
    pub albums_to_explore: Vec<Album>,
    pub total_songs: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SongQuery {
    pub search: Option<String>,
    pub sort: Option<String>,
    pub limit: Option<i64>,
}

pub fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

const SONG_COLUMNS: &str = "id, path, title, artist, album, album_artist, genre, year, track_number, \
     disc_number, duration, bitrate, sample_rate, format, cover_path, file_size, modified, added_at, \
     play_count, last_played";

fn song_from_row(row: &Row) -> rusqlite::Result<Song> {
    Ok(Song {
        id: row.get(0)?,
        meta: SongMeta {
            path: row.get(1)?,
            title: row.get(2)?,
            artist: row.get(3)?,
            album: row.get(4)?,
            album_artist: row.get(5)?,
            genre: row.get(6)?,
            year: row.get(7)?,
            track_number: row.get(8)?,
            disc_number: row.get(9)?,
            duration: row.get(10)?,
            bitrate: row.get(11)?,
            sample_rate: row.get(12)?,
            format: row.get(13)?,
            cover_path: row.get(14)?,
            file_size: row.get(15)?,
            modified: row.get(16)?,
        },
        added_at: row.get(17)?,
        play_count: row.get(18)?,
        last_played: row.get(19)?,
    })
}

fn album_from_row(row: &Row) -> rusqlite::Result<Album> {
    Ok(Album {
        name: row.get(0)?,
        album_artist: row.get(1)?,
        year: row.get(2)?,
        song_count: row.get(3)?,
        duration: row.get(4)?,
        cover_path: row.get(5)?,
    })
}

/// Escapes `%`, `_` and `\` so user input can be used safely inside a `LIKE` pattern.
pub fn like_pattern(search: &str) -> String {
    let mut out = String::with_capacity(search.len() + 2);
    out.push('%');
    for c in search.trim().chars() {
        if matches!(c, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('%');
    out
}

pub fn open(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open(path)?;
    init(&conn)?;
    Ok(conn)
}

pub fn init(conn: &Connection) -> AppResult<()> {
    conn.busy_timeout(std::time::Duration::from_secs(10))?;
    let flags = FunctionFlags::SQLITE_UTF8
        | FunctionFlags::SQLITE_DETERMINISTIC
        | FunctionFlags::SQLITE_INNOCUOUS;
    conn.create_scalar_function("collection_name", 1, flags, |ctx| {
        Ok(collection_name(ctx.get_raw(0).as_str()?))
    })?;
    conn.create_scalar_function("collection_key", 1, flags, |ctx| {
        Ok(collection_key(ctx.get_raw(0).as_str()?))
    })?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS songs (
             id            INTEGER PRIMARY KEY AUTOINCREMENT,
             path          TEXT NOT NULL UNIQUE,
             title         TEXT NOT NULL,
             artist        TEXT NOT NULL,
             album         TEXT NOT NULL,
             album_artist  TEXT NOT NULL,
             genre         TEXT NOT NULL DEFAULT '',
             year          INTEGER,
             track_number  INTEGER,
             disc_number   INTEGER,
             duration      REAL NOT NULL DEFAULT 0,
             bitrate       INTEGER,
             sample_rate   INTEGER,
             format        TEXT NOT NULL DEFAULT '',
             cover_path    TEXT,
             file_size     INTEGER NOT NULL DEFAULT 0,
             modified      INTEGER NOT NULL DEFAULT 0,
             added_at      INTEGER NOT NULL,
             play_count    INTEGER NOT NULL DEFAULT 0,
             last_played   INTEGER
         );
         CREATE INDEX IF NOT EXISTS idx_songs_artist ON songs(artist);
         CREATE TABLE IF NOT EXISTS youtube_sources (
             video_id TEXT PRIMARY KEY,
             song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE
         );",
    )?;
    let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    if version == 0 {
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(
            "UPDATE songs SET album = collection_name(album), genre = collection_name(genre)
             WHERE album != collection_name(album) OR genre != collection_name(genre);
             DROP INDEX IF EXISTS idx_songs_album;
             DROP INDEX IF EXISTS idx_songs_genre;
             CREATE INDEX idx_songs_album ON songs(collection_key(album), collection_key(album_artist));
             CREATE INDEX idx_songs_genre ON songs(collection_key(genre));
             PRAGMA user_version = 1;",
        )?;
        tx.commit()?;
    }
    Ok(())
}

/// Inserts a song or updates its metadata if the path is already known.
/// Play statistics and the `added_at` timestamp of existing songs are preserved.
pub fn upsert_song(conn: &Connection, meta: &SongMeta) -> AppResult<i64> {
    conn.execute(
        "INSERT INTO songs (path, title, artist, album, album_artist, genre, year, track_number,
             disc_number, duration, bitrate, sample_rate, format, cover_path, file_size, modified, added_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
         ON CONFLICT(path) DO UPDATE SET
             title = excluded.title, artist = excluded.artist, album = excluded.album,
             album_artist = excluded.album_artist, genre = excluded.genre, year = excluded.year,
             track_number = excluded.track_number, disc_number = excluded.disc_number,
             duration = excluded.duration, bitrate = excluded.bitrate,
             sample_rate = excluded.sample_rate, format = excluded.format,
             cover_path = excluded.cover_path, file_size = excluded.file_size,
             modified = excluded.modified",
        params![
            meta.path,
            meta.title,
            meta.artist,
            collection_name(&meta.album),
            meta.album_artist,
            collection_name(&meta.genre),
            meta.year,
            meta.track_number,
            meta.disc_number,
            meta.duration,
            meta.bitrate,
            meta.sample_rate,
            meta.format,
            meta.cover_path,
            meta.file_size,
            meta.modified,
            now_secs(),
        ],
    )?;
    let id = conn.query_row(
        "SELECT id FROM songs WHERE path = ?1",
        params![meta.path],
        |r| r.get(0),
    )?;
    Ok(id)
}

/// Returns `path -> (modified, file_size)` for every song in the library.
pub fn file_index(conn: &Connection) -> AppResult<HashMap<String, (i64, i64)>> {
    let mut stmt = conn.prepare("SELECT path, modified, file_size FROM songs")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn delete_by_path(conn: &Connection, path: &str) -> AppResult<()> {
    conn.execute("DELETE FROM songs WHERE path = ?1", params![path])?;
    Ok(())
}

fn query_songs<P: rusqlite::Params>(conn: &Connection, sql: &str, p: P) -> AppResult<Vec<Song>> {
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(p, song_from_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn sort_clause(sort: Option<&str>) -> &'static str {
    match sort.unwrap_or("title") {
        "artist" => "artist COLLATE NOCASE, album COLLATE NOCASE, disc_number, track_number",
        "album" => "album COLLATE NOCASE, disc_number, track_number, title COLLATE NOCASE",
        "added" => "added_at DESC, title COLLATE NOCASE",
        "duration" => "duration DESC",
        "plays" => "play_count DESC, title COLLATE NOCASE",
        "year" => "year DESC, album COLLATE NOCASE, track_number",
        _ => "title COLLATE NOCASE, artist COLLATE NOCASE",
    }
}

pub fn get_songs(conn: &Connection, query: &SongQuery) -> AppResult<Vec<Song>> {
    let order = sort_clause(query.sort.as_deref());
    let limit = query.limit.unwrap_or(-1);
    match query.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(search) => query_songs(
            conn,
            &format!(
                "SELECT {SONG_COLUMNS} FROM songs
                 WHERE title LIKE ?1 ESCAPE '\\' OR artist LIKE ?1 ESCAPE '\\'
                    OR collection_key(album) LIKE collection_key(?1) ESCAPE '\\'
                    OR collection_key(album_artist) LIKE collection_key(?1) ESCAPE '\\'
                    OR collection_key(genre) LIKE collection_key(?1) ESCAPE '\\'
                 ORDER BY {order} LIMIT ?2"
            ),
            params![like_pattern(search), limit],
        ),
        None => query_songs(
            conn,
            &format!("SELECT {SONG_COLUMNS} FROM songs ORDER BY {order} LIMIT ?1"),
            params![limit],
        ),
    }
}

pub fn get_song(conn: &Connection, id: i64) -> AppResult<Option<Song>> {
    Ok(conn
        .query_row(
            &format!("SELECT {SONG_COLUMNS} FROM songs WHERE id = ?1"),
            params![id],
            song_from_row,
        )
        .optional()?)
}

pub fn get_song_by_path(conn: &Connection, path: &str) -> AppResult<Option<Song>> {
    Ok(conn
        .query_row(
            &format!("SELECT {SONG_COLUMNS} FROM songs WHERE path = ?1"),
            params![path],
            song_from_row,
        )
        .optional()?)
}

pub fn set_youtube_source(conn: &Connection, video_id: &str, song_id: i64) -> AppResult<()> {
    conn.execute(
        "INSERT INTO youtube_sources (video_id, song_id) VALUES (?1, ?2)
         ON CONFLICT(video_id) DO UPDATE SET song_id = excluded.song_id",
        params![video_id, song_id],
    )?;
    Ok(())
}

pub fn get_song_by_youtube_id(conn: &Connection, video_id: &str) -> AppResult<Option<Song>> {
    Ok(conn
        .query_row(
            &format!(
                "SELECT {SONG_COLUMNS} FROM songs
                 WHERE id = (SELECT song_id FROM youtube_sources WHERE video_id = ?1)"
            ),
            params![video_id],
            song_from_row,
        )
        .optional()?)
}

pub fn get_song_by_metadata(
    conn: &Connection,
    title: &str,
    artist: &str,
    album_artist: &str,
    album: Option<&str>,
) -> AppResult<Option<Song>> {
    Ok(conn
        .query_row(
            &format!(
                "SELECT {SONG_COLUMNS} FROM songs
                 WHERE title = ?1 COLLATE NOCASE
                   AND (artist = ?2 COLLATE NOCASE OR collection_key(album_artist) = collection_key(?3))
                   AND (?4 IS NULL OR collection_key(album) = ?4)
                 ORDER BY id LIMIT 1"
            ),
            params![title, artist, album_artist, album.map(collection_key)],
            song_from_row,
        )
        .optional()?)
}

pub fn get_songs_by_ids(conn: &Connection, ids: &[i64]) -> AppResult<Vec<Song>> {
    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(song) = get_song(conn, *id)? {
            out.push(song);
        }
    }
    Ok(out)
}

const ALBUM_SELECT: &str = "SELECT album, album_artist, MAX(year), COUNT(*), SUM(duration), MAX(cover_path) FROM songs";
const ALBUM_GROUP: &str = "GROUP BY collection_key(album), collection_key(album_artist)";

pub fn get_albums(conn: &Connection, search: Option<&str>) -> AppResult<Vec<Album>> {
    let search = search.map(str::trim).filter(|s| !s.is_empty());
    let sql = match search {
        Some(_) => format!(
            "{ALBUM_SELECT} WHERE collection_key(album) LIKE collection_key(?1) ESCAPE '\\'
             OR collection_key(album_artist) LIKE collection_key(?1) ESCAPE '\\'
             {ALBUM_GROUP} ORDER BY album COLLATE NOCASE"
        ),
        None => format!("{ALBUM_SELECT} {ALBUM_GROUP} ORDER BY album COLLATE NOCASE"),
    };
    let mut stmt = conn.prepare(&sql)?;
    let rows = match search {
        Some(s) => stmt.query_map(params![like_pattern(s)], album_from_row)?,
        None => stmt.query_map([], album_from_row)?,
    };
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get_album_songs(conn: &Connection, album: &str, album_artist: &str) -> AppResult<Vec<Song>> {
    query_songs(
        conn,
        &format!(
            "SELECT {SONG_COLUMNS} FROM songs WHERE collection_key(album) = ?1 AND collection_key(album_artist) = ?2
             ORDER BY disc_number, track_number, title COLLATE NOCASE"
        ),
        params![collection_key(album), collection_key(album_artist)],
    )
}

pub fn get_genres(conn: &Connection) -> AppResult<Vec<Genre>> {
    let mut stmt = conn.prepare(
        "SELECT genre, COUNT(*), COUNT(DISTINCT collection_key(album) || char(0) || collection_key(album_artist)), MAX(cover_path)
         FROM songs WHERE genre != '' GROUP BY collection_key(genre) ORDER BY genre COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Genre {
            name: r.get(0)?,
            song_count: r.get(1)?,
            album_count: r.get(2)?,
            cover_path: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get_genre_songs(conn: &Connection, genre: &str) -> AppResult<Vec<Song>> {
    query_songs(
        conn,
        &format!(
            "SELECT {SONG_COLUMNS} FROM songs WHERE collection_key(genre) = ?1
             ORDER BY artist COLLATE NOCASE, album COLLATE NOCASE, disc_number, track_number"
        ),
        params![collection_key(genre)],
    )
}

/// Songs credited to the artist plus songs released under them as the album artist (guest tracks).
pub fn get_artist_songs(conn: &Connection, artist: &str) -> AppResult<Vec<Song>> {
    query_songs(
        conn,
        &format!(
            "SELECT {SONG_COLUMNS} FROM songs
             WHERE collection_key(artist) = ?1 OR collection_key(album_artist) = ?1
             ORDER BY album COLLATE NOCASE, album_artist COLLATE NOCASE, disc_number, track_number,
                      title COLLATE NOCASE"
        ),
        params![collection_key(artist)],
    )
}

pub fn record_play(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE songs SET play_count = play_count + 1, last_played = ?2 WHERE id = ?1",
        params![id, now_secs()],
    )?;
    Ok(())
}

/// Builds the home page: suggestions are songs from the user's favourite artists/genres that
/// haven't been played much yet, topped up with random picks from the library.
pub fn get_home(conn: &Connection) -> AppResult<HomeData> {
    let total_songs: i64 = conn.query_row("SELECT COUNT(*) FROM songs", [], |r| r.get(0))?;

    let mut suggested = query_songs(
        conn,
        &format!(
            "SELECT {SONG_COLUMNS} FROM songs
             WHERE play_count <= 2 AND (
                 artist IN (SELECT artist FROM songs WHERE play_count > 0
                            GROUP BY artist ORDER BY SUM(play_count) DESC LIMIT 5)
                 OR (genre != '' AND collection_key(genre) IN (SELECT collection_key(genre) FROM songs WHERE play_count > 0 AND genre != ''
                            GROUP BY collection_key(genre) ORDER BY SUM(play_count) DESC LIMIT 3)))
             ORDER BY RANDOM() LIMIT 20"
        ),
        [],
    )?;
    if suggested.len() < 20 {
        let existing: Vec<i64> = suggested.iter().map(|s| s.id).collect();
        let extra = query_songs(
            conn,
            &format!("SELECT {SONG_COLUMNS} FROM songs ORDER BY RANDOM() LIMIT 40"),
            [],
        )?;
        suggested.extend(
            extra
                .into_iter()
                .filter(|s| !existing.contains(&s.id))
                .take(20 - existing.len()),
        );
    }

    let recently_added = query_songs(
        conn,
        &format!("SELECT {SONG_COLUMNS} FROM songs ORDER BY added_at DESC, id DESC LIMIT 20"),
        [],
    )?;
    let most_played = query_songs(
        conn,
        &format!(
            "SELECT {SONG_COLUMNS} FROM songs WHERE play_count > 0
             ORDER BY play_count DESC, last_played DESC LIMIT 20"
        ),
        [],
    )?;
    let recently_played = query_songs(
        conn,
        &format!(
            "SELECT {SONG_COLUMNS} FROM songs WHERE last_played IS NOT NULL
             ORDER BY last_played DESC LIMIT 20"
        ),
        [],
    )?;
    let mut stmt = conn.prepare(&format!(
        "{ALBUM_SELECT} {ALBUM_GROUP} ORDER BY RANDOM() LIMIT 12"
    ))?;
    let albums_to_explore = stmt
        .query_map([], album_from_row)?
        .collect::<Result<_, _>>()?;

    Ok(HomeData {
        suggested,
        recently_added,
        most_played,
        recently_played,
        albums_to_explore,
        total_songs,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        init(&conn).unwrap();
        conn
    }

    fn meta(path: &str, title: &str, artist: &str, album: &str, genre: &str, track: i64) -> SongMeta {
        SongMeta {
            path: path.into(),
            title: title.into(),
            artist: artist.into(),
            album: album.into(),
            album_artist: artist.into(),
            genre: genre.into(),
            track_number: Some(track),
            duration: 180.0,
            format: "mp3".into(),
            ..Default::default()
        }
    }

    #[test]
    fn upsert_preserves_play_stats() {
        let conn = memory_db();
        let id = upsert_song(&conn, &meta("/m/a.mp3", "A", "X", "Al", "Rock", 1)).unwrap();
        record_play(&conn, id).unwrap();
        let id2 = upsert_song(&conn, &meta("/m/a.mp3", "A2", "X", "b SIDE", "ALT rock", 1)).unwrap();
        assert_eq!(id, id2);
        let song = get_song(&conn, id).unwrap().unwrap();
        assert_eq!(song.meta.title, "A2");
        assert_eq!(song.meta.album, "B Side");
        assert_eq!(song.meta.genre, "Alt Rock");
        assert_eq!(song.play_count, 1);
        assert!(song.last_played.is_some());
    }

    #[test]
    fn search_albums_and_genres() {
        let conn = memory_db();
        upsert_song(&conn, &meta("/m/1.mp3", "Song One", "Foxy", "First", "Pop", 2)).unwrap();
        upsert_song(&conn, &meta("/m/2.mp3", "Song Two", "Foxy", "First", "Pop", 1)).unwrap();
        upsert_song(&conn, &meta("/m/3.mp3", "100% Fun", "Other", "Second", "Rock", 1)).unwrap();
        upsert_song(&conn, &meta("/m/4.mp3", "No genre", "Other", "Second", "", 2)).unwrap();

        let q = SongQuery { search: Some("foxy".into()), ..Default::default() };
        assert_eq!(get_songs(&conn, &q).unwrap().len(), 2);

        // `%` must be treated literally.
        let q = SongQuery { search: Some("100%".into()), ..Default::default() };
        assert_eq!(get_songs(&conn, &q).unwrap().len(), 1);

        let albums = get_albums(&conn, None).unwrap();
        assert_eq!(albums.len(), 2);
        assert_eq!(albums[0].name, "First");
        assert_eq!(albums[0].song_count, 2);

        let tracks = get_album_songs(&conn, "First", "Foxy").unwrap();
        assert_eq!(tracks[0].meta.title, "Song Two");

        let genres = get_genres(&conn).unwrap();
        assert_eq!(genres.len(), 2);
        assert_eq!(get_genre_songs(&conn, "Rock").unwrap().len(), 1);

        let home = get_home(&conn).unwrap();
        assert_eq!(home.total_songs, 4);
        assert_eq!(home.suggested.len(), 4);
        assert!(home.most_played.is_empty());
    }

    #[test]
    fn case_variants_share_collections_but_not_across_album_artists() {
        let conn = memory_db();
        let first = meta("a", "mY sONG", "aRtIst", "l'ÉTÉ (AFTER-HOURS)", "sYnTh/pOP", 1);
        let id = upsert_song(&conn, &first).unwrap();
        upsert_song(&conn, &meta("b", "B", "ARTIST", "L'été (after-hours)", "Synth/POP", 2)).unwrap();
        upsert_song(&conn, &meta("c", "C", "Other", "L'ÉTÉ (AFTER-HOURS)", "SYNTH/pop", 1)).unwrap();

        let stored = get_song(&conn, id).unwrap().unwrap().meta;
        assert_eq!((stored.album.as_str(), stored.genre.as_str()), ("L'été (After-Hours)", "Synth/Pop"));
        assert_eq!((stored.artist, stored.title), (first.artist, first.title));
        let albums = get_albums(&conn, Some("éTé")).unwrap();
        assert_eq!(albums.len(), 2);
        assert_eq!(get_home(&conn).unwrap().albums_to_explore.len(), 2);
        assert_eq!(get_album_songs(&conn, "L'Été (AFTER-Hours)", "artist").unwrap().len(), 2);
        let genres = get_genres(&conn).unwrap();
        assert_eq!(genres.len(), 1);
        assert_eq!((genres[0].song_count, genres[0].album_count), (3, 2));
        assert_eq!(get_genre_songs(&conn, "synth/pop").unwrap().len(), 3);
        let q = SongQuery { search: Some("TÉ (".into()), ..Default::default() };
        assert_eq!(get_songs(&conn, &q).unwrap().len(), 3);
    }

    #[test]
    fn artist_songs_match_credit_or_album_artist_exactly_ignoring_case() {
        let conn = memory_db();
        upsert_song(&conn, &meta("/m/1.mp3", "Second", "Foxy", "Beta", "", 2)).unwrap();
        upsert_song(&conn, &meta("/m/2.mp3", "First", "FOXY", "Beta", "", 1)).unwrap();
        let mut guest = meta("/m/3.mp3", "Guest", "Kit", "Alpha", "", 1);
        guest.album_artist = "foxy".into();
        upsert_song(&conn, &guest).unwrap();
        let mut duet = meta("/m/4.mp3", "Duet", "Foxy, Kit", "Gamma", "", 1);
        duet.album_artist = "Foxy".into();
        upsert_song(&conn, &duet).unwrap();
        upsert_song(&conn, &meta("/m/5.mp3", "Other", "Someone", "Delta", "", 1)).unwrap();

        let titles = |artist: &str| -> Vec<String> {
            get_artist_songs(&conn, artist)
                .unwrap()
                .into_iter()
                .map(|song| song.meta.title)
                .collect()
        };
        assert_eq!(titles("fOxY"), ["Guest", "First", "Second", "Duet"]);
        assert_eq!(titles("Kit"), ["Guest"]);
        assert_eq!(titles("foxy, KIT"), ["Duet"]);
        assert!(titles("Fox").is_empty());
        assert!(titles("%").is_empty());
    }

    #[test]
    fn migrates_old_names_without_losing_song_identity_or_history() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("library.db");
        let conn = open(&path).unwrap();
        let id = upsert_song(&conn, &meta("a", "A", "X", "Old Name", "", 1)).unwrap();
        record_play(&conn, id).unwrap();
        set_youtube_source(&conn, "video", id).unwrap();
        let before = get_song(&conn, id).unwrap().unwrap();
        conn.execute_batch("UPDATE songs SET album = 'OLD name', genre = 'alt-ROCK';
                            PRAGMA user_version = 0;").unwrap();
        drop(conn);

        let conn = open(&path).unwrap();
        let mut expected = before;
        expected.meta.genre = "Alt-Rock".into();
        assert_eq!(get_song_by_youtube_id(&conn, "video").unwrap(), Some(expected));
        let changes = conn.total_changes();
        init(&conn).unwrap();
        assert_eq!(conn.total_changes(), changes);
    }

    #[test]
    fn file_index_and_delete() {
        let conn = memory_db();
        let mut m = meta("/m/1.mp3", "S", "A", "B", "", 1);
        m.modified = 42;
        m.file_size = 7;
        upsert_song(&conn, &m).unwrap();
        let idx = file_index(&conn).unwrap();
        assert_eq!(idx.get("/m/1.mp3"), Some(&(42, 7)));
        delete_by_path(&conn, "/m/1.mp3").unwrap();
        assert!(file_index(&conn).unwrap().is_empty());
    }

    #[test]
    fn like_pattern_escapes() {
        assert_eq!(like_pattern(" a_b%c\\ "), "%a\\_b\\%c\\\\%");
    }
}

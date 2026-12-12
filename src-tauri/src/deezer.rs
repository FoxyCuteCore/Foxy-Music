//! Genre lookup using Deezer's public track search and album metadata.

use std::time::Duration;

use reqwest::{Client, RequestBuilder};
use serde::{Deserialize, de::DeserializeOwned};

use crate::collection::{collection_key, collection_name};
use crate::error::{AppError, AppResult};

const API: &str = "https://api.deezer.com";

#[derive(Deserialize)]
struct List<T> {
    data: Vec<T>,
}

#[derive(Deserialize)]
struct Named {
    name: String,
}

#[derive(Deserialize)]
struct AlbumRef {
    id: u64,
    title: String,
}

#[derive(Deserialize)]
struct Track {
    title: String,
    artist: Named,
    album: AlbumRef,
}

#[derive(Deserialize)]
struct Album {
    genres: List<Named>,
}

#[derive(Deserialize)]
struct ApiError {
    message: String,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Reply<T> {
    Error { error: ApiError },
    Data(T),
}

async fn fetch<T: DeserializeOwned>(request: RequestBuilder) -> AppResult<T> {
    let response = request
        .timeout(Duration::from_secs(5))
        .send()
        .await?
        .error_for_status()?;
    match response.json::<Reply<T>>().await? {
        Reply::Data(data) => Ok(data),
        Reply::Error { error } => Err(AppError::msg(format!("Deezer: {}", error.message))),
    }
}

fn matching_album(tracks: &[Track], title: &str, artist: &str, album: &str) -> Option<u64> {
    let title = title.trim().to_lowercase();
    let artist = artist.trim().to_lowercase();
    let album = collection_key(album.trim());
    tracks
        .iter()
        .filter(|t| t.title.to_lowercase() == title && t.artist.name.to_lowercase() == artist)
        .min_by_key(|t| collection_key(&t.album.title) != album)
        .map(|t| t.album.id)
}

pub async fn lookup_genre(
    client: &Client,
    title: &str,
    artist: &str,
    album: &str,
) -> AppResult<String> {
    let title = title.trim();
    let artist = artist.trim();
    if title.is_empty() || artist.is_empty() {
        return Err(AppError::msg(
            "Enter a title and artist to look up the genre.",
        ));
    }
    let query = format!(
        "artist:\"{}\" track:\"{}\"",
        artist.replace('"', " "),
        title.replace('"', " ")
    );
    let tracks: List<Track> = fetch(
        client
            .get(format!("{API}/search/track"))
            .query(&[("q", query)]),
    )
    .await?;
    let id = matching_album(&tracks.data, title, artist, album)
        .ok_or_else(|| AppError::msg("No matching track found on Deezer."))?;
    let album: Album = fetch(client.get(format!("{API}/album/{id}"))).await?;
    album
        .genres
        .data
        .into_iter()
        .map(|genre| collection_name(&genre.name))
        .find(|name| !name.is_empty())
        .ok_or_else(|| AppError::msg("Deezer lists no genre for this album."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "live Deezer API"]
    fn live_lookup_reads_album_genre() {
        let genre = tauri::async_runtime::block_on(lookup_genre(
            &crate::youtube::http_client(),
            "One More Time",
            "Daft Punk",
            "Discovery",
        ))
        .unwrap();
        assert_eq!(genre, "Electro");
    }

    #[test]
    fn matches_song_and_prefers_its_release() {
        let tracks: List<Track> = serde_json::from_str(
            r#"{"data":[
            {"title":"Song","artist":{"name":"Other"},"album":{"id":1,"title":"Album"}},
            {"title":"Song (Remix)","artist":{"name":"Artist"},"album":{"id":2,"title":"Album"}},
            {"title":"Song","artist":{"name":"Artist"},"album":{"id":3,"title":"Compilation"}},
            {"title":"Song","artist":{"name":"Artist"},"album":{"id":4,"title":"Album"}}
        ]}"#,
        )
        .unwrap();
        assert_eq!(
            matching_album(&tracks.data, " song ", "ARTIST", "album"),
            Some(4)
        );
        assert_eq!(matching_album(&tracks.data, "Song", "Artist", ""), Some(3));
        assert_eq!(matching_album(&tracks.data, "Song", "Unknown", ""), None);
        assert_eq!(matching_album(&tracks.data, "Other", "Artist", ""), None);
    }
}

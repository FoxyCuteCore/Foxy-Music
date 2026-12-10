//! YouTube Music search (InnerTube API) and audio downloads.
//!
//! Search uses the public `WEB_REMIX` InnerTube client that powers music.youtube.com.
//! Downloads use `yt-dlp` when it is available (desktop), otherwise a built-in downloader that
//! requests the audio-only M4A (AAC) stream so the file can be tagged afterwards.

use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;

use crate::error::{AppError, AppResult};
use crate::playlists::sanitize_file_name;

const MUSIC_ORIGIN: &str = "https://music.youtube.com";
const WEB_REMIX_VERSION: &str = "1.20250101.01.00";
const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/// Search filter for "Songs" (as used by music.youtube.com).
const SONGS_FILTER: &str = "EgWKAQIIAWoMEA4QChADEAQQCRAF";

const VR_CLIENT_VERSION: &str = "1.60.19";
const VR_UA: &str = "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip";

const CHUNK_SIZE: u64 = 4 * 1024 * 1024;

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
            .filter(|a| !a.trim().is_empty())
            .unwrap_or_else(|| self.title.clone())
    }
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

/// Collects every object stored under `key` anywhere inside `value`.
fn collect_key<'a>(value: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match value {
        Value::Object(map) => {
            for (k, v) in map {
                if k == key {
                    out.push(v);
                } else {
                    collect_key(v, key, out);
                }
            }
        }
        Value::Array(items) => items.iter().for_each(|v| collect_key(v, key, out)),
        _ => {}
    }
}

fn find_first_str<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    let mut found = Vec::new();
    collect_key(value, key, &mut found);
    found.into_iter().find_map(Value::as_str)
}

fn column_runs(renderer: &Value, index: usize) -> Vec<&Value> {
    renderer["flexColumns"][index]["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"]
        .as_array()
        .map(|a| a.iter().collect())
        .unwrap_or_default()
}

fn page_type(run: &Value) -> Option<&str> {
    run["navigationEndpoint"]["browseEndpoint"]["browseEndpointContextSupportedConfigs"]
        ["browseEndpointContextMusicConfig"]["pageType"]
        .as_str()
}

pub fn parse_duration(text: &str) -> Option<u32> {
    let parts: Vec<&str> = text.trim().split(':').collect();
    if parts.len() < 2 || parts.len() > 3 {
        return None;
    }
    parts.iter().try_fold(0u32, |acc, p| {
        if p.is_empty() || !p.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        Some(acc * 60 + p.parse::<u32>().ok()?)
    })
}

/// Returns a larger version of a googleusercontent thumbnail URL.
pub fn hi_res_thumbnail(url: &str) -> String {
    if url.contains("googleusercontent.com")
        && let Some(idx) = url.rfind('=')
    {
        return format!("{}=w544-h544-l90-rj", &url[..idx]);
    }
    url.to_string()
}

fn parse_item(renderer: &Value) -> Option<YtTrack> {
    let video_id = renderer["playlistItemData"]["videoId"]
        .as_str()
        .or_else(|| find_first_str(&renderer["overlay"], "videoId"))
        .or_else(|| find_first_str(&renderer["flexColumns"], "videoId"))?
        .to_string();
    let title = column_runs(renderer, 0)
        .iter()
        .filter_map(|r| r["text"].as_str())
        .collect::<String>();
    if title.is_empty() {
        return None;
    }

    // Second column: "Artist & Artist • Album • 3:45" (optionally prefixed with "Song • ").
    let runs = column_runs(renderer, 1);
    let mut groups: Vec<Vec<&Value>> = vec![Vec::new()];
    for run in runs {
        if run["text"].as_str().map(str::trim) == Some("•") {
            groups.push(Vec::new());
        } else if let Some(last) = groups.last_mut() {
            last.push(run);
        }
    }
    let mut artists: Vec<String> = Vec::new();
    let mut album = None;
    let mut duration = None;
    for run in groups.iter().flatten() {
        let text = run["text"].as_str().unwrap_or_default().trim().to_string();
        match page_type(run) {
            Some("MUSIC_PAGE_TYPE_ARTIST") | Some("MUSIC_PAGE_TYPE_USER_CHANNEL") => artists.push(text),
            Some("MUSIC_PAGE_TYPE_ALBUM") => album = Some(text),
            _ => {
                if parse_duration(&text).is_some() {
                    duration = Some(text);
                }
            }
        }
    }
    if artists.is_empty() {
        // Artists without a channel link: use the first group that isn't a type label.
        let skip_labels = ["Song", "Video", "Episode", "Single", "EP", "Album"];
        if let Some(group) = groups
            .iter()
            .find(|g| {
                let t: String = g.iter().filter_map(|r| r["text"].as_str()).collect();
                !t.trim().is_empty() && !skip_labels.contains(&t.trim()) && parse_duration(&t).is_none()
            })
        {
            let text: String = group.iter().filter_map(|r| r["text"].as_str()).collect();
            artists = text
                .split([',', '&'])
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
        }
    }
    let thumbnail = renderer["thumbnail"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
        .as_array()
        .and_then(|t| t.last())
        .and_then(|t| t["url"].as_str())
        .map(hi_res_thumbnail);

    Some(YtTrack {
        video_id,
        title,
        duration_seconds: duration.as_deref().and_then(parse_duration),
        duration,
        artists,
        album,
        thumbnail,
    })
}

/// Parses an InnerTube music search response into tracks.
pub fn parse_search_response(response: &Value) -> Vec<YtTrack> {
    let mut renderers = Vec::new();
    collect_key(response, "musicResponsiveListItemRenderer", &mut renderers);
    let mut seen = std::collections::HashSet::new();
    renderers
        .into_iter()
        .filter_map(parse_item)
        .filter(|t| seen.insert(t.video_id.clone()))
        .collect()
}

pub async fn search(client: &reqwest::Client, query: &str) -> AppResult<Vec<YtTrack>> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let body = json!({
        "context": { "client": {
            "clientName": "WEB_REMIX",
            "clientVersion": WEB_REMIX_VERSION,
            "hl": "en",
            "gl": "US"
        }},
        "query": query,
        "params": SONGS_FILTER,
    });
    let response: Value = client
        .post(format!("{MUSIC_ORIGIN}/youtubei/v1/search?prettyPrint=false"))
        .header("Origin", MUSIC_ORIGIN)
        .header("Referer", format!("{MUSIC_ORIGIN}/"))
        .header("X-YouTube-Client-Name", "67")
        .header("X-YouTube-Client-Version", WEB_REMIX_VERSION)
        .json(&body)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(parse_search_response(&response))
}

#[derive(Debug, Clone, PartialEq)]
pub struct AudioStream {
    pub url: String,
    pub content_length: Option<u64>,
    pub bitrate: u64,
}

/// Picks the best audio-only MP4 (AAC) stream from an InnerTube player response.
pub fn pick_audio_stream(player: &Value) -> AppResult<AudioStream> {
    let status = player["playabilityStatus"]["status"].as_str().unwrap_or("UNKNOWN");
    if status != "OK" {
        let reason = player["playabilityStatus"]["reason"]
            .as_str()
            .unwrap_or("video is not playable");
        return Err(AppError::msg(format!("YouTube: {reason} ({status})")));
    }
    player["streamingData"]["adaptiveFormats"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|f| {
            f["mimeType"].as_str().is_some_and(|m| m.starts_with("audio/mp4")) && f["url"].is_string()
        })
        .map(|f| AudioStream {
            url: f["url"].as_str().unwrap_or_default().to_string(),
            content_length: f["contentLength"].as_str().and_then(|s| s.parse().ok()),
            bitrate: f["bitrate"].as_u64().unwrap_or(0),
        })
        .max_by_key(|s| s.bitrate)
        .ok_or_else(|| AppError::msg("No downloadable M4A audio stream was found for this song"))
}

async fn fetch_player(client: &reqwest::Client, video_id: &str) -> AppResult<Value> {
    let body = json!({
        "context": { "client": {
            "clientName": "ANDROID_VR",
            "clientVersion": VR_CLIENT_VERSION,
            "deviceMake": "Oculus",
            "deviceModel": "Quest 3",
            "androidSdkVersion": 32,
            "osName": "Android",
            "osVersion": "12L",
            "hl": "en",
            "gl": "US"
        }},
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true,
    });
    Ok(client
        .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
        .header("User-Agent", VR_UA)
        .header("X-YouTube-Client-Name", "28")
        .header("X-YouTube-Client-Version", VR_CLIENT_VERSION)
        .json(&body)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?)
}

/// Downloads the audio stream to `target` in chunks, reporting `(downloaded, total)`.
async fn download_builtin(
    client: &reqwest::Client,
    video_id: &str,
    target: &Path,
    progress: &(dyn Fn(u64, u64) + Send + Sync),
) -> AppResult<()> {
    let player = fetch_player(client, video_id).await?;
    let stream = pick_audio_stream(&player)?;
    let mut file = tokio::fs::File::create(target).await?;
    let mut downloaded: u64 = 0;
    let mut total = stream.content_length.unwrap_or(0);
    loop {
        let end = downloaded + CHUNK_SIZE - 1;
        let resp = client
            .get(&stream.url)
            .header("User-Agent", VR_UA)
            .header("Range", format!("bytes={downloaded}-{end}"))
            .send()
            .await?
            .error_for_status()?;
        if total == 0 {
            total = resp
                .headers()
                .get("content-range")
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.rsplit('/').next())
                .and_then(|v| v.parse().ok())
                .unwrap_or(0);
        }
        let mut body = resp.bytes_stream();
        let mut received_in_chunk = 0u64;
        while let Some(bytes) = body.next().await {
            let bytes = bytes?;
            file.write_all(&bytes).await?;
            downloaded += bytes.len() as u64;
            received_in_chunk += bytes.len() as u64;
            progress(downloaded, total);
        }
        if received_in_chunk == 0 || (total > 0 && downloaded >= total) || total == 0 {
            break;
        }
    }
    file.flush().await?;
    if downloaded == 0 {
        return Err(AppError::msg("Download failed: no data received"));
    }
    Ok(())
}

/// Finds a usable `yt-dlp` executable (explicit setting first, then `PATH`).
pub fn find_ytdlp(configured: Option<&str>) -> Option<PathBuf> {
    if cfg!(mobile) {
        return None;
    }
    if let Some(p) = configured.map(PathBuf::from).filter(|p| p.is_file()) {
        return Some(p);
    }
    let exe = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };
    std::env::var_os("PATH").and_then(|paths| {
        std::env::split_paths(&paths)
            .map(|dir| dir.join(exe))
            .find(|p| p.is_file())
    })
}

async fn download_ytdlp(ytdlp: &Path, video_id: &str, target: &Path) -> AppResult<()> {
    let mut cmd = std::process::Command::new(ytdlp);
    cmd.args([
        "-f",
        "bestaudio[ext=m4a]",
        "--no-playlist",
        "--no-part",
        "--quiet",
        "--force-overwrites",
        "-o",
    ])
    .arg(target)
    .arg(format!("https://music.youtube.com/watch?v={video_id}"));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let output = tauri::async_runtime::spawn_blocking(move || cmd.output())
        .await
        .map_err(|e| AppError::msg(e.to_string()))??;
    if output.status.success() && target.is_file() {
        Ok(())
    } else {
        Err(AppError::msg(format!(
            "yt-dlp failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )))
    }
}

/// `<music>/<Album Artist>/<Album>/<Title>.m4a`
pub fn target_path(root: &Path, track: &YtTrack) -> PathBuf {
    root.join(sanitize_file_name(&track.album_artist()))
        .join(sanitize_file_name(&track.album_name()))
        .join(format!("{}.m4a", sanitize_file_name(&track.title)))
}

/// Downloads `track` into the music folder and writes its tags. Returns the final file path.
pub async fn download(
    client: &reqwest::Client,
    root: &Path,
    track: &YtTrack,
    ytdlp: Option<PathBuf>,
    progress: &(dyn Fn(DownloadProgress) + Send + Sync),
) -> AppResult<PathBuf> {
    if track.video_id.is_empty()
        || !track
            .video_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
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

    let report = |stage: &str, downloaded: u64, total: u64, message: Option<String>| {
        progress(DownloadProgress {
            video_id: track.video_id.clone(),
            stage: stage.into(),
            downloaded,
            total,
            message,
        })
    };
    report("downloading", 0, 0, None);

    let mut result = Err(AppError::msg("No downloader available"));
    if let Some(ytdlp) = ytdlp {
        result = download_ytdlp(&ytdlp, &track.video_id, &temp).await;
    }
    if result.is_err() {
        let on_chunk = |d: u64, t: u64| report("downloading", d, t, None);
        result = download_builtin(client, &track.video_id, &temp, &on_chunk).await;
    }
    if let Err(e) = result {
        let _ = tokio::fs::remove_file(&temp).await;
        return Err(e);
    }

    report("tagging", 0, 0, None);
    let cover = match &track.thumbnail {
        Some(url) => match client.get(url).send().await.and_then(|r| r.error_for_status()) {
            Ok(resp) => resp.bytes().await.ok().map(|b| b.to_vec()),
            Err(_) => None,
        },
        None => None,
    };
    let tags = crate::tags::EditableTags {
        title: track.title.clone(),
        artist: track.artist_display(),
        album: track.album_name(),
        album_artist: track.album_artist(),
        comment: format!("https://music.youtube.com/watch?v={}", track.video_id),
        ..Default::default()
    };
    let tag_result = match cover {
        Some(bytes) => crate::tags::write_tags(&temp, &tags, crate::tags::CoverUpdate::Bytes(bytes))
            .or_else(|_| crate::tags::write_tags(&temp, &tags, crate::tags::CoverUpdate::Keep)),
        None => crate::tags::write_tags(&temp, &tags, crate::tags::CoverUpdate::Keep),
    };
    if let Err(e) = tag_result {
        log::warn!("Unable to tag downloaded file: {e}");
    }
    tokio::fs::rename(&temp, &target).await?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(text: &str, page: Option<&str>) -> Value {
        match page {
            Some(p) => json!({"text": text, "navigationEndpoint": {"browseEndpoint": {
                "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": p}}}}}),
            None => json!({"text": text}),
        }
    }

    fn item(id: &str, title: &str, runs: Vec<Value>) -> Value {
        json!({"musicResponsiveListItemRenderer": {
            "playlistItemData": {"videoId": id},
            "thumbnail": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [
                {"url": "https://lh3.googleusercontent.com/abc=w60-h60-l90-rj"},
                {"url": "https://lh3.googleusercontent.com/abc=w120-h120-l90-rj"}
            ]}}},
            "flexColumns": [
                {"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": title}]}}},
                {"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": runs}}}
            ]
        }})
    }

    #[test]
    fn parses_search_results() {
        let response = json!({"contents": {"tabbedSearchResultsRenderer": {"tabs": [{"tabRenderer": {
            "content": {"sectionListRenderer": {"contents": [{"musicShelfRenderer": {"contents": [
                item("abc123", "Fox Dance", vec![
                    run("Foxy", Some("MUSIC_PAGE_TYPE_ARTIST")), run(" & ", None),
                    run("Kit", Some("MUSIC_PAGE_TYPE_ARTIST")), run(" • ", None),
                    run("Den Album", Some("MUSIC_PAGE_TYPE_ALBUM")), run(" • ", None), run("3:45", None)
                ]),
                item("abc123", "Duplicate", vec![]),
                item("xyz789", "No Links", vec![
                    run("Song", None), run(" • ", None), run("Solo Artist", None),
                    run(" • ", None), run("1:02:03", None)
                ]),
            ]}}]}}}}]}}});
        let tracks = parse_search_response(&response);
        assert_eq!(tracks.len(), 2);
        let t = &tracks[0];
        assert_eq!(t.video_id, "abc123");
        assert_eq!(t.title, "Fox Dance");
        assert_eq!(t.artists, vec!["Foxy", "Kit"]);
        assert_eq!(t.album.as_deref(), Some("Den Album"));
        assert_eq!(t.duration_seconds, Some(225));
        assert_eq!(
            t.thumbnail.as_deref(),
            Some("https://lh3.googleusercontent.com/abc=w544-h544-l90-rj")
        );
        let t = &tracks[1];
        assert_eq!(t.artists, vec!["Solo Artist"]);
        assert_eq!(t.album, None);
        assert_eq!(t.album_name(), "No Links");
        assert_eq!(t.duration_seconds, Some(3723));
    }

    #[test]
    fn durations() {
        assert_eq!(parse_duration("0:59"), Some(59));
        assert_eq!(parse_duration("10:00"), Some(600));
        assert_eq!(parse_duration("abc"), None);
        assert_eq!(parse_duration("1:x"), None);
    }

    #[test]
    fn picks_best_m4a_stream() {
        let player = json!({"playabilityStatus": {"status": "OK"}, "streamingData": {"adaptiveFormats": [
            {"mimeType": "video/mp4", "url": "v", "bitrate": 999999},
            {"mimeType": "audio/webm; codecs=\"opus\"", "url": "o", "bitrate": 160000},
            {"mimeType": "audio/mp4; codecs=\"mp4a.40.5\"", "url": "low", "bitrate": 48000},
            {"mimeType": "audio/mp4; codecs=\"mp4a.40.2\"", "url": "high", "bitrate": 130000, "contentLength": "12345"}
        ]}});
        let s = pick_audio_stream(&player).unwrap();
        assert_eq!(s.url, "high");
        assert_eq!(s.content_length, Some(12345));

        let blocked = json!({"playabilityStatus": {"status": "LOGIN_REQUIRED", "reason": "Sign in"}});
        assert!(pick_audio_stream(&blocked).unwrap_err().to_string().contains("Sign in"));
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
        let p = target_path(Path::new("/music"), &track);
        assert_eq!(
            p,
            Path::new("/music").join("AC_DC").join("Live_ 1991").join("What_ Song.m4a")
        );
    }
}

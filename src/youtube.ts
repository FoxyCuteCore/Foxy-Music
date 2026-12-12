import { invoke } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { Constants, Innertube, Platform } from "youtubei.js/web";

export interface YtTrack {
  videoId: string;
  title: string;
  artists: string[];
  album: string | null;
  duration: string | null;
  durationSeconds: number | null;
  thumbnail: string | null;
}

export interface YoutubeAudioStream {
  url: string;
  contentLength: number | null;
}

interface YoutubeMusicItem {
  id?: string;
  title?: string;
  duration?: {
    text: string;
    seconds: number;
  };
  artists?: {
    name: string;
  }[];
  album?: {
    name: string;
  } | null;
  thumbnails?: {
    url: string;
    width: number;
    height: number;
  }[];
}

const YOUTUBE_ORIGIN = "https://www.youtube.com";
const AUDIO_CHUNK_SIZE = 1024 * 1024;
const YOUTUBE_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function youtubeRequestHeaders(
  input: URL | Request | string,
  init?: RequestInit,
): Headers {
  const url = new URL(input instanceof Request ? input.url : input);
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init?.headers).forEach((value, name) => headers.set(name, value));

  const isYoutube = url.hostname === "www.youtube.com" || url.hostname.endsWith(".youtube.com");
  const isMedia = url.hostname === "googlevideo.com" || url.hostname.endsWith(".googlevideo.com");
  if (isYoutube) {
    if (!headers.has("User-Agent")) headers.set("User-Agent", YOUTUBE_USER_AGENT);
    headers.set("Origin", YOUTUBE_ORIGIN);
    headers.set("Referer", `${YOUTUBE_ORIGIN}/`);
  } else if (isMedia) {
    headers.set("User-Agent", Constants.CLIENTS.VISIONOS.USER_AGENT);
    headers.set("Origin", YOUTUBE_ORIGIN);
    headers.set("Referer", `${YOUTUBE_ORIGIN}/`);
  }

  return headers;
}

async function youtubeFetch(
  input: URL | Request | string,
  init?: RequestInit,
): Promise<Response> {
  return tauriFetch(input, {
    ...init,
    headers: youtubeRequestHeaders(input, init),
  });
}

// YouTube.js extracts the small player-script fragment needed to decipher stream URLs.
Platform.shim.eval = async (script) => new Function(script.output)();

let clientPromise: Promise<Innertube> | null = null;

function getClient(): Promise<Innertube> {
  if (!clientPromise) {
    clientPromise = Innertube.create({
      fetch: youtubeFetch,
      user_agent: YOUTUBE_USER_AGENT,
      retrieve_player: true,
    }).catch((error) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

export function highResolutionThumbnail(url: string): string {
  if (!url.includes("googleusercontent.com") && !url.includes("ytimg.com")) {
    return url;
  }
  return url.replace(/=w\d+-h\d+[^&]*/, "=w544-h544-l90-rj");
}

export function parseYoutubeSearchItems(items: readonly YoutubeMusicItem[]): YtTrack[] {
  const seen = new Set<string>();
  const tracks: YtTrack[] = [];

  for (const item of items) {
    if (!item.id || !item.title || seen.has(item.id)) continue;
    seen.add(item.id);

    const thumbnail = item.thumbnails
      ? [...item.thumbnails].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      : undefined;

    tracks.push({
      videoId: item.id,
      title: item.title,
      artists: item.artists?.map((artist) => artist.name).filter(Boolean) ?? [],
      album: item.album?.name ?? null,
      duration: item.duration?.text ?? null,
      durationSeconds: item.duration?.seconds ?? null,
      thumbnail: thumbnail ? highResolutionThumbnail(thumbnail.url) : null,
    });
  }

  return tracks;
}

export async function searchYoutube(query: string): Promise<YtTrack[]> {
  const normalized = query.trim();
  if (!normalized) return [];

  const youtube = await getClient();
  const search = await youtube.music.search(normalized, { type: "song" });
  return parseYoutubeSearchItems(search.songs?.contents ?? []);
}

export async function resolveYoutubeAudio(videoId: string): Promise<YoutubeAudioStream> {
  const youtube = await getClient();
  // WEB_REMIX can return URLs restricted to preview-sized ranges without playback attestation.
  const info = await youtube.getBasicInfo(videoId, { client: "VISIONOS" });
  const format = info.chooseFormat({
    type: "audio",
    format: "mp4",
    quality: "best",
  });

  if (!format.mime_type.startsWith("audio/mp4")) {
    throw new Error("YouTube.js did not return an M4A audio stream");
  }

  const decipheredUrl = await format.decipher(youtube.session.player);
  if (!decipheredUrl) {
    throw new Error("YouTube.js could not decipher the audio stream URL");
  }
  const url = new URL(decipheredUrl);
  url.searchParams.set("cpn", info.cpn);

  return {
    url: url.toString(),
    contentLength: format.content_length ?? null,
  };
}

export async function downloadYoutubeAudio<T>(
  track: YtTrack,
  stream: YoutubeAudioStream,
): Promise<T> {
  try {
    return await transferYoutubeAudio<T>(track, stream);
  } catch (error) {
    if (!(error instanceof YoutubeAudioRequestError) || error.status !== 403) throw error;

    console.warn("YouTube rejected the audio URL; refreshing playback and retrying once.");
    clientPromise = null;
    const refreshed = await resolveYoutubeAudio(track.videoId);
    return await transferYoutubeAudio<T>(track, refreshed);
  }
}

class YoutubeAudioRequestError extends Error {
  constructor(readonly status: number, downloaded: number) {
    super(`YouTube audio request failed with status ${status} at byte ${downloaded}`);
    this.name = "YoutubeAudioRequestError";
  }
}

async function transferYoutubeAudio<T>(
  track: YtTrack,
  stream: YoutubeAudioStream,
): Promise<T> {
  const sessionId = await invoke<string>("youtube_download_begin", { track, stream });

  try {
    let downloaded = 0;
    const total = stream.contentLength;
    while (total === null || downloaded < total) {
      const start = downloaded;
      const end = total === null
        ? start + AUDIO_CHUNK_SIZE - 1
        : Math.min(start + AUDIO_CHUNK_SIZE, total) - 1;
      const url = new URL(stream.url);
      // Match YouTube.js's audio download protocol; unbounded CDN requests can return 403.
      url.searchParams.set("range", `${start}-${end}`);
      const response = await youtubeFetch(url);
      if (!response.ok) {
        await response.body?.cancel();
        throw new YoutubeAudioRequestError(response.status, downloaded);
      }
      if (!response.body) {
        throw new Error("YouTube audio response did not contain a body");
      }

      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (downloaded + value.byteLength > end + 1) {
            throw new Error("YouTube audio response exceeded the requested byte range");
          }
          if (value.byteLength > 0) {
            await invoke("youtube_download_chunk", value, {
              headers: { "x-youtube-download-session": sessionId },
            });
            downloaded += value.byteLength;
          }
        }
      } finally {
        await reader.cancel();
        reader.releaseLock();
      }

      const received = downloaded - start;
      if (received < end - start + 1) {
        if (total !== null) {
          throw new Error(`Incomplete YouTube audio download: received ${downloaded} of ${total} bytes`);
        }
        break;
      }
    }

    if (downloaded === 0) {
      throw new Error("YouTube audio download returned no data");
    }
    return await invoke<T>("youtube_download_finish", { sessionId });
  } catch (error) {
    try {
      await invoke("youtube_download_cancel", { sessionId });
    } catch (cleanupError) {
      console.warn("Unable to clean up failed YouTube download:", cleanupError);
      throw new Error(
        `YouTube download failed: ${String(error)}. Partial-download cleanup also failed: ${String(cleanupError)}`,
      );
    }
    throw error;
  }
}

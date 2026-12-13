import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { DarkThemeId } from "./darkThemes";
import { downloadYoutubeAudio, resolveYoutubeAudio, searchYoutube } from "./youtube";
export type { YtTrack } from "./youtube";
import type { YtTrack } from "./youtube";

export interface Song {
  id: number;
  path: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  genre: string;
  year: number | null;
  trackNumber: number | null;
  discNumber: number | null;
  duration: number;
  bitrate: number | null;
  sampleRate: number | null;
  format: string;
  coverPath: string | null;
  fileSize: number;
  modified: number;
  addedAt: number;
  playCount: number;
  lastPlayed: number | null;
}

export interface Album {
  name: string;
  albumArtist: string;
  year: number | null;
  songCount: number;
  duration: number;
  coverPath: string | null;
}

export interface Genre {
  name: string;
  songCount: number;
  albumCount: number;
  coverPath: string | null;
}

export interface HomeData {
  suggested: Song[];
  recentlyAdded: Song[];
  mostPlayed: Song[];
  recentlyPlayed: Song[];
  albumsToExplore: Album[];
  totalSongs: number;
}

export interface EqualizerSettings {
  enabled: boolean;
  preset: string;
  preamp: number;
  gains: number[];
  bassBoost: number;
}

export type ThemeMode = "system" | "light" | "dark";

export interface AutoFlowSettings {
  genres: string[] | null;
  albums: string[] | null;
  artists: string[] | null;
  artistSpacing: number;
  albumSpacing: number;
  genreSpacing: number;
  songsToGenerate: number;
}

export interface Settings {
  musicFolder: string | null;
  themeMode: ThemeMode;
  darkTheme: DarkThemeId;
  accentColor: string;
  scanOnStartup: boolean;
  resumePlayback: boolean;
  gapless: boolean;
  volume: number;
  equalizer: EqualizerSettings;
  autoFlow: AutoFlowSettings;
}

export interface AppInfo {
  version: string;
  platform: string;
  isMobile: boolean;
  defaultMusicFolder: string | null;
}

export interface ScanProgress {
  processed: number;
  total: number;
  current: string;
}

export interface ScanSummary {
  total: number;
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
}

export interface EditableTags {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  genre: string;
  year: number | null;
  trackNumber: number | null;
  trackTotal: number | null;
  discNumber: number | null;
  discTotal: number | null;
  composer: string;
  comment: string;
  lyrics: string;
}

export interface TagInfo {
  tags: EditableTags;
  writable: boolean;
  format: string;
  tagType: string | null;
}

export type CoverUpdate =
  | { action: "keep" }
  | { action: "remove" }
  | { action: "file"; value: string };

export interface PlaylistInfo {
  name: string;
  path: string;
  trackCount: number;
}

export interface PlaylistEntry {
  path: string;
  song: Song | null;
}

export interface PlaylistDetail {
  name: string;
  path: string;
  entries: PlaylistEntry[];
}

export interface DownloadProgress {
  videoId: string;
  stage: "downloading" | "tagging" | "done" | "error";
  downloaded: number;
  total: number;
  message: string | null;
}

export type SongSort = "title" | "artist" | "album" | "added" | "duration" | "plays" | "year";

export const api = {
  appInfo: () => invoke<AppInfo>("get_app_info"),
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<Settings>("save_settings", { settings }),
  setMusicFolder: (path: string) => invoke<Settings>("set_music_folder", { path }),
  scanLibrary: (full = false) => invoke<ScanSummary>("scan_library", { full }),

  getSongs: (query: { search?: string; sort?: SongSort; limit?: number } = {}) =>
    invoke<Song[]>("get_songs", { query }),
  getSong: (id: number) => invoke<Song | null>("get_song", { id }),
  getAlbums: (search?: string) => invoke<Album[]>("get_albums", { search }),
  getAlbumSongs: (album: string, albumArtist: string) =>
    invoke<Song[]>("get_album_songs", { album, albumArtist }),
  getGenres: () => invoke<Genre[]>("get_genres"),
  getGenreSongs: (genre: string) => invoke<Song[]>("get_genre_songs", { genre }),
  getArtistSongs: (artist: string) => invoke<Song[]>("get_artist_songs", { artist }),
  getHome: () => invoke<HomeData>("get_home"),
  recordPlay: (id: number) => invoke<void>("record_play", { id }),

  getSongTags: (id: number) => invoke<TagInfo>("get_song_tags", { id }),
  lookupGenre: (title: string, artist: string, album: string) =>
    invoke<string>("lookup_genre", { title, artist, album }),
  updateSongTags: (id: number, tags: EditableTags, cover: CoverUpdate) =>
    invoke<Song>("update_song_tags", { id, tags, cover }),

  listPlaylists: () => invoke<PlaylistInfo[]>("list_playlists"),
  getPlaylist: (path: string) => invoke<PlaylistDetail>("get_playlist", { path }),
  createPlaylist: (name: string) => invoke<PlaylistInfo>("create_playlist", { name }),
  savePlaylist: (path: string, entries: string[]) =>
    invoke<PlaylistInfo>("save_playlist", { path, entries }),
  addToPlaylist: (path: string, songIds: number[]) =>
    invoke<PlaylistInfo>("add_to_playlist", { path, songIds }),
  renamePlaylist: (path: string, name: string) =>
    invoke<PlaylistInfo>("rename_playlist", { path, name }),
  deletePlaylist: (path: string) => invoke<void>("delete_playlist", { path }),

  youtubeSearch: (query: string) => searchYoutube(query),
  youtubeLibraryTracks: (tracks: YtTrack[]) =>
    invoke<Record<string, Song>>("youtube_library_tracks", { tracks }),
  youtubeDownload: async (track: YtTrack) => {
    const stream = await resolveYoutubeAudio(track.videoId);
    return downloadYoutubeAudio<Song>(track, stream);
  },
};

/** URL usable in <img>/<audio> for a local file (served by Tauri's asset protocol). */
export function fileUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//.test(path)) return path;
  return convertFileSrc(path);
}

export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return JSON.stringify(e);
}

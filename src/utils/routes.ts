import { encodeKey } from "./format";

export const albumRoute = (album: string, albumArtist: string) =>
  `/albums/${encodeKey(albumArtist)}/${encodeKey(album)}`;
export const genreRoute = (genre: string) => `/genres/${encodeKey(genre)}`;
export const playlistRoute = (path: string) => `/playlists/${encodeKey(path)}`;

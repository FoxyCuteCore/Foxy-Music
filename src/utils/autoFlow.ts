import type { AutoFlowSettings, Song } from "../api";
import { shuffled } from "./format";
import { albumRoute } from "./routes";

export type FlowFilter = "genres" | "albums" | "artists";
export interface FlowOption { key: string; label: string }

const collectionKey = (value: string) => value.toLowerCase().toUpperCase();
const albumKey = (song: Song) => albumRoute(collectionKey(song.album), collectionKey(song.albumArtist));

export function flowSelection(field: FlowFilter, saved: string[] | null): Set<string> | null {
  if (saved === null) return null;
  return new Set(saved.map((key) => {
    if (field === "genres") return collectionKey(key);
    if (field === "artists") return key;
    // Older selections are album routes with the original tag casing.
    const parts = key.split("/");
    if (parts.length !== 4 || !key.startsWith("/albums/")) return key;
    try {
      return albumRoute(collectionKey(decodeURIComponent(parts[3])), collectionKey(decodeURIComponent(parts[2])));
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
      console.warn("Invalid album route in saved Auto Flow selections", error);
      return key;
    }
  }));
}

export function flowOptions(library: Song[]): Record<FlowFilter, FlowOption[]> {
  const genres = new Map<string, string>();
  const albums = new Map<string, string>();
  const artists = new Map<string, string>();
  for (const song of library) {
    genres.set(collectionKey(song.genre), song.genre || "Unknown Genre");
    albums.set(albumKey(song), `${song.album} · ${song.albumArtist}`);
    artists.set(song.artist, song.artist || "Unknown artist");
  }
  const sorted = (entries: Map<string, string>) =>
    Array.from(entries, ([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label));
  return { genres: sorted(genres), albums: sorted(albums), artists: sorted(artists) };
}

export function flowCandidates(library: Song[], filters: Pick<AutoFlowSettings, FlowFilter>): Song[] {
  const genres = flowSelection("genres", filters.genres);
  const albums = flowSelection("albums", filters.albums);
  const artists = flowSelection("artists", filters.artists);
  return library.filter((s) =>
    (!genres || genres.has(collectionKey(s.genre))) && (!albums || albums.has(albumKey(s))) && (!artists || artists.has(s.artist)),
  );
}

/** Return only the missing tail, without modifying manual entries or weakening a spacing rule. */
export function fillAutoFlow(candidates: Song[], queue: Song[], index: number, config: AutoFlowSettings): Song[] {
  const missing = config.songsToGenerate - (queue.length - index - 1);
  if (!queue[index] || missing <= 0 || !candidates.length) return [];

  const pool = shuffled(candidates);
  const { artistSpacing, albumSpacing, genreSpacing } = config;
  const history = queue.slice(-Math.max(1, artistSpacing, albumSpacing, genreSpacing));
  const added: Song[] = [];
  let cursor = 0;
  while (added.length < missing) {
    const recent = (n: number, key: (s: Song) => string) => new Set(n ? history.slice(-n).map(key) : []);
    const artists = recent(artistSpacing, (s) => s.artist);
    const albums = recent(albumSpacing, albumKey);
    const genres = recent(genreSpacing, (s) => collectionKey(s.genre));
    let pick = -1;
    for (let i = 0; i < pool.length; i++) {
      const pos = (cursor + i) % pool.length;
      const s = pool[pos];
      if (artists.has(s.artist) || (albumSpacing && albums.has(albumKey(s))) || genres.has(collectionKey(s.genre))) continue;
      pick = pos;
      if (s.id !== history[history.length - 1].id) break;
    }
    if (pick < 0) break;
    const song = pool[pick];
    added.push(song);
    history.push(song);
    cursor = (pick + 1) % pool.length;
  }
  return added;
}

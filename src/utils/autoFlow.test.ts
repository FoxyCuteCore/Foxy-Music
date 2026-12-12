import { describe, expect, it } from "vitest";
import type { AutoFlowSettings, Song } from "../api";
import { fillAutoFlow, flowCandidates, flowOptions } from "./autoFlow";

const config: AutoFlowSettings = {
  artists: null, albums: null, genres: null, artistSpacing: 5, albumSpacing: 0, genreSpacing: 0, songsToGenerate: 10,
};

function track(id: number, artist: string, album = "Live", genre = "Pop"): Song {
  return {
    id, artist, album, albumArtist: artist, genre, title: `Track ${id}`, path: `${id}.mp3`,
    year: null, trackNumber: null, discNumber: null, duration: 180, bitrate: null, sampleRate: null,
    format: "mp3", coverPath: null, fileSize: 0, modified: 0, addedAt: 0, playCount: 0, lastPlayed: null,
  };
}

describe("Auto Flow", () => {
  it("lists distinct library entries and intersects the checked categories, distinguishing same-titled albums", () => {
    const first = track(1, "Alice", "Live", "");
    const guest = { ...track(2, "Bob"), albumArtist: "Alice" };
    const otherAlbum = track(3, "Bob");
    const library = [first, guest, otherAlbum, track(4, "Bob", "Live", "Jazz")];
    const options = flowOptions(library);
    expect(options.artists.map((o) => o.label)).toEqual(["Alice", "Bob"]);
    expect(options.genres.map((o) => o.label)).toEqual(["Jazz", "Pop", "Unknown Genre"]);
    expect(options.albums.map((o) => o.label)).toEqual(["Live · Alice", "Live · Bob"]);
    expect(flowCandidates(library, { artists: ["Bob"], albums: [options.albums[0].key], genres: ["Pop"] })).toEqual([guest]);
    expect(flowCandidates(library, { ...config, artists: [] })).toEqual([]);
    expect(flowCandidates(library, config)).toEqual(library);
  });

  it("requires five intervening tracks across existing and newly generated entries", () => {
    const library = Array.from("ABCDEF", (artist, i) => track(i, artist));
    const queue = library.slice(0, 5);
    const added = fillAutoFlow(library, queue, 4, config);
    expect(added).toHaveLength(10);
    expect(added.slice(0, 2)).toEqual([library[5], library[0]]);
    const result = [...queue, ...added];
    for (let i = 5; i < result.length; i++) {
      expect(result.slice(i - 5, i).map((s) => s.artist)).not.toContain(result[i].artist);
    }
  });

  it("respects album and genre spacing independently and stops rather than relaxing either rule", () => {
    const current = track(1, "Solo", "Duets", "Pop");
    const sameAlbum = { ...track(2, "Guest", "DUETS", "Jazz"), albumArtist: "solo" };
    const sameGenre = track(3, "Other", "Demo", "pOP");
    const pool = [sameAlbum, sameGenre];
    const rules = { ...config, artistSpacing: 0, albumSpacing: 2, genreSpacing: 1 };
    expect(fillAutoFlow(pool, [current], 0, rules)).toEqual([]);
    expect(fillAutoFlow(pool, [current], 0, { ...rules, albumSpacing: 0 })[0]).toBe(sameAlbum);
    expect(fillAutoFlow(pool, [current], 0, { ...rules, genreSpacing: 0 })).toEqual([sameGenre]);
  });

  it("keeps saved selections after library casing changes, including encoded path separators", () => {
    const song = track(1, "aRt", "Été/Hiver", "Indie Rock");
    expect(flowCandidates([song], {
      genres: ["INDIE rock"], albums: ["/albums/aRt/%C3%A9t%C3%A9%2Fhiver"], artists: null,
    })).toEqual([song]);
  });

  it("fills only the shortfall after advancing or jumping, and leaves manual entries unchanged", () => {
    const queue = Array.from("ABCD", (artist, i) => track(i, artist));
    const pool = [track(5, "New")];
    const rules = { ...config, songsToGenerate: 3, artistSpacing: 0 };
    expect(fillAutoFlow(pool, queue, 0, rules)).toEqual([]);
    expect(fillAutoFlow(pool, queue, 1, rules)).toEqual(pool);
    expect(fillAutoFlow(pool, queue, 3, rules)).toHaveLength(3);
    expect(fillAutoFlow([], queue, 3, rules)).toEqual([]);
    expect(fillAutoFlow(pool, queue, -1, rules)).toEqual([]);
    expect(queue.map((s) => s.artist)).toEqual(["A", "B", "C", "D"]);
  });
});

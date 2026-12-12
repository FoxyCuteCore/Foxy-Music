import { invoke } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { Constants } from "youtubei.js/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  downloadYoutubeAudio,
  highResolutionThumbnail,
  parseYoutubeSearchItems,
  youtubeRequestHeaders,
  type YtTrack,
} from "./youtube";

const { createClient, getBasicInfo, decipher } = vi.hoisted(() => ({
  createClient: vi.fn(),
  getBasicInfo: vi.fn(),
  decipher: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: vi.fn() }));
vi.mock("youtubei.js/web", async (importOriginal) => ({
  ...await importOriginal<typeof import("youtubei.js/web")>(),
  Innertube: { create: createClient },
}));

describe("YouTube.js search mapping", () => {
  it("adds browser identity headers to YouTube requests", () => {
    const headers = youtubeRequestHeaders(
      "https://www.youtube.com/youtubei/v1/search?prettyPrint=false&alt=json",
      { headers: { "Content-Type": "application/json", "X-Custom": "test" } },
    );

    expect(headers.get("user-agent")).toContain("Mozilla/5.0");
    expect(headers.get("origin")).toBe("https://www.youtube.com");
    expect(headers.get("referer")).toBe("https://www.youtube.com/");
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-custom")).toBe("test");
  });

  describe("YouTube audio transfer", () => {
    const track: YtTrack = {
      videoId: "song-1",
      title: "Fox Dance",
      artists: [],
      album: null,
      duration: null,
      durationSeconds: null,
      thumbnail: null,
    };
    const url = "https://rr1.googlevideo.com/videoplayback?sig=signed&cpn=nonce";

    beforeEach(() => {
      vi.resetAllMocks();
      createClient.mockResolvedValue({ getBasicInfo, session: { player: {} } });
      getBasicInfo.mockResolvedValue({
        cpn: "fresh-nonce",
        chooseFormat: () => ({
          mime_type: "audio/mp4",
          content_length: 3,
          decipher,
        }),
      });
      decipher.mockResolvedValue("https://rr2.googlevideo.com/videoplayback?sig=fresh");
      let sequence = 0;
      vi.mocked(invoke).mockImplementation(async (command) => {
        if (command === "youtube_download_begin") return `session-${++sequence}`;
        if (command === "youtube_download_finish") return { title: track.title };
      });
    });

    it("uses successive bounded ranges and imports only after all bytes are written", async () => {
      const chunkSize = 1024 * 1024;
      vi.mocked(tauriFetch).mockImplementation(async (input) => {
        const request = new URL(String(input));
        expect(request.searchParams.get("sig")).toBe("signed");
        expect(request.searchParams.get("cpn")).toBe("nonce");
        if (request.searchParams.get("range") === `0-${chunkSize - 1}`) {
          return new Response(new Uint8Array(chunkSize));
        }
        if (request.searchParams.get("range") === `${chunkSize}-${chunkSize + 1}`) {
          return new Response(new Uint8Array(2));
        }
        return new Response(null, { status: 403 });
      });

      await expect(downloadYoutubeAudio(track, { url, contentLength: chunkSize + 2 }))
        .resolves.toEqual({ title: track.title });
      expect(tauriFetch).toHaveBeenCalledTimes(2);
      const writes = vi.mocked(invoke).mock.calls.filter(([command]) => command === "youtube_download_chunk");
      expect(writes.map(([, bytes]) => (bytes as Uint8Array).byteLength)).toEqual([chunkSize, 2]);
      expect(writes[0][2]).toEqual({ headers: { "x-youtube-download-session": "session-1" } });
      const calls = vi.mocked(invoke).mock.calls;
      expect(calls[calls.length - 1]?.[0]).toBe("youtube_download_finish");
    });

    it("accepts a short final range when the stream length is unknown", async () => {
      vi.mocked(tauriFetch).mockResolvedValue(new Response(new Uint8Array(3)));
      await expect(downloadYoutubeAudio(track, { url, contentLength: null }))
        .resolves.toEqual({ title: track.title });
      expect(tauriFetch).toHaveBeenCalledTimes(1);
    });

    it.each([
      { status: 403, body: null, error: "status 403" },
      { status: 500, body: null, error: "status 500" },
      { status: 200, body: new Uint8Array(2), error: "Incomplete YouTube audio download" },
    ])("cleans up rather than importing a failed transfer ($error)", async ({ status, body, error }) => {
      vi.mocked(tauriFetch).mockResolvedValue(new Response(body, { status }));
      await expect(downloadYoutubeAudio(track, { url, contentLength: 3 })).rejects.toThrow(error);
      expect(invoke).toHaveBeenCalledWith("youtube_download_cancel", { sessionId: "session-1" });
      expect(vi.mocked(invoke).mock.calls.some(([command]) => command === "youtube_download_finish")).toBe(false);
      expect(tauriFetch).toHaveBeenCalledTimes(status === 403 ? 2 : 1);
      if (status === 403) {
        expect(invoke).toHaveBeenCalledWith("youtube_download_cancel", { sessionId: "session-2" });
      }
    });

    it("refreshes rejected playback and restarts from zero without importing partial bytes", async () => {
      const chunkSize = 1024 * 1024;
      vi.mocked(tauriFetch)
        .mockResolvedValueOnce(new Response(new Uint8Array(chunkSize)))
        .mockResolvedValueOnce(new Response(null, { status: 403 }))
        .mockResolvedValueOnce(new Response(new Uint8Array(3)));

      await expect(downloadYoutubeAudio(track, { url, contentLength: chunkSize + 2 }))
        .resolves.toEqual({ title: track.title });

      expect(createClient).toHaveBeenCalledWith(expect.objectContaining({ retrieve_player: true }));
      expect(getBasicInfo).toHaveBeenCalledWith(track.videoId, { client: "VISIONOS" });
      const freshUrl = new URL(String(vi.mocked(tauriFetch).mock.calls[2][0]));
      expect(freshUrl.hostname).toBe("rr2.googlevideo.com");
      expect(freshUrl.searchParams.get("sig")).toBe("fresh");
      expect(freshUrl.searchParams.get("cpn")).toBe("fresh-nonce");
      expect(freshUrl.searchParams.get("range")).toBe("0-2");
      const calls = vi.mocked(invoke).mock.calls;
      const commands = calls.map(([command]) => command);
      expect(commands).toEqual([
        "youtube_download_begin", "youtube_download_chunk", "youtube_download_cancel",
        "youtube_download_begin", "youtube_download_chunk", "youtube_download_finish",
      ]);
      expect(calls[4][2]).toEqual({ headers: { "x-youtube-download-session": "session-2" } });
      expect(calls[5][1]).toEqual({ sessionId: "session-2" });
    });

    it("surfaces playback-refresh failures without starting another transfer", async () => {
      vi.mocked(tauriFetch).mockResolvedValue(new Response(null, { status: 403 }));
      createClient.mockRejectedValueOnce(new Error("Playback unavailable"));
      await expect(downloadYoutubeAudio(track, { url, contentLength: 3 }))
        .rejects.toThrow("Playback unavailable");
      expect(tauriFetch).toHaveBeenCalledTimes(1);
      expect(vi.mocked(invoke).mock.calls.map(([command]) => command))
        .toEqual(["youtube_download_begin", "youtube_download_cancel"]);
    });

    it("does not restart a rejected transfer when its partial file cannot be cleaned up", async () => {
      vi.mocked(tauriFetch).mockResolvedValue(new Response(null, { status: 403 }));
      vi.mocked(invoke).mockImplementation(async (command) => {
        if (command === "youtube_download_begin") return "session-1";
        if (command === "youtube_download_cancel") throw new Error("File is locked");
      });

      await expect(downloadYoutubeAudio(track, { url, contentLength: 3 }))
        .rejects.toThrow("Partial-download cleanup also failed");
      expect(createClient).not.toHaveBeenCalled();
      expect(tauriFetch).toHaveBeenCalledTimes(1);
    });

    it("cleans up when finalization rejects", async () => {
      vi.mocked(tauriFetch).mockResolvedValue(new Response(new Uint8Array(3)));
      vi.mocked(invoke).mockImplementation(async (command) => {
        if (command === "youtube_download_begin") return "session-1";
        if (command === "youtube_download_finish") throw new Error("Tagging failed");
      });
      await expect(downloadYoutubeAudio(track, { url, contentLength: 3 })).rejects.toThrow("Tagging failed");
      expect(invoke).toHaveBeenCalledWith("youtube_download_cancel", { sessionId: "session-1" });
    });
  });

  it("does not add YouTube headers to unrelated requests", () => {
    const headers = youtubeRequestHeaders("https://example.com/data");

    expect(headers.has("user-agent")).toBe(false);
    expect(headers.has("origin")).toBe(false);
  });

  it("preserves the player client's user agent instead of replacing it with Chrome", () => {
    const request = new Request("https://www.youtube.com/youtubei/v1/player", {
      headers: { "User-Agent": Constants.CLIENTS.VISIONOS.USER_AGENT },
    });
    expect(youtubeRequestHeaders(request).get("user-agent"))
      .toBe(Constants.CLIENTS.VISIONOS.USER_AGENT);
  });

  it("adds media identity headers to Google Video requests", () => {
    const headers = youtubeRequestHeaders(
      "https://rr1---sn-example.googlevideo.com/videoplayback?id=test",
    );

    expect(headers.get("user-agent")).toBe(Constants.CLIENTS.VISIONOS.USER_AGENT);
    expect(headers.get("origin")).toBe("https://www.youtube.com");
    expect(headers.get("referer")).toBe("https://www.youtube.com/");
  });

  it("maps music items, upgrades thumbnails, and removes duplicate videos", () => {
    const results = parseYoutubeSearchItems([
      {
        id: "song-1",
        title: "Fox Dance",
        artists: [{ name: "Foxy" }, { name: "Kit" }],
        album: { name: "Den Album" },
        duration: { text: "3:45", seconds: 225 },
        thumbnails: [
          { url: "https://lh3.googleusercontent.com/cover=w60-h60-l90-rj", width: 60, height: 60 },
          { url: "https://lh3.googleusercontent.com/cover=w120-h120-l90-rj", width: 120, height: 120 },
        ],
      },
      { id: "song-1", title: "Duplicate" },
      { id: "missing-title" },
    ]);

    expect(results).toEqual([
      {
        videoId: "song-1",
        title: "Fox Dance",
        artists: ["Foxy", "Kit"],
        album: "Den Album",
        duration: "3:45",
        durationSeconds: 225,
        thumbnail: "https://lh3.googleusercontent.com/cover=w544-h544-l90-rj",
      },
    ]);
  });

  it("leaves unrelated thumbnail URLs unchanged", () => {
    expect(highResolutionThumbnail("https://example.com/cover.jpg")).toBe(
      "https://example.com/cover.jpg",
    );
  });
});

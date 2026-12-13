import { describe, expect, it, vi } from "vitest";
import { bindPlayerWidget } from "./playerWidget";

const song = { title: "A & B", artist: "Foxy", album: "Songs", coverPath: "/covers/a.jpg", path: "/a.mp3" };

function widget() {
  const postMessage = vi.fn();
  const channel: Parameters<typeof bindPlayerWidget>[0] = { postMessage, onmessage: null };
  const controls = { previous: vi.fn(), play: vi.fn(), pause: vi.fn(), next: vi.fn() };
  const tap = (data: string) => channel.onmessage?.(new MessageEvent("message", { data }));
  return { channel, controls, tap, state: () => JSON.parse(postMessage.mock.lastCall![0]) };
}

describe("Android player widget", () => {
  it("only shares display metadata and clears stale art and playback when the queue empties", () => {
    const { channel, controls, state, tap } = widget();
    const disconnect = bindPlayerWidget(channel, song, true, false, controls);
    expect(state()).toEqual({
      track: { title: song.title, artist: song.artist, album: song.album, coverPath: song.coverPath },
      playing: true,
      resumePlayback: false,
    });
    disconnect();
    bindPlayerWidget(channel, null, true, true, controls);
    expect(state()).toEqual({ track: null, playing: false, resumePlayback: true });
    tap("play");
    expect(controls.play).not.toHaveBeenCalled();
  });

  it("routes transport taps to the connected player only", () => {
    const { channel, controls, tap } = widget();
    const disconnect = bindPlayerWidget(channel, { ...song, coverPath: null }, false, true, controls);
    tap("previous");
    tap("play");
    tap("pause");
    tap("next");
    disconnect();
    tap("next");
    for (const handler of Object.values(controls)) expect(handler).toHaveBeenCalledOnce();
  });
});

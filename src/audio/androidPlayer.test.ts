import { afterEach, describe, expect, it, vi } from "vitest";
import { AndroidPlayer } from "./androidPlayer";

function connect() {
  const document = Object.assign(new EventTarget(), { hidden: false });
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", document);
  const postMessage = vi.fn();
  const channel: ConstructorParameters<typeof AndroidPlayer>[0] = { onmessage: null, postMessage };
  const player = new AndroidPlayer(channel);
  const session = vi.fn();
  const disconnect = player.connect(session, vi.fn(), vi.fn());
  const publish = (state: object) => channel.onmessage?.(new MessageEvent("message", {
    data: JSON.stringify({ index: 0, playing: true, audible: true, position: 3500, duration: 90000, ...state }),
  }));
  publish({ queue: [{ id: 1 }, { id: 2 }], shuffle: false, repeat: "off" });
  return { player, document, postMessage, publish, disconnect, queue: session.mock.calls[0][0].queue };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Android media session", () => {
  it("adopts live playback and native track transitions without restarting the queue", () => {
    const { player, queue, postMessage, publish, disconnect } = connect();
    player.setQueue(queue, 0, false, 0);
    expect(player.currentTime).toBe(3.5);
    publish({ index: 1, position: 250 });
    player.setQueue(queue, 1, false, 0);
    expect(player.currentTime).toBe(0.25);
    expect(postMessage.mock.calls).toEqual([[JSON.stringify({ action: "connect" })]]);
    player.toggle();
    expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "pause" }));
    disconnect();
  });

  it("stops polling while hidden or paused and never pauses playback when the view detaches", () => {
    const { document, postMessage, publish, disconnect } = connect();
    vi.advanceTimersByTime(500);
    expect(postMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "position" }));
    postMessage.mockClear();
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(5000);
    publish({ playing: false, audible: false });
    document.hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(5000);
    publish({ playing: true });
    disconnect();
    vi.advanceTimersByTime(5000);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("can restart a remaining track after removing the last selected song", () => {
    const { player, queue, postMessage, disconnect } = connect();
    const remaining = queue.slice(0, 1);
    player.setQueue(remaining, -1, false, 0);
    player.jump(0);
    expect(JSON.parse(postMessage.mock.lastCall![0])).toEqual({
      action: "queue", queue: remaining, index: 0, start: true, position: 0,
    });
    disconnect();
  });
});

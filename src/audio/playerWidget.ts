import type { Song } from "../api";

interface WidgetChannel {
  postMessage: (message: string) => void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
}

declare global {
  interface Window {
    FoxyMusicWidget?: WidgetChannel;
  }
}

type WidgetTrack = Pick<Song, "title" | "artist" | "album" | "coverPath">;
type WidgetControls = Record<"previous" | "play" | "pause" | "next", () => void>;

export function bindPlayerWidget(
  channel: WidgetChannel,
  current: WidgetTrack | null,
  playing: boolean,
  resumePlayback: boolean,
  controls: WidgetControls,
) {
  channel.onmessage = ({ data }) => {
    if (current && (data === "previous" || data === "play" || data === "pause" || data === "next")) {
      controls[data]();
    }
  };
  const track = current && {
    title: current.title,
    artist: current.artist,
    album: current.album,
    coverPath: current.coverPath,
  };
  channel.postMessage(JSON.stringify({ track, playing: !!track && playing, resumePlayback }));
  return () => { channel.onmessage = null; };
}

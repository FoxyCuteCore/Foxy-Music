import type { Settings, Song } from "../api";
import type { RepeatMode } from "../context/PlayerContext";

interface PlayerChannel {
  postMessage: (message: string) => void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
}

declare global {
  interface Window {
    FoxyMusicPlayer?: PlayerChannel;
    FoxyMusicBattery?: PlayerChannel;
  }
}

interface PlaybackState {
  index: number;
  position: number;
  duration: number;
  playing: boolean;
  audible: boolean;
}

interface Session extends PlaybackState {
  queue: Song[];
  repeat: RepeatMode;
  shuffle: boolean;
}

type Configuration = Pick<Settings, "gapless" | "equalizer" | "resumePlayback"> & {
  shuffle: boolean;
  repeat: RepeatMode;
};

/** Media3 owns playback. Only the visible time display needs periodic position updates. */
export class AndroidPlayer extends EventTarget {
  private readonly channel: PlayerChannel;
  private queue: Song[] = [];
  private queueLoaded = false;
  private config?: Configuration;
  private level = 1;
  private silent = false;
  private position = 0;
  duration = 0;
  paused = true;

  constructor(channel: PlayerChannel) {
    super();
    this.channel = channel;
  }

  private send(action: string, args?: object) {
    this.channel.postMessage(JSON.stringify({ action, ...args }));
  }

  connect(onSession: (session: Session) => void, onState: (state: PlaybackState) => void, onError: (error: string) => void) {
    let timer: number | undefined;
    const syncTime = () => {
      window.clearInterval(timer);
      if (!document.hidden && !this.paused) {
        timer = window.setInterval(() => this.send("position"), 500);
      }
    };
    this.channel.onmessage = ({ data }) => {
      const state = JSON.parse(data) as PlaybackState | Session | { error: string };
      if ("error" in state) return onError(state.error);
      if ("queue" in state) {
        this.queue = state.queue;
        this.queueLoaded = state.index >= 0;
        onSession(state);
      }
      this.position = state.position / 1000;
      this.duration = state.duration / 1000;
      if (this.paused === state.playing) {
        this.paused = !state.playing;
        syncTime();
      }
      onState(state);
      this.dispatchEvent(new Event("timeupdate"));
    };
    document.addEventListener("visibilitychange", syncTime);
    this.send("connect");
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", syncTime);
      this.channel.onmessage = null;
    };
  }

  setQueue(queue: Song[], index: number, start: boolean, position: number) {
    // A service transition or a reconnect must not seek or restart the live player.
    if (queue === this.queue && !start) return;
    this.queue = queue;
    this.queueLoaded = index >= 0;
    if (start || !this.queueLoaded || position > 0) this.position = position;
    this.send("queue", { queue, index, start, position: Math.round(position * 1000) });
  }

  configure(config: Configuration) {
    this.config = config;
    this.send("configure", { ...config, volume: this.silent ? 0 : this.level });
  }

  jump(index: number) {
    // Removing the last current item clears Media3, but the earlier songs are still in the UI.
    if (!this.queueLoaded) this.setQueue(this.queue, index, true, 0);
    else this.send("jump", { index });
  }
  toggle() { this.send(this.paused ? "play" : "pause"); }
  get currentTime() { return this.position; }
  set currentTime(seconds: number) { this.send("seek", { position: Math.round(seconds * 1000) }); }

  get volume() { return this.level; }
  set volume(value: number) {
    this.level = value;
    this.volumeChanged();
  }

  get muted() { return this.silent; }
  set muted(value: boolean) {
    this.silent = value;
    this.volumeChanged();
  }

  private volumeChanged() {
    if (this.config) this.configure(this.config);
    this.dispatchEvent(new Event("volumechange"));
  }
}

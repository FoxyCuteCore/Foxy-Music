import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { api, errorMessage, fileUrl, type Song } from "../api";
import { AndroidPlayer } from "../audio/androidPlayer";
import { EqualizerEngine } from "../audio/equalizer";
import { bindPlayerWidget } from "../audio/playerWidget";
import { collectionName, shuffled } from "../utils/format";
import { useApp } from "./AppContext";
import { useAutoFlow } from "./useAutoFlow";

export type RepeatMode = "off" | "all" | "one";

interface PlayerContextValue {
  autoFlow: ReturnType<typeof useAutoFlow>;
  queue: Song[];
  index: number;
  current: Song | null;
  playing: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  audio: HTMLAudioElement | AndroidPlayer;
  playSongs: (songs: Song[], startIndex?: number, options?: { shuffle?: boolean }) => void;
  playNext: (songs: Song[]) => void;
  addToQueue: (songs: Song[]) => void;
  removeFromQueue: (index: number) => void;
  jumpTo: (index: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  updateSongInQueue: (song: Song) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
const RESUME_KEY = "foxy-music:resume";

interface ResumeState {
  queue: Song[];
  index: number;
  position: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { settings, updateSettings, notify } = useApp();
  const audio = useMemo(() => {
    if (window.FoxyMusicPlayer) return new AndroidPlayer(window.FoxyMusicPlayer);
    const a = new Audio();
    a.preload = "auto";
    a.crossOrigin = "anonymous";
    return a;
  }, []);
  const eq = useMemo(() => new EqualizerEngine(), []);
  const [queue, setQueue] = useState<Song[]>([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const originalQueue = useRef<Song[] | null>(null);
  const loadedPath = useRef<string | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const [restored, setRestored] = useState(false);
  const [connected, setConnected] = useState(!(audio instanceof AndroidPlayer));
  const startQueue = useRef(false);
  const autoplay = useRef(false);
  const errorCount = useRef(0);

  const current = index >= 0 && index < queue.length ? queue[index] : null;

  // Keep a ref of the latest state for event handlers.
  const stateRef = useRef({ queue, index, repeat });
  stateRef.current = { queue, index, repeat };

  useEffect(() => {
    if (!(audio instanceof AndroidPlayer)) return;
    let counted: Song | undefined;
    return audio.connect(
      (session) => {
        setConnected(true);
        if (!session.queue.length || startQueue.current) return;
        setQueue(session.queue);
        setIndex(session.index);
        setShuffle(session.shuffle);
        setRepeat(session.repeat);
        if (session.audible) counted = session.queue[session.index];
      },
      (state) => {
        if (startQueue.current) return;
        const song = stateRef.current.queue[state.index];
        if (song) setIndex(state.index);
        setPlaying(state.playing);
        if (song && state.audible && counted !== song) {
          counted = song;
          api.recordPlay(song.id).catch((e) => notify(errorMessage(e), "error"));
        }
      },
      (message) => notify(message, "error"),
    );
  }, [audio, notify]);

  // Restore last session.
  useEffect(() => {
    if (!settings || restored || !connected) return;
    setRestored(true);
    audio.volume = settings.volume;
    if (!settings.resumePlayback || stateRef.current.queue.length) return;
    try {
      const raw = localStorage.getItem(RESUME_KEY);
      if (!raw) return;
      const r = JSON.parse(raw) as ResumeState;
      if (Array.isArray(r.queue) && r.queue.length) {
        pendingSeek.current = r.position || 0;
        setQueue(r.queue.map((s) => ({ ...s, album: collectionName(s.album), genre: collectionName(s.genre) })));
        setIndex(Math.min(Math.max(0, r.index), r.queue.length - 1));
        setShuffle(!!r.shuffle);
        setRepeat(r.repeat ?? "off");
      }
    } catch {
      /* ignore corrupt state */
    }
  }, [settings, audio, restored, connected]);

  const eqSettings = settings?.equalizer;
  const gapless = settings?.gapless;
  const resumePlayback = settings?.resumePlayback;
  useEffect(() => {
    if (!restored || !eqSettings || !(audio instanceof AndroidPlayer)) return;
    audio.configure({ gapless: !!gapless, equalizer: eqSettings, resumePlayback: !!resumePlayback, shuffle, repeat });
  }, [audio, restored, gapless, eqSettings, resumePlayback, shuffle, repeat]);

  useEffect(() => {
    if (!restored || !(audio instanceof AndroidPlayer)) return;
    audio.setQueue(queue, index, startQueue.current, pendingSeek.current ?? 0);
    startQueue.current = false;
    pendingSeek.current = null;
  }, [audio, restored, queue, index]);

  // Load the current track when it changes.
  useEffect(() => {
    if (audio instanceof AndroidPlayer) return;
    if (!current) {
      if (loadedPath.current || audio.getAttribute("src")) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        loadedPath.current = null;
      }
      return;
    }
    if (loadedPath.current === current.path) return;
    loadedPath.current = current.path;
    audio.src = fileUrl(current.path) ?? "";
    if (pendingSeek.current != null) {
      const pos = pendingSeek.current;
      pendingSeek.current = null;
      audio.addEventListener("loadedmetadata", () => (audio.currentTime = pos), { once: true });
    }
    if (autoplay.current) {
      eq.resume();
      audio.play().catch(() => undefined);
    }
  }, [current, audio, eq]);

  // Equalizer: the Web Audio graph is only attached once the EQ is first enabled.
  useEffect(() => {
    if (!eqSettings || audio instanceof AndroidPlayer) return;
    if (eqSettings.enabled) eq.attach(audio);
    eq.apply(eqSettings.enabled, eqSettings.preamp, eqSettings.gains, eqSettings.bassBoost);
  }, [eqSettings, eq, audio]);

  // Persist session.
  useEffect(() => {
    if (!restored || !settings?.resumePlayback) return;
    const save = () => {
      const s: ResumeState = { queue, index, position: audio.currentTime || 0, shuffle, repeat };
      try {
        localStorage.setItem(RESUME_KEY, JSON.stringify(s));
      } catch {
        /* storage full */
      }
    };
    save();
    const id = window.setInterval(save, 5000);
    window.addEventListener("beforeunload", save);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("beforeunload", save);
    };
  }, [queue, index, shuffle, repeat, audio, restored, settings?.resumePlayback]);

  const playIndex = useCallback((i: number) => {
    if (audio instanceof AndroidPlayer) return audio.jump(i);
    autoplay.current = true;
    if (stateRef.current.queue[i]?.path === loadedPath.current) {
      audio.currentTime = 0;
      void audio.play().catch((e) => notify(errorMessage(e), "error"));
    }
    setIndex(i);
  }, [audio, notify]);

  const next = useCallback(
    (fromEnded = false) => {
      const { queue: q, index: i, repeat: r } = stateRef.current;
      if (!q.length) return;
      autoplay.current = true;
      if (fromEnded && r === "one" && !(audio instanceof AndroidPlayer)) {
        audio.currentTime = 0;
        audio.play().catch(() => undefined);
        return;
      }
      if (i + 1 < q.length) playIndex(i + 1);
      else if (r === "all") playIndex(0);
      else if (fromEnded) {
        setPlaying(false);
        autoplay.current = false;
      }
    },
    [audio, playIndex],
  );

  // Audio element events.
  useEffect(() => {
    if (audio instanceof AndroidPlayer) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => next(true);
    const onPlaying = () => {
      errorCount.current = 0;
    };
    const onError = () => {
      const { queue: q, index: i } = stateRef.current;
      if (!q[i] || !audio.getAttribute("src")) return;
      errorCount.current += 1;
      notify(`Can't play "${q[i].title}" – the format may be unsupported on this device`, "error");
      if (errorCount.current < 3 && autoplay.current) next();
    };
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("error", onError);
    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("error", onError);
    };
  }, [audio, next, notify]);

  // Count a play once per loaded track after it actually starts.
  useEffect(() => {
    if (!current || audio instanceof AndroidPlayer) return;
    const id = current.id;
    const onPlaying = () => {
      api.recordPlay(id).catch(() => undefined);
    };
    audio.addEventListener("playing", onPlaying, { once: true });
    return () => audio.removeEventListener("playing", onPlaying);
  }, [current, audio]);

  // Warm up the next track for near-gapless transitions.
  useEffect(() => {
    if (!settings?.gapless || audio instanceof AndroidPlayer) return;
    const upcoming = queue[index + 1];
    if (!upcoming) return;
    const pre = new Audio();
    pre.preload = "auto";
    pre.src = fileUrl(upcoming.path) ?? "";
    return () => {
      pre.removeAttribute("src");
    };
  }, [queue, index, settings?.gapless, audio]);

  const playSongs = useCallback(
    (songs: Song[], startIndex = 0, options?: { shuffle?: boolean }) => {
      if (!songs.length) return;
      autoplay.current = true;
      eq.resume();
      let q = songs.slice();
      let start = Math.min(Math.max(0, startIndex), q.length - 1);
      const doShuffle = options?.shuffle ?? false;
      if (doShuffle) {
        originalQueue.current = q;
        q = shuffled(q);
        start = 0;
        setShuffle(true);
      } else {
        originalQueue.current = null;
        setShuffle(false);
      }
      const target = q[start];
      if (audio instanceof AndroidPlayer) {
        startQueue.current = true;
      } else if (loadedPath.current === target.path) {
        audio.currentTime = 0;
        void audio.play().catch(() => undefined);
      }
      setQueue(q);
      setIndex(start);
    },
    [eq, audio],
  );

  const playNext = useCallback(
    (songs: Song[]) => {
      if (!songs.length) return;
      if (stateRef.current.index < 0) return playSongs(songs);
      setQueue((q) => {
        const i = stateRef.current.index;
        return [...q.slice(0, i + 1), ...songs, ...q.slice(i + 1)];
      });
      notify(songs.length === 1 ? `"${songs[0].title}" will play next` : `${songs.length} songs will play next`);
    },
    [playSongs, notify],
  );

  const addToQueue = useCallback(
    (songs: Song[]) => {
      if (!songs.length) return;
      if (stateRef.current.index < 0) return playSongs(songs);
      setQueue((q) => [...q, ...songs]);
      notify(songs.length === 1 ? `Added "${songs[0].title}" to queue` : `Added ${songs.length} songs to queue`);
    },
    [playSongs, notify],
  );

  const removeFromQueue = useCallback((i: number) => {
    const { index: cur, queue: q } = stateRef.current;
    setQueue(q.filter((_, k) => k !== i));
    if (i < cur) setIndex(cur - 1);
    else if (i === cur) {
      // The next song moves into the current slot; removing the last song stops playback.
      loadedPath.current = null;
      if (cur >= q.length - 1) setIndex(-1);
    }
  }, []);

  const jumpTo = useCallback(
    (i: number) => {
      eq.resume();
      playIndex(i);
    },
    [eq, playIndex],
  );

  const toggle = useCallback(() => {
    if (audio instanceof AndroidPlayer) return audio.toggle();
    if (!audio.getAttribute("src")) return;
    eq.resume();
    if (audio.paused) {
      autoplay.current = true;
      audio.play().catch((e) => notify(errorMessage(e), "error"));
    } else audio.pause();
  }, [audio, eq, notify]);

  const previous = useCallback(() => {
    if (audio.currentTime > 3 || stateRef.current.index <= 0) {
      audio.currentTime = 0;
      return;
    }
    playIndex(stateRef.current.index - 1);
  }, [audio, playIndex]);

  const seek = useCallback(
    (s: number) => {
      if (Number.isFinite(s)) audio.currentTime = Math.max(0, s);
    },
    [audio],
  );

  const setVolume = useCallback(
    (v: number) => {
      audio.volume = Math.min(1, Math.max(0, v));
      updateSettings({ volume: audio.volume });
    },
    [audio, updateSettings],
  );

  const toggleShuffle = useCallback(() => {
    const { queue: q, index: i } = stateRef.current;
    const cur = q[i];
    if (!shuffle) {
      originalQueue.current = q;
      const rest = shuffled(q.filter((_, k) => k !== i));
      setQueue(cur ? [cur, ...rest] : rest);
      setIndex(cur ? 0 : -1);
      setShuffle(true);
    } else {
      const orig = originalQueue.current ?? q;
      // keep any songs added while shuffled
      const extra = q.filter((s) => !orig.includes(s));
      const restored = [...orig, ...extra];
      setQueue(restored);
      setIndex(cur ? restored.indexOf(cur) : -1);
      originalQueue.current = null;
      setShuffle(false);
    }
  }, [shuffle]);

  const cycleRepeat = useCallback(
    () => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off")),
    [],
  );

  const updateSongInQueue = useCallback((song: Song) => {
    setQueue((q) => q.map((s) => (s.id === song.id ? song : s)));
  }, []);

  // Media Session integration (OS media controls, lock screen, keyboard media keys).
  useEffect(() => {
    if (audio instanceof AndroidPlayer || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (current) {
      const art = fileUrl(current.coverPath);
      ms.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        album: current.album,
        artwork: art ? [{ src: art, sizes: "512x512" }] : [],
      });
    } else ms.metadata = null;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => toggle()],
      ["pause", () => audio.pause()],
      ["nexttrack", () => next()],
      ["previoustrack", () => previous()],
      ["seekto", (d) => d.seekTime != null && seek(d.seekTime)],
    ];
    for (const [a, h] of handlers) {
      try {
        ms.setActionHandler(a, h);
      } catch {
        /* unsupported action */
      }
    }
  }, [current, toggle, next, previous, seek, audio]);

  useEffect(() => {
    if (!(audio instanceof AndroidPlayer) && "mediaSession" in navigator) {
      navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    }
  }, [audio, playing]);

  useEffect(() => {
    if (!restored || audio instanceof AndroidPlayer || !window.FoxyMusicWidget) return;
    return bindPlayerWidget(window.FoxyMusicWidget, current, playing, !!settings?.resumePlayback, {
      previous,
      play: () => { if (audio.paused) toggle(); },
      pause: () => audio.pause(),
      next: () => next(),
    });
  }, [restored, current, playing, settings?.resumePlayback, previous, audio, toggle, next]);

  const autoFlow = useAutoFlow(queue, index, setQueue, playSongs);
  const value = useMemo<PlayerContextValue>(
    () => ({
      autoFlow,
      queue,
      index,
      current,
      playing,
      shuffle,
      repeat,
      audio,
      playSongs,
      playNext,
      addToQueue,
      removeFromQueue,
      jumpTo,
      toggle,
      next: () => next(),
      previous,
      seek,
      setVolume,
      toggleShuffle,
      cycleRepeat,
      updateSongInQueue,
    }),
    [autoFlow, queue, index, current, playing, shuffle, repeat, audio, playSongs, playNext, addToQueue, removeFromQueue, jumpTo, toggle, next, previous, seek, setVolume, toggleShuffle, cycleRepeat, updateSongInQueue],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside PlayerProvider");
  return ctx;
}

/** Subscribes to playback position without re-rendering the whole tree. */
export function usePlaybackTime() {
  const { audio } = usePlayer();
  const subscribe = useCallback(
    (cb: () => void) => {
      const events = ["timeupdate", "durationchange", "loadedmetadata", "emptied", "seeked"];
      events.forEach((e) => audio.addEventListener(e, cb));
      return () => events.forEach((e) => audio.removeEventListener(e, cb));
    },
    [audio],
  );
  const position = useSyncExternalStore(subscribe, () => audio.currentTime);
  const duration = useSyncExternalStore(subscribe, () =>
    Number.isFinite(audio.duration) ? audio.duration : 0,
  );
  return { position, duration };
}

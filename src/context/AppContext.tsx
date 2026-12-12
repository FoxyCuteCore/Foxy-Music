import { listen } from "@tauri-apps/api/event";
import { Alert, Snackbar } from "@mui/material";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, errorMessage, type AppInfo, type ScanProgress, type Settings } from "../api";

interface Notice {
  key: number;
  message: string;
  severity: "success" | "info" | "warning" | "error";
}

interface AppContextValue {
  settings: Settings | null;
  appInfo: AppInfo | null;
  /** Patches settings locally right away and persists them shortly after. */
  updateSettings: (patch: Partial<Settings>) => void;
  setMusicFolder: (path: string) => Promise<boolean>;
  /** Incremented whenever the library database changes; use as an effect dependency. */
  libraryVersion: number;
  scanning: boolean;
  scanProgress: ScanProgress | null;
  rescan: (full?: boolean) => Promise<void>;
  notify: (message: string, severity?: Notice["severity"]) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const latest = useRef<Settings | null>(null);

  const notify = useCallback((message: string, severity: Notice["severity"] = "info") => {
    setNotice({ key: Date.now(), message, severity });
  }, []);

  const rescan = useCallback(
    async (full = false) => {
      setScanning(true);
      setScanProgress(null);
      try {
        const s = await api.scanLibrary(full);
        const changes = s.added + s.updated + s.removed;
        notify(
          changes
            ? `Library updated: ${s.added} added, ${s.updated} updated, ${s.removed} removed`
            : `Library is up to date (${s.total} songs)`,
          "success",
        );
      } catch (e) {
        notify(errorMessage(e), "error");
      } finally {
        setScanning(false);
        setScanProgress(null);
      }
    },
    [notify],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [s, info] = await Promise.all([api.getSettings(), api.appInfo()]);
        if (cancelled) return;
        latest.current = s;
        setSettings(s);
        setAppInfo(info);
        if (s.musicFolder && s.scanOnStartup) void rescan();
      } catch (e) {
        notify(errorMessage(e), "error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notify, rescan]);

  useEffect(() => {
    const unlisten = [
      listen<ScanProgress>("scan-progress", (e) => setScanProgress(e.payload)),
      listen("library-changed", () => setLibraryVersion((v) => v + 1)),
    ];
    return () => unlisten.forEach((p) => void p.then((f) => f()));
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      if (!latest.current) return;
      const next = { ...latest.current, ...patch };
      latest.current = next;
      setSettings(next);
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        api.saveSettings(next).catch((e) => notify(errorMessage(e), "error"));
      }, 400);
    },
    [notify],
  );

  const setMusicFolder = useCallback(
    async (path: string) => {
      try {
        const s = await api.setMusicFolder(path);
        latest.current = s;
        setSettings(s);
        notify(`Music folder set to ${s.musicFolder}`, "success");
        await rescan(true);
        return true;
      } catch (e) {
        notify(errorMessage(e), "error");
        return false;
      }
    },
    [notify, rescan],
  );

  const value = useMemo(
    () => ({
      settings,
      appInfo,
      updateSettings,
      setMusicFolder,
      libraryVersion,
      scanning,
      scanProgress,
      rescan,
      notify,
    }),
    [settings, appInfo, updateSettings, setMusicFolder, libraryVersion, scanning, scanProgress, rescan, notify],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <Snackbar
        key={notice?.key}
        open={!!notice}
        autoHideDuration={4000}
        onClose={(_, reason) => reason !== "clickaway" && setNotice(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{ mb: { xs: 18, md: 12 } }}
      >
        <Alert
          variant="filled"
          severity={notice?.severity ?? "info"}
          onClose={() => setNotice(null)}
          sx={{ borderRadius: 1, alignItems: "center" }}
        >
          {notice?.message}
        </Alert>
      </Snackbar>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

/** Loads data with the given loader and reloads whenever the library changes. */
export function useLibraryData<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const { libraryVersion, notify } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loader()
      .then((d) => !cancelled && setData(d))
      .catch((e) => {
        if (cancelled) return;
        const message = errorMessage(e);
        setError(message);
        notify(message, "error");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryVersion, reloadKey, ...deps]);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  return { data, loading, error, reload, setData };
}

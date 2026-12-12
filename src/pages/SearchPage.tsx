import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import YouTube from "@mui/icons-material/YouTube";
import { listen } from "@tauri-apps/api/event";
import {
  Alert,
  Box,
  CircularProgress,
  IconButton,
  InputBase,
  List,
  ListItem,
  ListItemText,
  Paper,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import { useDeferredValue, useEffect, useState } from "react";
import { api, errorMessage, type DownloadProgress, type Song, type YtTrack } from "../api";
import AlbumGrid from "../components/AlbumGrid";
import CoverArt from "../components/CoverArt";
import EmptyState from "../components/EmptyState";
import LoadingState from "../components/LoadingState";
import SongList from "../components/SongList";
import { useApp, useLibraryData } from "../context/AppContext";
import { usePlayer } from "../context/PlayerContext";
import { collectionName } from "../utils/format";

type TabId = "youtube" | "library";

interface DownloadState {
  progress: DownloadProgress | null;
  song?: Song;
  error?: string;
}

function LibraryResults({ query }: { query: string }) {
  const { data } = useLibraryData(
    async () =>
      query
        ? Promise.all([api.getSongs({ search: query, limit: 100 }), api.getAlbums(query)])
        : null,
    [query],
  );
  if (!query) return <EmptyState icon={SearchRounded} title="Search your library" message="Find songs, artists, albums and genres." />;
  if (!data) return <LoadingState />;
  const [songs, albums] = data;
  if (!songs.length && !albums.length) return <EmptyState icon={SearchRounded} title="No results" message={`Nothing in your library matches “${query}”.`} />;
  return (
    <>
      {songs.length > 0 && (
        <>
          <Typography variant="h6" sx={{ mb: 1, px: 0.5 }}>Songs</Typography>
          <SongList songs={songs} />
        </>
      )}
      {albums.length > 0 && (
        <>
          <Typography variant="h6" sx={{ mt: 3, mb: 1, px: 0.5 }}>Albums</Typography>
          <AlbumGrid albums={albums.slice(0, 24)} />
        </>
      )}
    </>
  );
}

function YouTubeResults({ submitted }: { submitted: string }) {
  const { notify, settings, libraryVersion } = useApp();
  const { playSongs } = usePlayer();
  const [results, setResults] = useState<YtTrack[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const [librarySongs, setLibrarySongs] = useState<Record<string, Song> | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  useEffect(() => {
    const un = listen<DownloadProgress>("download-progress", (e) =>
      setDownloads((d) => ({ ...d, [e.payload.videoId]: { ...d[e.payload.videoId], progress: e.payload } })),
    );
    return () => void un.then((f) => f());
  }, []);

  useEffect(() => {
    if (!submitted) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .youtubeSearch(submitted)
      .then((r) => !cancelled && setResults(r))
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [submitted]);

  useEffect(() => {
    let cancelled = false;
    setLibrarySongs(null);
    setLibraryError(null);
    if (results && settings?.musicFolder) {
      api.youtubeLibraryTracks(results)
        .then((songs) => !cancelled && setLibrarySongs(songs))
        .catch((e) => !cancelled && setLibraryError(`Unable to check your library: ${errorMessage(e)}`));
    }
    return () => {
      cancelled = true;
    };
  }, [results, libraryVersion, settings?.musicFolder]);

  const download = async (t: YtTrack) => {
    setDownloads((d) => ({ ...d, [t.videoId]: { progress: null } }));
    try {
      const song = await api.youtubeDownload(t);
      setDownloads((d) => ({ ...d, [t.videoId]: { ...d[t.videoId], song } }));
      setLibrarySongs((songs) => songs ? { ...songs, [t.videoId]: song } : null);
      notify(`Downloaded “${song.title}” to your library`, "success");
    } catch (e) {
      const msg = errorMessage(e);
      setDownloads((d) => ({ ...d, [t.videoId]: { ...d[t.videoId], error: msg } }));
      notify(`Download failed: ${msg}`, "error");
    }
  };

  if (!settings?.musicFolder)
    return <Alert severity="info">Choose a music folder in Settings before downloading songs.</Alert>;
  if (!submitted)
    return (
      <EmptyState
        icon={YouTube}
        title="Search YouTube Music"
        message="Find songs on YouTube Music and download them to your library. They're saved as Album artist / Album / Song with tags and cover art."
      />
    );
  if (loading) return <LoadingState />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (libraryError) return <Alert severity="error">{libraryError}</Alert>;
  if (!results?.length) return <EmptyState icon={SearchRounded} title="No results" />;

  return (
    <List disablePadding>
      {results.map((t) => {
        const state = downloads[t.videoId];
        const song = librarySongs ? librarySongs[t.videoId] : state?.song;
        const p = state?.progress;
        const busy = !!state && !song && !state.song && !state.error;
        const pct = p && p.total ? (p.downloaded / p.total) * 100 : undefined;
        let action;
        if (song) {
          action = (
            <Tooltip title="Already in library · Play">
              <IconButton onClick={() => playSongs([song])} color="success" aria-label={`Already in library: ${t.title}. Play`}>
                <CheckCircleRounded />
              </IconButton>
            </Tooltip>
          );
        } else if (busy || !librarySongs) {
          action = (
            <Tooltip title={!librarySongs ? "Checking library…" : p?.stage === "tagging" ? "Saving tags…" : pct != null ? `${Math.round(pct)}%` : "Starting…"}>
              <Box sx={{ position: "relative", display: "grid", placeItems: "center", width: 40, height: 40 }}>
                <CircularProgress size={28} variant={pct == null || p?.stage === "tagging" ? "indeterminate" : "determinate"} value={pct} />
              </Box>
            </Tooltip>
          );
        } else {
          action = (
            <Tooltip title={state?.error ? `Failed: ${state.error}. Retry?` : "Download to library"}>
              <IconButton onClick={() => download(t)} aria-label={`Download ${t.title}`} color={state?.error ? "error" : "default"}>
                {state?.error ? <ErrorOutlineRounded /> : <DownloadRounded />}
              </IconButton>
            </Tooltip>
          );
        }
        return (
          <ListItem key={t.videoId} secondaryAction={action} sx={{ gap: 2, borderRadius: 3, pr: 8 }}>
            <CoverArt path={t.thumbnail} size={56} />
            <ListItemText
              primary={t.title}
              secondary={[t.artists.join(", "), t.album && collectionName(t.album), t.duration].filter(Boolean).join(" • ")}
              slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
            />
          </ListItem>
        );
      })}
    </List>
  );
}

export default function SearchPage() {
  const theme = useTheme();
  const [tab, setTab] = useState<TabId>(() => (sessionStorage.getItem("foxy-music:searchTab") as TabId) || "youtube");
  const [input, setInput] = useState(() => sessionStorage.getItem("foxy-music:searchQuery") ?? "");
  const [submitted, setSubmitted] = useState(input);
  const deferred = useDeferredValue(input.trim());

  useEffect(() => sessionStorage.setItem("foxy-music:searchTab", tab), [tab]);
  useEffect(() => sessionStorage.setItem("foxy-music:searchQuery", submitted), [submitted]);

  const submit = () => setSubmitted(input.trim());

  return (
    <>
      <Paper
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        elevation={0}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          pl: 2,
          pr: 0.5,
          height: 56,
          borderRadius: 7,
          bgcolor: theme.m3.surfaceContainerHigh,
          mb: 1,
        }}
      >
        <SearchRounded color="action" />
        <InputBase
          autoFocus
          placeholder={tab === "youtube" ? "Search YouTube Music" : "Search your library"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          sx={{ flex: 1, fontSize: 16 }}
          inputProps={{ "aria-label": "Search", enterKeyHint: "search" }}
        />
        {input && (
          <IconButton aria-label="Clear" onClick={() => { setInput(""); setSubmitted(""); }}>
            <CloseRounded />
          </IconButton>
        )}
      </Paper>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="fullWidth" sx={{ mb: 2 }}>
        <Tab value="youtube" label="YouTube Music" icon={<YouTube />} iconPosition="start" />
        <Tab value="library" label="Your library" icon={<SearchRounded />} iconPosition="start" />
      </Tabs>
      {tab === "youtube" ? <YouTubeResults submitted={submitted} /> : <LibraryResults query={deferred} />}
    </>
  );
}

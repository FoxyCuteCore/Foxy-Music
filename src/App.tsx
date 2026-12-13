import { CssBaseline, ThemeProvider, useMediaQuery } from "@mui/material";
import { lazy, Suspense, useMemo, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import LoadingState from "./components/LoadingState";
import PlaybackQueue from "./components/PlaybackQueue";
import { SongActionsProvider } from "./components/SongActions";
import { AppProvider, useApp } from "./context/AppContext";
import { PlayerProvider } from "./context/PlayerContext";
import AlbumDetailPage from "./pages/AlbumDetailPage";
import AlbumsPage from "./pages/AlbumsPage";
import ArtistDetailPage from "./pages/ArtistDetailPage";
import GenreDetailPage from "./pages/GenreDetailPage";
import GenresPage from "./pages/GenresPage";
import HomePage from "./pages/HomePage";
import PlaylistDetailPage from "./pages/PlaylistDetailPage";
import PlaylistsPage from "./pages/PlaylistsPage";
import SearchPage from "./pages/SearchPage";
import SettingsPage from "./pages/SettingsPage";
import SongsPage from "./pages/SongsPage";
import { buildTheme } from "./theme";

const AutoFlowPage = lazy(() => import("./pages/AutoFlowPage"));

function M3Theme({ children }: { children: ReactNode }) {
  const { settings } = useApp();
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const mode = settings?.themeMode ?? "system";
  const dark = mode === "dark" || (mode === "system" && prefersDark);
  const accent = settings?.accentColor ?? "#ff7a3d";
  const darkTheme = settings?.darkTheme;
  const theme = useMemo(() => buildTheme(accent, dark, darkTheme), [accent, dark, darkTheme]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme />
      {children}
    </ThemeProvider>
  );
}

export default function App() {
  return (
    <AppProvider>
      <M3Theme>
        <HashRouter>
          <PlayerProvider>
            <SongActionsProvider>
              <Layout>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/search" element={<SearchPage />} />
                  <Route path="/songs" element={<SongsPage />} />
                  <Route path="/albums" element={<AlbumsPage />} />
                  <Route path="/albums/:artist/:album" element={<AlbumDetailPage />} />
                  <Route path="/artists/:artist" element={<ArtistDetailPage />} />
                  <Route path="/genres" element={<GenresPage />} />
                  <Route path="/genres/:genre" element={<GenreDetailPage />} />
                  <Route path="/playlists" element={<PlaylistsPage />} />
                  <Route path="/playlists/:path" element={<PlaylistDetailPage />} />
                  <Route path="/queue" element={<PlaybackQueue />} />
                  <Route path="/auto-flow" element={<Suspense fallback={<LoadingState />}><AutoFlowPage /></Suspense>} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Layout>
            </SongActionsProvider>
          </PlayerProvider>
        </HashRouter>
      </M3Theme>
    </AppProvider>
  );
}

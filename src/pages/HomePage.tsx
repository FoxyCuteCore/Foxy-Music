import LibraryMusicRounded from "@mui/icons-material/LibraryMusicRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import ShuffleRounded from "@mui/icons-material/ShuffleRounded";
import { Box, Button, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { api, type Song } from "../api";
import { AlbumCard } from "../components/AlbumGrid";
import EmptyState from "../components/EmptyState";
import LoadingState from "../components/LoadingState";
import NoLibrary from "../components/NoLibrary";
import Shelf from "../components/Shelf";
import SongCard from "../components/SongCard";
import { useApp, useLibraryData } from "../context/AppContext";
import { usePlayer } from "../context/PlayerContext";

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function HomePage() {
  const { settings, rescan, scanning } = useApp();
  const { playSongs } = usePlayer();
  const navigate = useNavigate();
  const { data, loading, reload } = useLibraryData(() => api.getHome());

  if (settings && !settings.musicFolder) return <NoLibrary />;
  if (loading && !data) return <LoadingState />;
  if (!data) return null;
  if (!data.totalSongs) {
    return (
      <EmptyState
        icon={LibraryMusicRounded}
        title="Your library is empty"
        message="No music was found in your music folder yet. Add some files or download songs from YouTube Music, then rescan."
        action={
          <Button variant="contained" startIcon={<RefreshRounded />} onClick={() => rescan()} disabled={scanning}>
            Rescan
          </Button>
        }
      />
    );
  }

  const songShelf = (title: string, songs: Song[], action?: React.ReactNode) =>
    songs.length > 0 && (
      <Shelf title={title} action={action}>
        {songs.map((s, i) => (
          <SongCard key={s.id} song={s} onPlay={() => playSongs(songs, i)} />
        ))}
      </Shelf>
    );

  const shuffleAll = async () => playSongs(await api.getSongs({ sort: "title" }), 0, { shuffle: true });

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 2, mb: 3, px: 0.5 }}>
        <Box sx={{ flex: 1, minWidth: 200 }}>
          <Typography variant="h4" component="h1" sx={{ fontSize: { xs: 28, md: 34 } }}>
            {greeting()}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {data.totalSongs} songs in your library
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<ShuffleRounded />} onClick={shuffleAll}>
          Shuffle all
        </Button>
      </Box>
      {songShelf(
        "Suggested for you",
        data.suggested,
        <Button size="small" startIcon={<RefreshRounded />} onClick={reload}>
          Refresh
        </Button>,
      )}
      {songShelf("Recently added", data.recentlyAdded)}
      {songShelf("Recently played", data.recentlyPlayed)}
      {songShelf("Most played", data.mostPlayed)}
      {data.albumsToExplore.length > 0 && (
        <Shelf
          title="Albums to explore"
          action={
            <Button size="small" onClick={() => navigate("/albums")}>
              See all
            </Button>
          }
        >
          {data.albumsToExplore.map((a) => (
            <Box key={`${a.albumArtist}\u0000${a.name}`} sx={{ width: { xs: 156, md: 184 }, flexShrink: 0 }}>
              <AlbumCard album={a} />
            </Box>
          ))}
        </Shelf>
      )}
    </Box>
  );
}

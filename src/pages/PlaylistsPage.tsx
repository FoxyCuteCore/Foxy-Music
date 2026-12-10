import AddRounded from "@mui/icons-material/AddRounded";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import {
  Button,
  Card,
  CardActionArea,
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  TextField,
  Typography,
  useTheme,
} from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, errorMessage } from "../api";
import EmptyState from "../components/EmptyState";
import LoadingState from "../components/LoadingState";
import NoLibrary from "../components/NoLibrary";
import PageHeader from "../components/PageHeader";
import { useApp, useLibraryData } from "../context/AppContext";
import { plural } from "../utils/format";
import { playlistRoute } from "../utils/routes";

export function NameDialog({
  open,
  title,
  initial = "",
  confirm,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initial?: string;
  confirm: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth slotProps={{ transition: { onEnter: () => setName(initial) } }}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && onSubmit(name.trim())}
          sx={{ mt: 1 }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!name.trim()} onClick={() => onSubmit(name.trim())}>
          {confirm}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function PlaylistsPage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { settings, notify } = useApp();
  const [creating, setCreating] = useState(false);
  const { data: playlists, loading } = useLibraryData(() => api.listPlaylists());

  if (settings && !settings.musicFolder) return <NoLibrary />;

  const create = async (name: string) => {
    try {
      const p = await api.createPlaylist(name);
      setCreating(false);
      navigate(playlistRoute(p.path));
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  };

  return (
    <>
      <PageHeader
        title="Playlists"
        subtitle={playlists ? `${plural(playlists.length, "playlist")} in your music folder` : undefined}
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setCreating(true)} sx={{ display: { xs: "none", md: "inline-flex" } }}>
            New playlist
          </Button>
        }
      />
      {loading && !playlists ? (
        <LoadingState />
      ) : playlists?.length ? (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(auto-fill, minmax(260px, 1fr))" }, gap: 1.5 }}>
          {playlists.map((p) => (
            <Card key={p.path}>
              <CardActionArea onClick={() => navigate(playlistRoute(p.path))} sx={{ display: "flex", justifyContent: "flex-start", gap: 2, p: 1.5 }}>
                <Box sx={{ width: 64, height: 64, borderRadius: 3, display: "grid", placeItems: "center", bgcolor: theme.m3.tertiaryContainer, color: theme.m3.onTertiaryContainer, flexShrink: 0 }}>
                  <QueueMusicRounded fontSize="large" />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle1" noWrap>
                    {p.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {plural(p.trackCount, "song")}
                  </Typography>
                </Box>
              </CardActionArea>
            </Card>
          ))}
        </Box>
      ) : (
        <EmptyState
          icon={QueueMusicRounded}
          title="No playlists yet"
          message="Playlists are saved as .m3u files in the root of your music folder, so other players can use them too."
          action={
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setCreating(true)}>
              Create playlist
            </Button>
          }
        />
      )}
      <Fab
        aria-label="New playlist"
        onClick={() => setCreating(true)}
        sx={{ position: "fixed", right: 16, bottom: "calc(170px + env(safe-area-inset-bottom))", display: { md: "none" } }}
      >
        <AddRounded />
      </Fab>
      <NameDialog open={creating} title="New playlist" confirm="Create" onClose={() => setCreating(false)} onSubmit={create} />
    </>
  );
}

import AddRounded from "@mui/icons-material/AddRounded";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { api, errorMessage, type PlaylistInfo, type Song } from "../api";
import { useApp } from "../context/AppContext";

interface Props {
  songs: Song[] | null;
  onClose: () => void;
}

export default function AddToPlaylistDialog({ songs, onClose }: Props) {
  const { notify } = useApp();
  const [playlists, setPlaylists] = useState<PlaylistInfo[]>([]);
  const [newName, setNewName] = useState("");

  useEffect(() => {
    if (!songs) return;
    setNewName("");
    api.listPlaylists().then(setPlaylists).catch((e) => notify(errorMessage(e), "error"));
  }, [songs, notify]);

  const add = async (p: PlaylistInfo) => {
    if (!songs) return;
    try {
      await api.addToPlaylist(p.path, songs.map((s) => s.id));
      notify(`Added ${songs.length === 1 ? `"${songs[0].title}"` : `${songs.length} songs`} to ${p.name}`, "success");
      onClose();
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  };

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      const p = await api.createPlaylist(name);
      await add(p);
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  };

  return (
    <Dialog open={!!songs} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Add to playlist</DialogTitle>
      <DialogContent sx={{ px: 1.5 }}>
        <Stack direction="row" sx={{ gap: 1, px: 1.5, py: 1 }}>
          <TextField
            size="small"
            fullWidth
            label="New playlist"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
          />
          <Button variant="contained" onClick={create} disabled={!newName.trim()} sx={{ minWidth: 0, px: 2 }}>
            <AddRounded />
          </Button>
        </Stack>
        <List>
          {playlists.map((p) => (
            <ListItemButton key={p.path} onClick={() => add(p)}>
              <ListItemIcon>
                <QueueMusicRounded />
              </ListItemIcon>
              <ListItemText primary={p.name} secondary={`${p.trackCount} songs`} />
            </ListItemButton>
          ))}
          {!playlists.length && (
            <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>
              No playlists yet. Create one above.
            </Typography>
          )}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}

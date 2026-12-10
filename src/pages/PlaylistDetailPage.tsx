import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardRounded";
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import DriveFileRenameOutlineRounded from "@mui/icons-material/DriveFileRenameOutlineRounded";
import EditNoteRounded from "@mui/icons-material/EditNoteRounded";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import RemoveCircleOutlineRounded from "@mui/icons-material/RemoveCircleOutlineRounded";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Tooltip,
} from "@mui/material";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, errorMessage, type Song } from "../api";
import EmptyState from "../components/EmptyState";
import LoadingState from "../components/LoadingState";
import SongList from "../components/SongList";
import { useApp, useLibraryData } from "../context/AppContext";
import { decodeKey, formatTotalDuration, plural } from "../utils/format";
import { playlistRoute } from "../utils/routes";
import CollectionHeader from "./CollectionHeader";
import { NameDialog } from "./PlaylistsPage";

export default function PlaylistDetailPage() {
  const params = useParams();
  const path = decodeKey(params.path);
  const navigate = useNavigate();
  const { notify } = useApp();
  const { data, reload, setData } = useLibraryData(() => api.getPlaylist(path), [path]);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!data) return <LoadingState />;

  const songs: Song[] = data.entries.flatMap((e) => (e.song ? [e.song] : []));
  // Map from song list index back to entry index (missing files are skipped in the list).
  const entryIndex = data.entries.flatMap((e, i) => (e.song ? [i] : []));
  const missing = data.entries.length - songs.length;

  const save = async (paths: string[]) => {
    const prev = data;
    setData({
      ...data,
      entries: paths.map((p) => data.entries.find((e) => e.path === p) ?? { path: p, song: null }),
    });
    try {
      await api.savePlaylist(path, paths);
      reload();
    } catch (e) {
      setData(prev);
      notify(errorMessage(e), "error");
    }
  };

  const paths = data.entries.map((e) => e.path);
  const removeAt = (songIdx: number) => save(paths.filter((_, i) => i !== entryIndex[songIdx]));
  const move = (songIdx: number, dir: -1 | 1) => {
    const from = entryIndex[songIdx];
    const to = entryIndex[songIdx + dir];
    if (to == null) return;
    const next = paths.slice();
    [next[from], next[to]] = [next[to], next[from]];
    void save(next);
  };

  const rename = async (name: string) => {
    try {
      const p = await api.renamePlaylist(path, name);
      setRenaming(false);
      navigate(playlistRoute(p.path), { replace: true });
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  };

  const remove = async () => {
    try {
      await api.deletePlaylist(path);
      notify(`Deleted ${data.name}`, "success");
      navigate("/playlists", { replace: true });
    } catch (e) {
      notify(errorMessage(e), "error");
    }
  };

  return (
    <>
      <CollectionHeader
        kind="Playlist"
        title={data.name}
        subtitle={`${plural(songs.length, "song")} • ${formatTotalDuration(songs.reduce((a, s) => a + s.duration, 0))}`}
        cover={songs.find((s) => s.coverPath)?.coverPath}
        icon={QueueMusicRounded}
        songs={songs}
        extra={
          <>
            <Tooltip title={editing ? "Done reordering" : "Reorder"}>
              <IconButton onClick={() => setEditing((v) => !v)} color={editing ? "primary" : "default"} aria-pressed={editing} aria-label="Reorder songs">
                <EditNoteRounded />
              </IconButton>
            </Tooltip>
            <Tooltip title="Rename">
              <IconButton onClick={() => setRenaming(true)} aria-label="Rename playlist">
                <DriveFileRenameOutlineRounded />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete playlist">
              <IconButton onClick={() => setDeleting(true)} aria-label="Delete playlist">
                <DeleteOutlineRounded />
              </IconButton>
            </Tooltip>
          </>
        }
      />
      {missing > 0 && (
        <Alert
          severity="warning"
          icon={<WarningAmberRounded />}
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => save(data.entries.filter((e) => e.song).map((e) => e.path))}>
              Remove
            </Button>
          }
        >
          {plural(missing, "entry", "entries")} could not be found in your library.
        </Alert>
      )}
      {songs.length ? (
        <SongList
          songs={songs}
          extraActions={(_, i) => [
            { label: "Remove from playlist", icon: <RemoveCircleOutlineRounded />, onClick: () => removeAt(i) },
          ]}
          trailing={
            editing
              ? (_, i) => (
                  <>
                    <IconButton size="small" aria-label="Move up" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, -1); }}>
                      <ArrowUpwardRounded fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label="Move down" disabled={i === songs.length - 1} onClick={(e) => { e.stopPropagation(); move(i, 1); }}>
                      <ArrowDownwardRounded fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label="Remove" onClick={(e) => { e.stopPropagation(); removeAt(i); }}>
                      <RemoveCircleOutlineRounded fontSize="small" />
                    </IconButton>
                  </>
                )
              : undefined
          }
        />
      ) : (
        <EmptyState
          icon={QueueMusicRounded}
          title="This playlist is empty"
          message="Use “Add to playlist” from any song's menu to add music here."
        />
      )}
      <NameDialog open={renaming} title="Rename playlist" initial={data.name} confirm="Rename" onClose={() => setRenaming(false)} onSubmit={rename} />
      <Dialog open={deleting} onClose={() => setDeleting(false)}>
        <DialogTitle>Delete “{data.name}”?</DialogTitle>
        <DialogContent>
          <DialogContentText>The playlist file will be deleted. Your songs are not affected.</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleting(false)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={remove}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

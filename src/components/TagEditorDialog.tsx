import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ImageRounded from "@mui/icons-material/ImageRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
  type TextFieldProps,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage, type CoverUpdate, type EditableTags, type Song, type TagInfo } from "../api";
import { useApp } from "../context/AppContext";
import { usePlayer } from "../context/PlayerContext";
import CoverArt from "./CoverArt";

interface Props {
  song: Song | null;
  onClose: () => void;
}

const numOrNull = (v: string) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export default function TagEditorDialog({ song, onClose }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const { notify } = useApp();
  const { updateSongInQueue } = usePlayer();
  const [info, setInfo] = useState<TagInfo | null>(null);
  const [tags, setTags] = useState<EditableTags | null>(null);
  const [cover, setCover] = useState<CoverUpdate>({ action: "keep" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const lookupRequest = useRef(0);

  useEffect(() => {
    setInfo(null);
    setTags(null);
    setError(null);
    setCover({ action: "keep" });
    setLookingUp(false);
    if (!song) return;
    let active = true;
    api
      .getSongTags(song.id)
      .then((i) => {
        if (!active) return;
        setInfo(i);
        setTags(i.tags);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
      lookupRequest.current++;
    };
  }, [song]);

  const set = <K extends keyof EditableTags>(key: K, value: EditableTags[K]) => {
    if (lookingUp && ["title", "artist", "albumArtist", "album", "genre"].includes(key)) {
      lookupRequest.current++;
      setLookingUp(false);
    }
    setTags((t) => (t ? { ...t, [key]: value } : t));
  };

  const lookupGenre = async () => {
    if (!tags) return;
    const request = ++lookupRequest.current;
    setLookingUp(true);
    setError(null);
    try {
      // Downloads credit all artists but use the first one as the album artist.
      const artist = tags.albumArtist && tags.artist.startsWith(`${tags.albumArtist}, `)
        ? tags.albumArtist
        : tags.artist;
      const genre = await api.lookupGenre(tags.title, artist, tags.album);
      if (request === lookupRequest.current) {
        setTags((t) => t && { ...t, genre });
      }
    } catch (e) {
      if (request === lookupRequest.current) setError(errorMessage(e));
    } finally {
      if (request === lookupRequest.current) setLookingUp(false);
    }
  };

  const text = (key: keyof EditableTags, label: string, extra: TextFieldProps = {}) => (
    <TextField
      fullWidth
      label={label}
      value={(tags?.[key] as string | null) ?? ""}
      onChange={(e) => set(key, e.target.value as never)}
      disabled={!info?.writable}
      {...extra}
    />
  );
  const num = (key: keyof EditableTags, label: string) => (
    <TextField
      fullWidth
      label={label}
      type="number"
      slotProps={{ htmlInput: { min: 0 } }}
      value={(tags?.[key] as number | null) ?? ""}
      onChange={(e) => set(key, numOrNull(e.target.value) as never)}
      disabled={!info?.writable}
    />
  );

  const pickCover = async () => {
    const file = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "webp", "gif", "bmp"] }],
    });
    if (typeof file === "string") setCover({ action: "file", value: file });
  };

  const save = async () => {
    if (!song || !tags) return;
    setSaving(true);
    try {
      const updated = await api.updateSongTags(song.id, tags, cover);
      updateSongInQueue(updated);
      notify("Tags saved", "success");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const coverPreview =
    cover.action === "file" ? cover.value : cover.action === "remove" ? null : song?.coverPath;

  return (
    <Dialog open={!!song} onClose={onClose} fullScreen={fullScreen} maxWidth="md" fullWidth>
      <DialogTitle>Edit song info</DialogTitle>
      <DialogContent dividers>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {!tags && !error && (
          <Box sx={{ display: "grid", placeItems: "center", py: 6 }}>
            <CircularProgress />
          </Box>
        )}
        {tags && info && (
          <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 3 }}>
            <Stack sx={{ alignItems: "center", gap: 1 }}>
              <CoverArt path={coverPreview} size={180} radius={16} />
              <Stack direction="row" sx={{ gap: 1 }}>
                <Button size="small" startIcon={<ImageRounded />} onClick={pickCover} disabled={!info.writable}>
                  Change
                </Button>
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<DeleteOutlineRounded />}
                  onClick={() => setCover({ action: "remove" })}
                  disabled={!info.writable}
                >
                  Remove
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center" }}>
                {info.format.toUpperCase()}
                {info.tagType ? ` · ${info.tagType}` : ""}
              </Typography>
            </Stack>
            <Box sx={{ flex: 1 }}>
              {!info.writable && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  This file type doesn't support editing tags.
                </Alert>
              )}
              <Grid container spacing={2}>
                <Grid size={12}>{text("title", "Title")}</Grid>
                <Grid size={{ xs: 12, sm: 6 }}>{text("artist", "Artist")}</Grid>
                <Grid size={{ xs: 12, sm: 6 }}>{text("albumArtist", "Album artist")}</Grid>
                <Grid size={{ xs: 12, sm: 8 }}>{text("album", "Album")}</Grid>
                <Grid size={{ xs: 12, sm: 4 }}>{num("year", "Year")}</Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  {text("genre", "Genre", {
                    slotProps: { input: { endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          edge="end"
                          aria-label="Look up genre on Deezer"
                          title="Look up genre on Deezer"
                          onClick={lookupGenre}
                          disabled={!info.writable || lookingUp || saving}
                        >
                          {lookingUp ? <CircularProgress size={22} /> : <SearchRounded />}
                        </IconButton>
                      </InputAdornment>
                    ) } },
                  })}
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>{text("composer", "Composer")}</Grid>
                <Grid size={{ xs: 6, sm: 3 }}>{num("trackNumber", "Track")}</Grid>
                <Grid size={{ xs: 6, sm: 3 }}>{num("trackTotal", "of")}</Grid>
                <Grid size={{ xs: 6, sm: 3 }}>{num("discNumber", "Disc")}</Grid>
                <Grid size={{ xs: 6, sm: 3 }}>{num("discTotal", "of")}</Grid>
                <Grid size={12}>{text("comment", "Comment")}</Grid>
                <Grid size={12}>{text("lyrics", "Lyrics", { multiline: true, minRows: 3, maxRows: 10 })}</Grid>
              </Grid>
            </Box>
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!tags || !info?.writable || saving || lookingUp}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

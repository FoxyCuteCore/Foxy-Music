import EditRounded from "@mui/icons-material/EditRounded";
import EqualizerRounded from "@mui/icons-material/EqualizerRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import PlaylistAddRounded from "@mui/icons-material/PlaylistAddRounded";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import {
  Box,
  Dialog,
  IconButton,
  Slide,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { TransitionProps } from "@mui/material/transitions";
import { forwardRef, useEffect, type ReactElement, type Ref } from "react";
import { Link, useNavigate } from "react-router-dom";
import { fileUrl } from "../api";
import { usePlayer } from "../context/PlayerContext";
import ArtistAlbumLinks from "./ArtistAlbumLinks";
import CoverArt from "./CoverArt";
import { QueueDock, QueueToggle } from "./PlaybackQueue";
import PlayerControls, { VolumeControl } from "./PlayerControls";
import SeekBar from "./SeekBar";
import { useSongActions } from "./SongActions";

const SlideUp = forwardRef(function SlideUp(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>,
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

interface Props {
  open: boolean;
  onClose: () => void;
  queueOpen: boolean;
  onToggleQueue: () => void;
}

export default function NowPlaying({ open, onClose, queueOpen, onToggleQueue }: Props) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const navigate = useNavigate();
  const { current } = usePlayer();
  const { openAddToPlaylist, openTagEditor } = useSongActions();
  const art = fileUrl(current?.coverPath);

  useEffect(() => {
    if (open && !current) onClose();
  }, [open, current, onClose]);

  return (
    <Dialog fullScreen open={open && !!current} onClose={onClose} slots={{ transition: SlideUp }}>
      <Box
        sx={{
          position: "relative",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          bgcolor: theme.m3.surfaceContainer,
          overflow: "hidden",
          pt: "env(safe-area-inset-top)",
          pb: "env(safe-area-inset-bottom)",
        }}
      >
        {art && (
          <Box
            aria-hidden
            sx={{
              position: "absolute",
              inset: -80,
              backgroundImage: `url("${art}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: "blur(80px) saturate(1.4)",
              opacity: theme.palette.mode === "dark" ? 0.35 : 0.25,
            }}
          />
        )}
        <Stack direction="row" sx={{ alignItems: "center", p: 1, position: "relative" }}>
          <IconButton onClick={onClose} aria-label="Close now playing">
            <ExpandMoreRounded />
          </IconButton>
          <Typography variant="subtitle2" sx={{ flex: 1, textAlign: "center" }}>
            Now playing
          </Typography>
          <Tooltip title="Equalizer">
            <IconButton
              onClick={() => {
                onClose();
                navigate("/settings#equalizer");
              }}
            >
              <EqualizerRounded />
            </IconButton>
          </Tooltip>
        </Stack>
        {current && (
          <Box sx={{ position: "relative", flex: 1, minHeight: 0, display: "flex" }}>
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                gap: 3,
                px: { xs: 3, md: 6 },
                pb: 3,
              }}
            >
              <CoverArt
                path={current.coverPath}
                size="min(100%, 46vh, 520px)"
                radius={28}
                sx={{ boxShadow: "0 16px 48px rgba(0,0,0,.25)" }}
              />
              <Box sx={{ width: "100%", maxWidth: 560 }}>
                <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="h5" noWrap>
                      {current.title}
                    </Typography>
                    <Typography variant="body1" color="text.secondary" noWrap>
                      <ArtistAlbumLinks song={current} onNavigate={onClose} />
                    </Typography>
                  </Box>
                  <IconButton aria-label="Add to playlist" onClick={() => openAddToPlaylist([current])}>
                    <PlaylistAddRounded />
                  </IconButton>
                  <IconButton aria-label="Edit song info" onClick={() => openTagEditor(current)}>
                    <EditRounded />
                  </IconButton>
                </Stack>
                <Box sx={{ mt: 2 }}>
                  <SeekBar />
                </Box>
                <PlayerControls size="large" />
                {!desktop && (
                  <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 2 }}>
                    <IconButton component={Link} to="/queue" onClick={onClose} aria-label="Show queue">
                      <QueueMusicRounded />
                    </IconButton>
                  </Box>
                )}
              </Box>
            </Box>
            {desktop && <QueueDock open={queueOpen} id="now-playing-queue" />}
          </Box>
        )}
        {desktop && (
          <Stack direction="row" sx={{ position: "relative", justifyContent: "flex-end", alignItems: "center", gap: 2, px: 2, py: 1 }}>
            <VolumeControl width={200} />
            <QueueToggle open={queueOpen} onToggle={onToggleQueue} controls="now-playing-queue" />
          </Stack>
        )}
      </Box>
    </Dialog>
  );
}

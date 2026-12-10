import CloseRounded from "@mui/icons-material/CloseRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import EqualizerRounded from "@mui/icons-material/EqualizerRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import PlaylistAddRounded from "@mui/icons-material/PlaylistAddRounded";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import {
  Box,
  Dialog,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Slide,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { TransitionProps } from "@mui/material/transitions";
import { forwardRef, useEffect, useRef, useState, type ReactElement, type Ref } from "react";
import { useNavigate } from "react-router-dom";
import { fileUrl } from "../api";
import { usePlayer } from "../context/PlayerContext";
import { formatDuration } from "../utils/format";
import CoverArt from "./CoverArt";
import PlayerControls, { VolumeControl } from "./PlayerControls";
import SeekBar from "./SeekBar";
import { useSongActions } from "./SongActions";

const SlideUp = forwardRef(function SlideUp(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>,
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

function Queue() {
  const theme = useTheme();
  const { queue, index, jumpTo, removeFromQueue } = usePlayer();
  const activeRef = useRef<HTMLDivElement>(null);
  useEffect(() => activeRef.current?.scrollIntoView({ block: "center" }), [index]);
  return (
    <List dense sx={{ overflowY: "auto", flex: 1 }}>
      {queue.map((s, i) => (
        <ListItemButton
          key={`${s.id}-${i}`}
          ref={i === index ? activeRef : undefined}
          onClick={() => jumpTo(i)}
          sx={{ gap: 1.5, bgcolor: i === index ? theme.m3.secondaryContainer : undefined }}
        >
          <CoverArt path={s.coverPath} size={40} />
          <ListItemText
            primary={s.title}
            secondary={s.artist}
            slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
          />
          <Typography variant="caption" color="text.secondary">
            {formatDuration(s.duration)}
          </Typography>
          <IconButton
            size="small"
            aria-label="Remove from queue"
            onClick={(e) => {
              e.stopPropagation();
              removeFromQueue(i);
            }}
          >
            <CloseRounded fontSize="small" />
          </IconButton>
        </ListItemButton>
      ))}
    </List>
  );
}

export default function NowPlaying({ open, onClose }: { open: boolean; onClose: () => void }) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const navigate = useNavigate();
  const { current, queue } = usePlayer();
  const { openAddToPlaylist, openTagEditor } = useSongActions();
  const [showQueue, setShowQueue] = useState(false);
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
          <Box
            sx={{
              position: "relative",
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: desktop ? "row" : "column",
              gap: 4,
              px: { xs: 3, md: 6 },
              pb: 3,
            }}
          >
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: showQueue && !desktop ? "none" : "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                gap: 3,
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
                      {current.artist} • {current.album}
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
                <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mt: 2 }}>
                  {desktop ? <VolumeControl width={200} /> : <span />}
                  {!desktop && (
                    <IconButton onClick={() => setShowQueue(true)} aria-label="Show queue">
                      <QueueMusicRounded />
                    </IconButton>
                  )}
                </Stack>
              </Box>
            </Box>
            {(desktop || showQueue) && (
              <Box
                sx={{
                  width: desktop ? 400 : "100%",
                  flex: desktop ? "none" : 1,
                  minHeight: 0,
                  display: "flex",
                  flexDirection: "column",
                  bgcolor: theme.m3.surfaceContainerLow,
                  borderRadius: 6,
                  p: 1,
                }}
              >
                <Stack direction="row" sx={{ alignItems: "center", px: 1.5, py: 1 }}>
                  <Typography variant="subtitle1" component="h2" sx={{ flex: 1, fontWeight: 500 }}>
                    Up next · {queue.length} songs
                  </Typography>
                  {!desktop && (
                    <IconButton onClick={() => setShowQueue(false)} aria-label="Hide queue">
                      <CloseRounded />
                    </IconButton>
                  )}
                </Stack>
                <Queue />
              </Box>
            )}
          </Box>
        )}
      </Box>
    </Dialog>
  );
}

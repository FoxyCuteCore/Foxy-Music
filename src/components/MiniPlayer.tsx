import PauseRounded from "@mui/icons-material/PauseRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import SkipNextRounded from "@mui/icons-material/SkipNextRounded";
import { Box, ButtonBase, IconButton, LinearProgress, Paper, Typography, useMediaQuery, useTheme } from "@mui/material";
import type { ReactNode } from "react";
import { usePlaybackTime, usePlayer } from "../context/PlayerContext";
import ArtistAlbumLinks from "./ArtistAlbumLinks";
import CoverArt from "./CoverArt";
import PlayerControls, { VolumeControl } from "./PlayerControls";
import SeekBar from "./SeekBar";

function MobileProgress() {
  const { position, duration } = usePlaybackTime();
  return (
    <LinearProgress
      variant="determinate"
      value={duration ? (position / duration) * 100 : 0}
      sx={{ position: "absolute", left: 12, right: 12, bottom: 0, height: 2, borderRadius: 1, bgcolor: "transparent" }}
    />
  );
}

export default function MiniPlayer({ onExpand, queueToggle }: { onExpand: () => void; queueToggle: ReactNode }) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const { current, playing, toggle, next } = usePlayer();
  if (!desktop && !current) return null;

  const info = current && (
    <Box sx={{ position: "relative", display: "flex", alignItems: "center", gap: 1.5, minWidth: 0, flex: 1 }}>
      <ButtonBase onClick={onExpand} aria-label="Open now playing" sx={{ position: "absolute", inset: 0, borderRadius: 2 }} />
      <CoverArt path={current.coverPath} size={desktop ? 56 : 44} />
      {/* Links can't nest inside the button, so they're lifted above its overlay instead. */}
      <Box sx={{ minWidth: 0, "& a": { position: "relative" } }}>
        <Typography variant="subtitle2" noWrap>
          {current.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" noWrap>
          <ArtistAlbumLinks song={current} />
        </Typography>
      </Box>
    </Box>
  );

  if (!desktop) {
    return (
      <Paper
        elevation={0}
        sx={{
          position: "relative",
          mx: 1,
          mb: 0.5,
          p: 1,
          pr: 0.5,
          borderRadius: 4,
          display: "flex",
          alignItems: "center",
          gap: 1,
          bgcolor: theme.m3.surfaceContainerHighest,
        }}
      >
        {info}
        <IconButton onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <PauseRounded /> : <PlayArrowRounded />}
        </IconButton>
        <IconButton onClick={next} aria-label="Next">
          <SkipNextRounded />
        </IconButton>
        <MobileProgress />
      </Paper>
    );
  }

  return (
    <Paper
      elevation={0}
      sx={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(320px, 1.4fr) minmax(0, 1fr)",
        alignItems: "center",
        gap: 2,
        px: 2,
        py: 1,
        borderRadius: 0,
        bgcolor: theme.m3.surfaceContainer,
        borderTop: `1px solid ${theme.m3.outlineVariant}`,
      }}
    >
      {info}
      {current && <Box>
        <PlayerControls />
        <SeekBar compact />
      </Box>}
      <Box sx={{ gridColumn: 3, display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 2 }}>
        {current && <VolumeControl width={160} />}
        {queueToggle}
      </Box>
    </Paper>
  );
}

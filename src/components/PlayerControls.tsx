import PauseRounded from "@mui/icons-material/PauseRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import RepeatOneRounded from "@mui/icons-material/RepeatOneRounded";
import RepeatRounded from "@mui/icons-material/RepeatRounded";
import ShuffleRounded from "@mui/icons-material/ShuffleRounded";
import SkipNextRounded from "@mui/icons-material/SkipNextRounded";
import SkipPreviousRounded from "@mui/icons-material/SkipPreviousRounded";
import VolumeDownRounded from "@mui/icons-material/VolumeDownRounded";
import VolumeOffRounded from "@mui/icons-material/VolumeOffRounded";
import VolumeUpRounded from "@mui/icons-material/VolumeUpRounded";
import { Box, IconButton, Slider, Stack, Tooltip, useTheme } from "@mui/material";
import { useEffect, useState } from "react";
import { usePlayer } from "../context/PlayerContext";

export default function PlayerControls({ size = "medium" }: { size?: "medium" | "large" }) {
  const theme = useTheme();
  const { playing, toggle, next, previous, shuffle, toggleShuffle, repeat, cycleRepeat, current } = usePlayer();
  const big = size === "large";
  const active = { color: theme.m3.primary };
  return (
    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "center", gap: big ? 2 : 0.5 }}>
      <Tooltip title={shuffle ? "Shuffle on" : "Shuffle off"}>
        <IconButton onClick={toggleShuffle} sx={shuffle ? active : undefined} aria-pressed={shuffle}>
          <ShuffleRounded />
        </IconButton>
      </Tooltip>
      <IconButton onClick={previous} disabled={!current} aria-label="Previous" size="large">
        <SkipPreviousRounded fontSize={big ? "large" : "medium"} />
      </IconButton>
      <IconButton
        onClick={toggle}
        disabled={!current}
        aria-label={playing ? "Pause" : "Play"}
        sx={{
          width: big ? 80 : 48,
          height: big ? 80 : 48,
          borderRadius: playing ? (big ? "24px" : "16px") : big ? "40px" : "24px",
          transition: "border-radius .2s",
          bgcolor: theme.m3.primary,
          color: theme.m3.onPrimary,
          "&:hover": { bgcolor: theme.m3.primary, filter: "brightness(1.08)" },
          "&.Mui-disabled": { bgcolor: theme.m3.surfaceContainerHighest },
        }}
      >
        {playing ? (
          <PauseRounded fontSize={big ? "large" : "medium"} />
        ) : (
          <PlayArrowRounded fontSize={big ? "large" : "medium"} />
        )}
      </IconButton>
      <IconButton onClick={next} disabled={!current} aria-label="Next" size="large">
        <SkipNextRounded fontSize={big ? "large" : "medium"} />
      </IconButton>
      <Tooltip title={`Repeat ${repeat}`}>
        <IconButton onClick={cycleRepeat} sx={repeat !== "off" ? active : undefined}>
          {repeat === "one" ? <RepeatOneRounded /> : <RepeatRounded />}
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

export function VolumeControl({ width = 120 }: { width?: number }) {
  const { audio, setVolume } = usePlayer();
  const [volume, setLocal] = useState(audio.volume);
  const [muted, setMuted] = useState(audio.muted);
  useEffect(() => {
    const sync = () => {
      setLocal(audio.volume);
      setMuted(audio.muted);
    };
    audio.addEventListener("volumechange", sync);
    return () => audio.removeEventListener("volumechange", sync);
  }, [audio]);
  const Icon = muted || volume === 0 ? VolumeOffRounded : volume < 0.5 ? VolumeDownRounded : VolumeUpRounded;
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, width }}>
      <IconButton aria-label={muted ? "Unmute" : "Mute"} onClick={() => (audio.muted = !audio.muted)}>
        <Icon />
      </IconButton>
      <Slider
        aria-label="Volume"
        size="small"
        min={0}
        max={1}
        step={0.01}
        value={muted ? 0 : volume}
        onChange={(_, v) => {
          audio.muted = false;
          setVolume(v as number);
        }}
      />
    </Box>
  );
}

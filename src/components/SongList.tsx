import GraphicEqRounded from "@mui/icons-material/GraphicEqRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import {
  Box,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import type { Song } from "../api";
import { usePlayer } from "../context/PlayerContext";
import { formatDuration } from "../utils/format";
import CoverArt from "./CoverArt";
import { useSongActions, type ExtraMenuAction } from "./SongActions";

interface Props {
  songs: Song[];
  /** Show track numbers instead of cover art (album view). */
  trackNumbers?: boolean;
  onPlay?: (index: number) => void;
  extraActions?: (song: Song, index: number) => ExtraMenuAction[];
  /** Optional trailing content per row (e.g. reorder buttons). */
  trailing?: (song: Song, index: number) => ReactNode;
}

const PAGE = 80;

export default function SongList({ songs, trackNumbers, onPlay, extraActions, trailing }: Props) {
  const { playSongs, current, playing } = usePlayer();
  const [visible, setVisible] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => setVisible(PAGE), [songs]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries[0].isIntersecting && setVisible((v) => Math.min(songs.length, v + PAGE)),
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [songs.length, visible]);

  return (
    <List disablePadding>
      {songs.slice(0, visible).map((song, i) => (
        <SongRow
          key={`${song.id}-${i}`}
          song={song}
          index={i}
          trackNumbers={trackNumbers}
          active={current?.id === song.id}
          playing={playing}
          onPlay={() => (onPlay ? onPlay(i) : playSongs(songs, i))}
          extra={extraActions}
          trailing={trailing?.(song, i)}
        />
      ))}
      {visible < songs.length && <div ref={sentinel} style={{ height: 1 }} />}
    </List>
  );
}

interface RowProps {
  song: Song;
  index: number;
  trackNumbers?: boolean;
  active: boolean;
  playing: boolean;
  onPlay: () => void;
  extra?: (song: Song, index: number) => ExtraMenuAction[];
  trailing?: ReactNode;
}

const SongRow = memo(function SongRow({ song, index, trackNumbers, active, playing, onPlay, extra, trailing }: RowProps) {
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up("md"));
  const { openSongMenu } = useSongActions();
  return (
    <ListItemButton
      onClick={onPlay}
      onContextMenu={(e) => {
        e.preventDefault();
        openSongMenu(e.currentTarget, song, extra?.(song, index));
      }}
      sx={{
        gap: 2,
        py: 0.75,
        pr: 0.5,
        bgcolor: active ? theme.m3.secondaryContainer : undefined,
        color: active ? theme.m3.onSecondaryContainer : undefined,
        "&:hover": { bgcolor: active ? theme.m3.secondaryContainer : undefined },
      }}
    >
      {trackNumbers ? (
        <Box sx={{ width: 32, textAlign: "center", color: "text.secondary", flexShrink: 0 }}>
          {active ? (
            <GraphicEqRounded color="primary" sx={{ opacity: playing ? 1 : 0.5 }} />
          ) : (
            <Typography variant="body2">{song.trackNumber ?? "–"}</Typography>
          )}
        </Box>
      ) : (
        <Box sx={{ position: "relative" }}>
          <CoverArt path={song.coverPath} size={48} />
          {active && (
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                borderRadius: "8px",
                bgcolor: "rgba(0,0,0,0.45)",
                display: "grid",
                placeItems: "center",
                color: "#fff",
              }}
            >
              <GraphicEqRounded sx={{ opacity: playing ? 1 : 0.6 }} />
            </Box>
          )}
        </Box>
      )}
      <ListItemText
        primary={song.title}
        secondary={trackNumbers ? song.artist : `${song.artist} • ${song.album}`}
        slotProps={{
          primary: { noWrap: true, sx: { fontWeight: active ? 600 : 400 } },
          secondary: { noWrap: true, sx: { color: active ? "inherit" : undefined, opacity: active ? 0.8 : 1 } },
        }}
        sx={{ minWidth: 0, my: 0 }}
      />
      {wide && !trackNumbers && (
        <Typography variant="body2" color="text.secondary" noWrap sx={{ width: "22%", flexShrink: 0 }}>
          {song.genre}
        </Typography>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
        {formatDuration(song.duration)}
      </Typography>
      {trailing}
      <IconButton
        aria-label="More options"
        onClick={(e) => {
          e.stopPropagation();
          openSongMenu(e.currentTarget, song, extra?.(song, index));
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <MoreVertRounded />
      </IconButton>
    </ListItemButton>
  );
});

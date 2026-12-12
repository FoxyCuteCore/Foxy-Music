import CloseRounded from "@mui/icons-material/CloseRounded";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import { Box, Collapse, IconButton, List, ListItem, ListItemButton, ListItemText, Tooltip, Typography } from "@mui/material";
import { useEffect, useRef } from "react";
import { usePlayer } from "../context/PlayerContext";
import { formatDuration, plural } from "../utils/format";
import CoverArt from "./CoverArt";
import EmptyState from "./EmptyState";

export default function PlaybackQueue({ heading = "h1" }: { heading?: "h1" | "h2" }) {
  const { queue, index, jumpTo, removeFromQueue } = usePlayer();
  const activeRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [index]);

  return (
    <>
      <Typography variant="h6" component={heading} sx={{ px: 1.5, py: 1 }}>
        Up next · {plural(queue.length, "song")}
      </Typography>
      {queue.length === 0 ? (
        <EmptyState icon={QueueMusicRounded} title="Your queue is empty" message="Play a song or add one to the queue." />
      ) : (
        <List dense disablePadding sx={{ overflowY: "auto" }}>
          {queue.map((song, i) => (
            <ListItem
              key={`${song.id}-${i}`}
              ref={i === index ? activeRef : undefined}
              disablePadding
              secondaryAction={
                <IconButton size="small" aria-label={`Remove ${song.title} from queue`} onClick={() => removeFromQueue(i)}>
                  <CloseRounded fontSize="small" />
                </IconButton>
              }
            >
              <ListItemButton selected={i === index} aria-current={i === index || undefined} onClick={() => jumpTo(i)} sx={{ gap: 1.5 }}>
                <CoverArt path={song.coverPath} size={40} />
                <ListItemText primary={song.title} secondary={song.artist} slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }} />
                <Typography variant="caption" color="text.secondary">{formatDuration(song.duration)}</Typography>
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      )}
    </>
  );
}

export function QueueDock({ open, id }: { open: boolean; id: string }) {
  return (
    <Collapse orientation="horizontal" in={open} unmountOnExit sx={{ flexShrink: 0 }}>
      <Box
        component="aside"
        id={id}
        aria-label="Playback queue"
        sx={(theme) => ({
          width: "min(32vw, 400px)", height: "100%", display: "flex", flexDirection: "column", p: 1,
          bgcolor: theme.m3.surfaceContainer, borderLeft: `1px solid ${theme.m3.outlineVariant}`,
        })}
      >
        <PlaybackQueue heading="h2" />
      </Box>
    </Collapse>
  );
}

export function QueueToggle({ open, onToggle, controls }: { open: boolean; onToggle: () => void; controls: string }) {
  const label = open ? "Hide queue" : "Show queue";
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} aria-expanded={open} aria-controls={open ? controls : undefined} color={open ? "primary" : "default"} onClick={onToggle}>
        <QueueMusicRounded />
      </IconButton>
    </Tooltip>
  );
}

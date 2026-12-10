import { Card, CardActionArea, Typography } from "@mui/material";
import type { Song } from "../api";
import CoverArt from "./CoverArt";
import { useSongActions } from "./SongActions";

export default function SongCard({ song, onPlay }: { song: Song; onPlay: () => void }) {
  const { openSongMenu } = useSongActions();
  return (
    <Card sx={{ width: { xs: 140, md: 168 }, flexShrink: 0, bgcolor: "transparent" }}>
      <CardActionArea
        onClick={onPlay}
        onContextMenu={(e) => {
          e.preventDefault();
          openSongMenu(e.currentTarget, song);
        }}
        sx={{ p: 1, borderRadius: 4 }}
      >
        <CoverArt path={song.coverPath} size="100%" radius={16} />
        <Typography variant="subtitle2" noWrap sx={{ mt: 1 }}>
          {song.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" noWrap>
          {song.artist}
        </Typography>
      </CardActionArea>
    </Card>
  );
}

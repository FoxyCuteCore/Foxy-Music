import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import PlaylistAddRounded from "@mui/icons-material/PlaylistAddRounded";
import ShuffleRounded from "@mui/icons-material/ShuffleRounded";
import { Box, Button, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import type { ElementType, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { Song } from "../api";
import CoverArt from "../components/CoverArt";
import { useSongActions } from "../components/SongActions";
import { usePlayer } from "../context/PlayerContext";

interface Props {
  kind: string;
  title: string;
  subtitle?: ReactNode;
  cover?: string | null;
  icon?: ElementType;
  songs: Song[];
  extra?: ReactNode;
}

/** Hero header for album, genre and playlist pages. */
export default function CollectionHeader({ kind, title, subtitle, cover, icon, songs, extra }: Props) {
  const navigate = useNavigate();
  const { playSongs } = usePlayer();
  const { openAddToPlaylist } = useSongActions();
  return (
    <Box sx={{ mb: 3 }}>
      <IconButton onClick={() => navigate(-1)} aria-label="Back" sx={{ mb: 1 }}>
        <ArrowBackRounded />
      </IconButton>
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 3, alignItems: { xs: "center", sm: "flex-end" } }}>
        <CoverArt path={cover} icon={icon} size={200} radius={24} sx={{ boxShadow: "0 8px 24px rgba(0,0,0,.18)" }} />
        <Box sx={{ minWidth: 0, flex: 1, textAlign: { xs: "center", sm: "left" } }}>
          <Typography variant="overline" color="text.secondary">
            {kind}
          </Typography>
          <Typography variant="h4" component="h1" sx={{ wordBreak: "break-word", fontSize: { xs: 26, md: 34 } }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body1" color="text.secondary" sx={{ mt: 0.5 }}>
              {subtitle}
            </Typography>
          )}
          <Stack direction="row" sx={{ gap: 1, mt: 2, flexWrap: "wrap", justifyContent: { xs: "center", sm: "flex-start" } }}>
            <Button variant="contained" startIcon={<PlayArrowRounded />} disabled={!songs.length} onClick={() => playSongs(songs)}>
              Play
            </Button>
            <Button variant="outlined" startIcon={<ShuffleRounded />} disabled={!songs.length} onClick={() => playSongs(songs, 0, { shuffle: true })}>
              Shuffle
            </Button>
            <Tooltip title="Add all to playlist">
              <span>
                <IconButton disabled={!songs.length} onClick={() => openAddToPlaylist(songs)} aria-label="Add all to playlist">
                  <PlaylistAddRounded />
                </IconButton>
              </span>
            </Tooltip>
            {extra}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}
